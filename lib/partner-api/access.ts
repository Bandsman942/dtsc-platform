import type { Prisma, PrismaClient } from "@prisma/client";
import {
  generatePartnerKey,
  hashPartnerKey,
  isPartnerKeyEnvironment,
  parsePartnerKey,
  partnerKeyMatches,
  type PartnerKeyEnvironment,
} from "./keys.ts";
import {
  effectivePartnerScopes,
  isPartnerApiScope,
  normalizePartnerScopes,
  type PartnerApiScope,
} from "./scopes.ts";

/**
 * Partner identity, keys and establishment grants (#1538, programme #1537).
 *
 * A partner is never a person and never borrows a session: it is an
 * `ApiPartner` that presents a key. It reads an organization only through an
 * active `ApiPartnerGrant` of that organization, in the key's own
 * environment, for scopes that both the key and the grant include.
 *
 * Every function takes its Prisma client so that the PostgreSQL QA runs the
 * same code on a migrated database. No route calls these functions yet.
 */
type Db = PrismaClient | Prisma.TransactionClient;
type RootDb = PrismaClient;

export const PARTNER_KEY_MAX_LIFETIME_DAYS = 366;
export const PARTNER_KEY_ROTATION_GRACE_DEFAULT_HOURS = 24;
export const PARTNER_KEY_ROTATION_GRACE_MAX_HOURS = 24 * 7;
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** Hash compared when no credential matches, so a miss costs the same work as a hit. */
const ABSENT_HASH = hashPartnerKey("dtsc_test_000000000000_absent-credential-placeholder-value-000");

export type PartnerPrincipal = {
  kind: "partner";
  partnerId: string;
  credentialId: string;
  keyPrefix: string;
  environment: PartnerKeyEnvironment;
  scopes: PartnerApiScope[];
};

export type PartnerAuthFailure = "MISSING" | "MALFORMED" | "UNKNOWN" | "REVOKED" | "EXPIRED" | "PARTNER_INACTIVE";
export type PartnerAccessFailure = "NO_GRANT" | "SCOPE_NOT_GRANTED" | "ORGANIZATION_INACTIVE";

export class PartnerApiError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
    this.name = "PartnerApiError";
  }
}

function cleanText(value: unknown, max: number, code: string) {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!text || text.length > max) throw new PartnerApiError(code);
  return text;
}

function requireScopes(values: readonly unknown[], code: string) {
  const scopes = normalizePartnerScopes(values);
  if (!scopes || scopes.length === 0) throw new PartnerApiError(code);
  return scopes;
}

function requireEnvironment(value: unknown) {
  if (!isPartnerKeyEnvironment(value)) throw new PartnerApiError("PARTNER_ENVIRONMENT_INVALID");
  return value;
}

function requireKeyExpiry(expiresAt: Date, now: Date) {
  if (!(expiresAt instanceof Date) || Number.isNaN(expiresAt.getTime())) throw new PartnerApiError("PARTNER_KEY_EXPIRY_INVALID");
  if (expiresAt.getTime() <= now.getTime()) throw new PartnerApiError("PARTNER_KEY_EXPIRY_PAST");
  if (expiresAt.getTime() - now.getTime() > PARTNER_KEY_MAX_LIFETIME_DAYS * DAY_MS) throw new PartnerApiError("PARTNER_KEY_EXPIRY_TOO_FAR");
  return expiresAt;
}

async function audit(
  db: Db,
  entry: { userId: string | null; organizationId?: string | null; action: string; entity: string; entityId: string; metadata: Prisma.InputJsonValue },
) {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      organizationId: entry.organizationId ?? null,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      result: "SUCCESS",
      riskLevel: "HIGH",
      metadata: entry.metadata,
    },
  });
}

// ---------------------------------------------------------------------------
// Authentication

