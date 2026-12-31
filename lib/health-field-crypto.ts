import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Field-level encryption of clinical data (#1455, audit E4).
 *
 * Each value is sealed with AES-256-GCM under HEALTH_DATA_ENCRYPTION_KEY. The
 * envelope is `hfe1.<keyId>.<iv>.<tag>.<ciphertext>` (base64url parts) and the
 * additional data is `<Model>.<field>`, so a value copied into another field or
 * model does not decrypt. Older keys can stay readable through
 * HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS (comma separated) during a rotation.
 *
 * This module has no `@/` import so that scripts can load it directly.
 */

export const HEALTH_FIELD_ENVELOPE_PREFIX = "hfe1.";

/** Clinical text fields stored encrypted, by Prisma model. */
export const HEALTH_ENCRYPTED_FIELDS: Readonly<Record<string, readonly string[]>> = {
  HealthPatient: ["knownAllergies", "importantHistory", "chronicTreatments", "medicalNotes"],
  HealthMedicalRecord: [
    "summary",
    "activeProblems",
    "riskFactors",
    "importantHistorySummary",
    "mainAllergiesSummary",
    "chronicTreatmentsSummary",
    "generalRecommendations",
    "followUpNotes",
    "archiveReason",
  ],
  HealthMedicalRecordEvent: ["summary"],
  HealthMedicalHistoryItem: ["label", "description"],
  HealthAllergy: ["allergen", "reaction"],
  HealthCurrentTreatment: ["medicationName", "dosage", "frequency", "route", "indication"],
  HealthMedicalAlert: ["title", "description", "resolutionNotes"],
  HealthConfidentialNote: ["title", "content"],
  // #1468: consultation notes and laboratory results.
  HealthConsultation: [
    "chiefComplaint",
    "reason",
    "historyOfPresentIllness",
    "symptoms",
    "symptomDuration",
    "aggravatingFactors",
    "relievingFactors",
    "relevantHistory",
    "vitalsNotes",
    "generalCondition",
    "cardiovascularExam",
    "respiratoryExam",
    "abdominalExam",
    "neurologicalExam",
    "entExam",
    "dermatologicalExam",
    "musculoskeletalExam",
    "otherExamNotes",
    "clinicalConclusion",
    "provisionalDiagnosis",
    "finalDiagnosis",
    "differentialDiagnoses",
    "diagnosisNotes",
    "managementPlan",
    "treatmentPlan",
    "prescriptionText",
    "requestedTests",
    "referralNotes",
    "patientAdvice",
    "warningSigns",
    "lifestyleRecommendations",
    "returnInstructions",
    "reopenReason",
    "cancellationReason",
  ],
  HealthConsultationEvent: ["summary"],
  HealthLabRequest: ["clinicalIndication", "medicalNotes", "sampleNotes", "resultText", "resultInterpretation", "internalNotes", "laboratoryNotes"],
  HealthLabRequestItem: ["resultText", "interpretation"],
  // Lot 8 4/4: the text read from a document joined to an assistant question.
  AssistantAttachment: ["extractedText"],
};

export class HealthDataEncryptionError extends Error {
  constructor(readonly code: "HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED" | "HEALTH_DATA_ENCRYPTION_INVALID" | "HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE") {
    super(code);
    this.name = "HealthDataEncryptionError";
  }
}

type Env = Record<string, string | undefined>;
type Key = { id: string; bytes: Buffer };

export function parseHealthEncryptionKey(raw: string | undefined): Buffer | null {
  const value = (raw || "").trim();
  if (!value) return null;
  const bytes = /^[a-f0-9]{64}$/i.test(value) ? Buffer.from(value, "hex") : Buffer.from(value, "base64");
  return bytes.length === 32 ? bytes : null;
}

function keyId(bytes: Buffer) {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 8);
}

/** True where a missing key must stop writes instead of storing plain text. */
export function healthEncryptionRequired(env: Env = process.env) {
  return env.NODE_ENV === "production" || env.HEALTH_DATA_ENCRYPTION_REQUIRED === "true";
}

export function readHealthEncryptionKeys(env: Env = process.env): { current: Key | null; all: Map<string, Key> } {
  const all = new Map<string, Key>();
  const currentRaw = env.HEALTH_DATA_ENCRYPTION_KEY;
  if (currentRaw && !parseHealthEncryptionKey(currentRaw)) throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED");
  const currentBytes = parseHealthEncryptionKey(currentRaw);
  const current = currentBytes ? { id: keyId(currentBytes), bytes: currentBytes } : null;
  if (current) all.set(current.id, current);
  for (const raw of (env.HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS || "").split(",")) {
    const bytes = parseHealthEncryptionKey(raw);
    if (bytes) {
      const id = keyId(bytes);
      if (!all.has(id)) all.set(id, { id, bytes });
    }
  }
  return { current, all };
}

let cachedEnvSignature: string | null = null;
let cachedKeys: ReturnType<typeof readHealthEncryptionKeys> | null = null;
function keys() {
  const signature = `${process.env.HEALTH_DATA_ENCRYPTION_KEY || ""}|${process.env.HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS || ""}`;
  if (!cachedKeys || cachedEnvSignature !== signature) {
    cachedKeys = readHealthEncryptionKeys();
    cachedEnvSignature = signature;
  }
  return cachedKeys;
}

let warnedPlaintext = false;

export function isHealthFieldEnvelope(value: unknown): value is string {
  return typeof value === "string" && value.startsWith(HEALTH_FIELD_ENVELOPE_PREFIX);
}

export function isHealthEncryptedField(model: string, field: string) {
  return HEALTH_ENCRYPTED_FIELDS[model]?.includes(field) ?? false;
}

/** Seals one value. Null, undefined and envelopes are returned unchanged. */
export function sealHealthField<T>(model: string, field: string, value: T): T | string {
  if (typeof value !== "string" || isHealthFieldEnvelope(value)) return value;
  const key = keys().current;
  if (!key) {
    if (healthEncryptionRequired()) throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED");
    if (!warnedPlaintext) {
      warnedPlaintext = true;
      console.warn("[health] HEALTH_DATA_ENCRYPTION_KEY is not set: clinical fields are stored in plain text outside production.");
    }
    return value;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key.bytes, iv);
  cipher.setAAD(Buffer.from(`${model}.${field}`, "utf8"));
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${HEALTH_FIELD_ENVELOPE_PREFIX}${key.id}.${[iv, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".")}`;
}

/** Opens one value. Plain text written before encryption is returned as is. */
export function openHealthField<T>(model: string, field: string, value: T): T | string {
  if (!isHealthFieldEnvelope(value)) return value;
  const parts = value.slice(HEALTH_FIELD_ENVELOPE_PREFIX.length).split(".");
  if (parts.length !== 4) throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_INVALID");
  const [id, iv, tag, payload] = parts;
  const key = keys().all.get(id);
  if (!key) throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED");
  try {
    const decipher = createDecipheriv("aes-256-gcm", key.bytes, Buffer.from(iv, "base64url"));
    decipher.setAAD(Buffer.from(`${model}.${field}`, "utf8"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(payload, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new HealthDataEncryptionError("HEALTH_DATA_ENCRYPTION_INVALID");
  }
}

/** True when the value is not sealed under the current key (plain text or an older key). */
export function healthFieldNeedsSealing(value: unknown) {
  if (typeof value !== "string") return false;
  if (!isHealthFieldEnvelope(value)) return true;
  const current = keys().current;
  return Boolean(current && !value.startsWith(`${HEALTH_FIELD_ENVELOPE_PREFIX}${current.id}.`));
}