export async function authenticatePartnerKey(
  db: RootDb,
  presented: string | null | undefined,
  now: Date = new Date(),
): Promise<{ ok: true; principal: PartnerPrincipal } | { ok: false; reason: PartnerAuthFailure }> {
  if (!presented) return { ok: false, reason: "MISSING" };
  const parsed = parsePartnerKey(presented);
  if (!parsed) return { ok: false, reason: "MALFORMED" };

  const credential = await db.apiPartnerCredential.findUnique({
    where: { keyPrefix: parsed.keyPrefix },
    select: {
      id: true,
      partnerId: true,
      keyPrefix: true,
      environment: true,
      secretHash: true,
      scopes: true,
      expiresAt: true,
      revokedAt: true,
      lastUsedAt: true,
      partner: { select: { status: true } },
    },
  });
  const matches = partnerKeyMatches(presented, credential?.secretHash ?? ABSENT_HASH);
  if (!credential || !matches || credential.environment !== parsed.environment) return { ok: false, reason: "UNKNOWN" };
  if (credential.revokedAt) return { ok: false, reason: "REVOKED" };
  if (credential.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "EXPIRED" };
  if (credential.partner.status !== "ACTIVE") return { ok: false, reason: "PARTNER_INACTIVE" };

  if (!credential.lastUsedAt || now.getTime() - credential.lastUsedAt.getTime() >= LAST_USED_WRITE_INTERVAL_MS) {
    // Bounded write: at most one every five minutes per key, and never a reason to refuse the call.
    await db.apiPartnerCredential
      .updateMany({
        where: { id: credential.id, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(now.getTime() - LAST_USED_WRITE_INTERVAL_MS) } }] },
        data: { lastUsedAt: now },
      })
      .catch(() => null);
  }

  return {
    ok: true,
    principal: {
      kind: "partner",
      partnerId: credential.partnerId,
      credentialId: credential.id,
      keyPrefix: credential.keyPrefix,
      environment: parsed.environment,
      scopes: credential.scopes.filter(isPartnerApiScope),
    },
  };
}

// ---------------------------------------------------------------------------
// Organization access

function activeGrantWhere(principal: PartnerPrincipal, now: Date): Prisma.ApiPartnerGrantWhereInput {
  return {
    partnerId: principal.partnerId,
    environment: principal.environment,
    revokedAt: null,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
  };
}

/**
 * The one check every partner read goes through: an active grant of this
 * organization, in the key's environment, with the scope on both sides.
 */
export async function resolvePartnerOrganizationAccess(
  db: RootDb,
  principal: PartnerPrincipal,
  organizationId: string,
  scope: PartnerApiScope,
  now: Date = new Date(),
): Promise<{ ok: true; grantId: string; organizationId: string; scopes: PartnerApiScope[] } | { ok: false; reason: PartnerAccessFailure }> {
  if (typeof organizationId !== "string" || !organizationId || organizationId.length > 64) return { ok: false, reason: "NO_GRANT" };
  const grant = await db.apiPartnerGrant.findFirst({
    where: { ...activeGrantWhere(principal, now), organizationId },
    orderBy: { grantedAt: "desc" },
    select: { id: true, organizationId: true, scopes: true, organization: { select: { status: true, deletedAt: true } } },
  });
  if (!grant) return { ok: false, reason: "NO_GRANT" };
  if (grant.organization.status !== "ACTIVE" || grant.organization.deletedAt) return { ok: false, reason: "ORGANIZATION_INACTIVE" };
  const scopes = effectivePartnerScopes(principal.scopes, grant.scopes);
  if (!scopes.includes(scope)) return { ok: false, reason: "SCOPE_NOT_GRANTED" };
  return { ok: true, grantId: grant.id, organizationId: grant.organizationId, scopes };
}

/** Organizations this key may read, with what it may read in each. */
export async function listPartnerOrganizations(db: RootDb, principal: PartnerPrincipal, now: Date = new Date()) {
  const grants = await db.apiPartnerGrant.findMany({
    where: { ...activeGrantWhere(principal, now), organization: { status: "ACTIVE", deletedAt: null } },
    orderBy: { grantedAt: "desc" },
    take: 200,
    select: { id: true, organizationId: true, scopes: true, expiresAt: true, organization: { select: { name: true } } },
  });
  const seen = new Set<string>();
  return grants
    .filter((grant) => (seen.has(grant.organizationId) ? false : (seen.add(grant.organizationId), true)))
    .map((grant) => ({
      grantId: grant.id,
      organizationId: grant.organizationId,
      organizationName: grant.organization.name,
      scopes: effectivePartnerScopes(principal.scopes, grant.scopes),
      expiresAt: grant.expiresAt,
    }))
    .filter((entry) => entry.scopes.length > 0);
}

// ---------------------------------------------------------------------------
// Partners

export async function createApiPartner(
  db: RootDb,
  input: { name: string; contactEmail?: string | null; createdByUserId: string },
) {
  const name = cleanText(input.name, 120, "PARTNER_NAME_INVALID");
  const contactEmail = input.contactEmail ? cleanText(input.contactEmail, 254, "PARTNER_CONTACT_INVALID").toLowerCase() : null;
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) throw new PartnerApiError("PARTNER_CONTACT_INVALID");
  return db.$transaction(async (tx) => {
    const partner = await tx.apiPartner.create({
      data: { name, contactEmail, createdByUserId: input.createdByUserId },
      select: { id: true, name: true, status: true, createdAt: true },
    });
    await audit(tx, { userId: input.createdByUserId, action: "PARTNER_API_PARTNER_CREATED", entity: "ApiPartner", entityId: partner.id, metadata: { name } });
    return partner;
  });
}

export async function setApiPartnerStatus(
  db: RootDb,
  input: { partnerId: string; status: "ACTIVE" | "SUSPENDED"; userId: string; reason: string },
) {
  if (input.status !== "ACTIVE" && input.status !== "SUSPENDED") throw new PartnerApiError("PARTNER_STATUS_INVALID");
  const reason = cleanText(input.reason, 500, "PARTNER_REASON_INVALID");
  return db.$transaction(async (tx) => {
    const updated = await tx.apiPartner.updateMany({
      where: { id: input.partnerId, status: { not: "ARCHIVED" } },
      data: { status: input.status, suspendedAt: input.status === "SUSPENDED" ? new Date() : null },
    });
    if (updated.count !== 1) throw new PartnerApiError("PARTNER_NOT_FOUND");
    await audit(tx, {
      userId: input.userId,
      action: input.status === "SUSPENDED" ? "PARTNER_API_PARTNER_SUSPENDED" : "PARTNER_API_PARTNER_RESUMED",
      entity: "ApiPartner",
      entityId: input.partnerId,
      metadata: { reason },
    });
  });
}

// ---------------------------------------------------------------------------
// Keys

export type IssuedCredential = {
  credentialId: string;
  keyPrefix: string;
  environment: PartnerKeyEnvironment;
  scopes: PartnerApiScope[];
  expiresAt: Date;
  /** Clear key, returned once to be shown once. */
  key: string;
};

async function insertCredential(
  tx: Prisma.TransactionClient,
  input: {
    partnerId: string;
    environment: PartnerKeyEnvironment;
    label: string;
    scopes: PartnerApiScope[];
    expiresAt: Date;
    createdByUserId: string;
    rotatedFromId?: string | null;
  },
): Promise<IssuedCredential> {
  const partner = await tx.apiPartner.findUnique({ where: { id: input.partnerId }, select: { status: true } });
  if (!partner) throw new PartnerApiError("PARTNER_NOT_FOUND");
  if (partner.status !== "ACTIVE") throw new PartnerApiError("PARTNER_INACTIVE");
  const issued = generatePartnerKey(input.environment);
  const credential = await tx.apiPartnerCredential.create({
    data: {
      partnerId: input.partnerId,
      environment: input.environment,
      label: input.label,
      keyPrefix: issued.keyPrefix,
      secretHash: issued.secretHash,
      scopes: input.scopes,
      expiresAt: input.expiresAt,
      createdByUserId: input.createdByUserId,
      rotatedFromId: input.rotatedFromId ?? null,
    },
    select: { id: true },
  });
  await audit(tx, {
    userId: input.createdByUserId,
    action: input.rotatedFromId ? "PARTNER_API_KEY_ROTATED" : "PARTNER_API_KEY_ISSUED",
    entity: "ApiPartnerCredential",
    entityId: credential.id,
    // The prefix identifies the key; the key and its hash never enter a log.
    metadata: { partnerId: input.partnerId, keyPrefix: issued.keyPrefix, environment: input.environment, scopes: input.scopes, rotatedFromId: input.rotatedFromId ?? null },
  });
  return {
    credentialId: credential.id,
    keyPrefix: issued.keyPrefix,
    environment: input.environment,
    scopes: input.scopes,
    expiresAt: input.expiresAt,
    key: issued.key,
  };
}

export async function issuePartnerCredential(
  db: RootDb,
  input: {
    partnerId: string;
    environment: PartnerKeyEnvironment;
    label: string;
    scopes: readonly unknown[];
    expiresAt: Date;
    createdByUserId: string;
  },
  now: Date = new Date(),
) {
  const environment = requireEnvironment(input.environment);
  const label = cleanText(input.label, 80, "PARTNER_KEY_LABEL_INVALID");
  const scopes = requireScopes(input.scopes, "PARTNER_KEY_SCOPES_INVALID");
  const expiresAt = requireKeyExpiry(input.expiresAt, now);
  return db.$transaction((tx) => insertCredential(tx, { partnerId: input.partnerId, environment, label, scopes, expiresAt, createdByUserId: input.createdByUserId }));
}

/**
 * Issues a new key with the same environment and scopes, and lets the old key
 * work for a short grace period so the partner can switch without downtime.
 */
export async function rotatePartnerCredential(
  db: RootDb,
  input: { credentialId: string; createdByUserId: string; expiresAt: Date; graceHours?: number },
  now: Date = new Date(),
) {
  const graceHours = input.graceHours ?? PARTNER_KEY_ROTATION_GRACE_DEFAULT_HOURS;
  if (!Number.isFinite(graceHours) || graceHours < 0 || graceHours > PARTNER_KEY_ROTATION_GRACE_MAX_HOURS) throw new PartnerApiError("PARTNER_KEY_GRACE_INVALID");
  const expiresAt = requireKeyExpiry(input.expiresAt, now);
  return db.$transaction(async (tx) => {
    const old = await tx.apiPartnerCredential.findUnique({
      where: { id: input.credentialId },
      select: { id: true, partnerId: true, environment: true, label: true, scopes: true, expiresAt: true, revokedAt: true },
    });
    if (!old || old.revokedAt || old.expiresAt.getTime() <= now.getTime()) throw new PartnerApiError("PARTNER_KEY_NOT_ROTATABLE");
    const environment = requireEnvironment(old.environment);
    const scopes = requireScopes(old.scopes, "PARTNER_KEY_SCOPES_INVALID");
    const graceEnd = new Date(Math.min(old.expiresAt.getTime(), now.getTime() + graceHours * HOUR_MS));
    const shortened = await tx.apiPartnerCredential.updateMany({
      where: { id: old.id, revokedAt: null },
      data: graceHours === 0 ? { revokedAt: now, revokedReason: "ROTATED" } : { expiresAt: graceEnd },
    });
    if (shortened.count !== 1) throw new PartnerApiError("PARTNER_KEY_NOT_ROTATABLE");
    return insertCredential(tx, { partnerId: old.partnerId, environment, label: old.label, scopes, expiresAt, createdByUserId: input.createdByUserId, rotatedFromId: old.id });
  });
}

export async function revokePartnerCredential(
  db: RootDb,
  input: { credentialId: string; reason: string; revokedByUserId: string },
  now: Date = new Date(),
) {
  const reason = cleanText(input.reason, 500, "PARTNER_REASON_INVALID");
  return db.$transaction(async (tx) => {
    const credential = await tx.apiPartnerCredential.findUnique({ where: { id: input.credentialId }, select: { id: true, partnerId: true, keyPrefix: true } });
    if (!credential) throw new PartnerApiError("PARTNER_KEY_NOT_FOUND");
    const revoked = await tx.apiPartnerCredential.updateMany({ where: { id: credential.id, revokedAt: null }, data: { revokedAt: now, revokedReason: reason } });
    if (revoked.count === 0) return { alreadyRevoked: true };
    await audit(tx, {
      userId: input.revokedByUserId,
      action: "PARTNER_API_KEY_REVOKED",
      entity: "ApiPartnerCredential",
      entityId: credential.id,
      metadata: { partnerId: credential.partnerId, keyPrefix: credential.keyPrefix, reason },
    });
    return { alreadyRevoked: false };
  });
}

// ---------------------------------------------------------------------------
// Establishment grants

/**
 * Records an organization's consent for one partner in one environment.
 * At most one grant is active per partner, organization and environment:
 * a new grant ends the previous one in the same transaction.
 * Who may call this (the organization's own administrator) is checked by the
 * route of lot 3, not here.
 */
export async function grantPartnerAccess(
  db: RootDb,
  input: {
    partnerId: string;
    organizationId: string;
    environment: PartnerKeyEnvironment;
    scopes: readonly unknown[];
    purpose: string;
    consentTextVersion: string;
    grantedByUserId: string;
    expiresAt?: Date | null;
  },
  now: Date = new Date(),
) {
  const environment = requireEnvironment(input.environment);
  const scopes = requireScopes(input.scopes, "PARTNER_GRANT_SCOPES_INVALID");
  const purpose = cleanText(input.purpose, 500, "PARTNER_GRANT_PURPOSE_INVALID");
  const consentTextVersion = cleanText(input.consentTextVersion, 40, "PARTNER_GRANT_CONSENT_VERSION_INVALID");
  if (input.expiresAt && (Number.isNaN(input.expiresAt.getTime()) || input.expiresAt.getTime() <= now.getTime())) throw new PartnerApiError("PARTNER_GRANT_EXPIRY_INVALID");
  return db.$transaction(async (tx) => {
    // Grants of one partner are written one at a time, so two concurrent
    // consents never leave two active grants for the same organization.
    await tx.$queryRaw`SELECT "id" FROM "ApiPartner" WHERE "id" = ${input.partnerId} FOR UPDATE`;
    const [partner, organization] = await Promise.all([
      tx.apiPartner.findUnique({ where: { id: input.partnerId }, select: { status: true } }),
      tx.organization.findUnique({ where: { id: input.organizationId }, select: { status: true, deletedAt: true } }),
    ]);
    if (!partner) throw new PartnerApiError("PARTNER_NOT_FOUND");
    if (partner.status !== "ACTIVE") throw new PartnerApiError("PARTNER_INACTIVE");
    if (!organization || organization.status !== "ACTIVE" || organization.deletedAt) throw new PartnerApiError("ORGANIZATION_INACTIVE");
    const replaced = await tx.apiPartnerGrant.updateMany({
      where: { partnerId: input.partnerId, organizationId: input.organizationId, environment, revokedAt: null },
      data: { revokedAt: now, revokedByUserId: input.grantedByUserId, revokedReason: "REPLACED" },
    });
    const grant = await tx.apiPartnerGrant.create({
      data: {
        partnerId: input.partnerId,
        organizationId: input.organizationId,
        environment,
        scopes,
        purpose,
        consentTextVersion,
        grantedByUserId: input.grantedByUserId,
        grantedAt: now,
        expiresAt: input.expiresAt ?? null,
      },
      select: { id: true },
    });
    await audit(tx, {
      userId: input.grantedByUserId,
      organizationId: input.organizationId,
      action: "PARTNER_API_GRANT_GIVEN",
      entity: "ApiPartnerGrant",
      entityId: grant.id,
      metadata: { partnerId: input.partnerId, environment, scopes, consentTextVersion, replacedGrants: replaced.count },
    });
    return { grantId: grant.id, scopes, replacedGrants: replaced.count };
  });
}

/** Ends a grant of this organization only; another organization's grant is never found. */
export async function revokePartnerGrant(
  db: RootDb,
  input: { grantId: string; organizationId: string; revokedByUserId: string; reason: string },
  now: Date = new Date(),
) {
  const reason = cleanText(input.reason, 500, "PARTNER_REASON_INVALID");
  return db.$transaction(async (tx) => {
    const revoked = await tx.apiPartnerGrant.updateMany({
      where: { id: input.grantId, organizationId: input.organizationId, revokedAt: null },
      data: { revokedAt: now, revokedByUserId: input.revokedByUserId, revokedReason: reason },
    });
    if (revoked.count === 0) throw new PartnerApiError("PARTNER_GRANT_NOT_FOUND");
    await audit(tx, {
      userId: input.revokedByUserId,
      organizationId: input.organizationId,
      action: "PARTNER_API_GRANT_REVOKED",
      entity: "ApiPartnerGrant",
      entityId: input.grantId,
      metadata: { reason },
    });
  });
}
