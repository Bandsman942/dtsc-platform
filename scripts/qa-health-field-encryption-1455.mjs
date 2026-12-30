#!/usr/bin/env node
// #1455 (audit E4): clinical fields are sealed with AES-256-GCM before they reach
// Neon and opened on read. Runs without a database: the real crypto module and
// Prisma extension are exercised on the generated client's data model.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import ts from "typescript";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";
import { checkHealthEncryptionKey } from "./check-health-encryption-key.mjs";

const keyA = randomBytes(32).toString("base64");
const keyB = randomBytes(32).toString("hex");
const env = { ...process.env };
const setEnv = (values) => {
  for (const key of ["HEALTH_DATA_ENCRYPTION_KEY", "HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS", "HEALTH_DATA_ENCRYPTION_REQUIRED", "NODE_ENV"]) delete process.env[key];
  Object.assign(process.env, values);
};

const load = workflowTestLoader({});
const crypto = load("@/lib/health-field-crypto");
const ext = load("@/lib/health-field-encryption");
const code = (value) => (error) => error?.code === value;

// 1. Round trip, envelope shape, model and field bound into the ciphertext.
setEnv({ HEALTH_DATA_ENCRYPTION_KEY: keyA, NODE_ENV: "production" });
const sealed = crypto.sealHealthField("HealthAllergy", "allergen", "Pénicilline");
assert.match(sealed, /^hfe1\.[0-9a-f]{8}\.[\w-]+\.[\w-]+\.[\w-]+$/);
assert.ok(!sealed.includes("Pénicilline"));
assert.notEqual(crypto.sealHealthField("HealthAllergy", "allergen", "Pénicilline"), sealed, "a fresh IV is used for every value");
assert.equal(crypto.openHealthField("HealthAllergy", "allergen", sealed), "Pénicilline");
assert.throws(() => crypto.openHealthField("HealthAllergy", "reaction", sealed), code("HEALTH_DATA_ENCRYPTION_INVALID"));
assert.throws(() => crypto.openHealthField("HealthPatient", "allergen", sealed), code("HEALTH_DATA_ENCRYPTION_INVALID"));
const tampered = sealed.slice(0, -2) + (sealed.endsWith("A") ? "BB" : "AA");
assert.throws(() => crypto.openHealthField("HealthAllergy", "allergen", tampered), code("HEALTH_DATA_ENCRYPTION_INVALID"));
assert.equal(crypto.sealHealthField("HealthAllergy", "allergen", sealed), sealed, "an envelope is never sealed twice");
assert.equal(crypto.sealHealthField("HealthAllergy", "reaction", null), null);
assert.equal(crypto.sealHealthField("HealthAllergy", "reaction", undefined), undefined);
assert.equal(crypto.openHealthField("HealthAllergy", "allergen", "texte écrit avant #1455"), "texte écrit avant #1455", "older plain text stays readable");
assert.equal(crypto.healthFieldNeedsSealing("texte"), true);
assert.equal(crypto.healthFieldNeedsSealing(sealed), false);

// 2. Rotation: the previous key still opens, new values use the new key.
setEnv({ HEALTH_DATA_ENCRYPTION_KEY: keyB, HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS: keyA, NODE_ENV: "production" });
assert.equal(crypto.openHealthField("HealthAllergy", "allergen", sealed), "Pénicilline");
assert.equal(crypto.healthFieldNeedsSealing(sealed), true, "a value under the previous key is resealed by the backfill");
assert.notEqual(crypto.sealHealthField("HealthAllergy", "allergen", "x").split(".")[1], sealed.split(".")[1]);
setEnv({ HEALTH_DATA_ENCRYPTION_KEY: keyB, NODE_ENV: "production" });
assert.throws(() => crypto.openHealthField("HealthAllergy", "allergen", sealed), code("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED"));

// 3. Missing or invalid key: production refuses to write plain text.
setEnv({ NODE_ENV: "production" });
assert.throws(() => crypto.sealHealthField("HealthAllergy", "allergen", "x"), code("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED"));
setEnv({ HEALTH_DATA_ENCRYPTION_KEY: "trop-court", NODE_ENV: "production" });
assert.throws(() => crypto.sealHealthField("HealthAllergy", "allergen", "x"), code("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED"));
setEnv({ NODE_ENV: "development" });
const warn = console.warn;
console.warn = () => {};
assert.equal(crypto.sealHealthField("HealthAllergy", "allergen", "x"), "x", "local development without a key keeps plain text");
console.warn = warn;
setEnv({ NODE_ENV: "development", HEALTH_DATA_ENCRYPTION_REQUIRED: "true" });
assert.throws(() => crypto.sealHealthField("HealthAllergy", "allergen", "x"), code("HEALTH_DATA_ENCRYPTION_NOT_CONFIGURED"));

// 4. Extension: top-level and nested writes are sealed, the caller's object is untouched.
setEnv({ HEALTH_DATA_ENCRYPTION_KEY: keyA, NODE_ENV: "production" });
const input = { organizationId: "o", allergen: "Arachide", reaction: { set: "Urticaire" }, severity: "SEVERE" };
const out = ext.sealHealthArgs("HealthAllergy", "create", { data: input });
assert.equal(input.allergen, "Arachide");
assert.ok(crypto.isHealthFieldEnvelope(out.data.allergen));
assert.ok(crypto.isHealthFieldEnvelope(out.data.reaction.set));
assert.equal(out.data.severity, "SEVERE");
const many = ext.sealHealthArgs("HealthMedicalHistoryItem", "createMany", { data: [{ label: "HTA" }, { label: "Diabète", description: null }] });
assert.ok(many.data.every((row) => crypto.isHealthFieldEnvelope(row.label)));
assert.equal(many.data[1].description, null);
const upsert = ext.sealHealthArgs("HealthConfidentialNote", "upsert", { where: { id: "n" }, create: { title: "T", content: "C" }, update: { content: "C2" } });
assert.ok(crypto.isHealthFieldEnvelope(upsert.create.content) && crypto.isHealthFieldEnvelope(upsert.update.content));
const nested = ext.sealHealthArgs("HealthMedicalRecord", "create", { data: {
  summary: "Synthèse",
  allergies: { create: [{ allergen: "Latex" }] },
  confidentialNotes: { createMany: { data: [{ title: "N", content: "secret" }] } },
  alerts: { update: { where: { id: "a" }, data: { description: "maj" } }, upsert: { where: { id: "b" }, create: { title: "t" }, update: { title: "t2" } } },
  patient: { update: { knownAllergies: "Iode" } },
} });
assert.ok(crypto.isHealthFieldEnvelope(nested.data.summary));
assert.ok(crypto.isHealthFieldEnvelope(nested.data.allergies.create[0].allergen));
assert.ok(crypto.isHealthFieldEnvelope(nested.data.confidentialNotes.createMany.data[0].content));
assert.ok(crypto.isHealthFieldEnvelope(nested.data.alerts.update.data.description));
assert.ok(crypto.isHealthFieldEnvelope(nested.data.alerts.upsert.create.title) && crypto.isHealthFieldEnvelope(nested.data.alerts.upsert.update.title));
assert.ok(crypto.isHealthFieldEnvelope(nested.data.patient.update.knownAllergies));
const unrelated = { data: { title: "Facture", summary: "texte" } };
assert.equal(ext.sealHealthArgs("EnterpriseSectorRecord", "create", unrelated).data.summary, "texte", "fields of other models keep their value");

// 5. Results: encrypted fields are opened at every depth reached through relations.
const row = { id: "r", summary: crypto.sealHealthField("HealthMedicalRecord", "summary", "Synthèse"), recordNumber: "DM-1",
  patient: { fullName: "X", knownAllergies: crypto.sealHealthField("HealthPatient", "knownAllergies", "Iode") },
  allergies: [{ allergen: crypto.sealHealthField("HealthAllergy", "allergen", "Latex"), createdBy: { name: "Dr" } }],
  _count: { alerts: 2 } };
ext.openHealthResult("HealthMedicalRecord", row);
assert.equal(row.summary, "Synthèse");
assert.equal(row.patient.knownAllergies, "Iode");
assert.equal(row.allergies[0].allergen, "Latex");
assert.deepEqual(row._count, { alerts: 2 });
const lab = { patient: { medicalNotes: crypto.sealHealthField("HealthPatient", "medicalNotes", "Notes") } };
ext.openHealthResult("HealthLabRequest", lab);
assert.equal(lab.patient.medicalNotes, "Notes", "a patient included from another health model is opened");

// 6. Filters, sorts and groupings that cannot match ciphertext are refused.
assert.throws(() => ext.assertHealthQueryable("HealthAllergy", { where: { allergen: { contains: "lat" } } }), code("HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE"));
assert.throws(() => ext.assertHealthQueryable("HealthPatient", { where: { OR: [{ fullName: "x" }, { knownAllergies: "Iode" }] } }), code("HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE"));
assert.throws(() => ext.assertHealthQueryable("HealthMedicalAlert", { orderBy: [{ title: "asc" }] }), code("HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE"));
assert.throws(() => ext.assertHealthQueryable("HealthMedicalHistoryItem", { by: ["label"] }), code("HEALTH_DATA_ENCRYPTED_FIELD_NOT_QUERYABLE"));
ext.assertHealthQueryable("HealthPatient", { where: { fullName: { contains: "x" }, knownAllergies: { not: null } }, orderBy: { createdAt: "desc" } });
ext.assertHealthQueryable("HealthMedicalRecord", { where: { summary: null } });

// 7. The data model: every listed field exists and is a text column.
const { Prisma } = await import("@prisma/client");
for (const [model, fields] of Object.entries(crypto.HEALTH_ENCRYPTED_FIELDS)) {
  const definition = Prisma.dmmf.datamodel.models.find((candidate) => candidate.name === model);
  assert.ok(definition, `${model} exists`);
  for (const field of fields) {
    const column = definition.fields.find((candidate) => candidate.name === field);
    assert.ok(column && column.kind === "scalar" && column.type === "String", `${model}.${field} is a String column`);
    assert.ok(!column.isUnique && !column.isId, `${model}.${field} is not unique`);
  }
}

// 8. Wiring: the shared client is extended, the build checks the key, no code filters on a sealed field.
const prismaSource = fs.readFileSync("lib/prisma.ts", "utf8");
assert.match(prismaSource, /\$extends\(healthFieldEncryption\)/);
const vercelSh = fs.readFileSync("vercel.sh", "utf8");
assert.ok(vercelSh.indexOf("check-health-encryption-key.mjs") > -1 && vercelSh.indexOf("check-health-encryption-key.mjs") < vercelSh.indexOf("prisma migrate deploy"));
const route = fs.readFileSync("app/api/internal/workflows/process/route.ts", "utf8");
assert.match(route, /healthEncryption"\)==="1"/);
assert.match(route, /HEALTH_DATA_ENCRYPTION_WORKER_SECRET/);
const cron = JSON.parse(fs.readFileSync("vercel.json", "utf8")).crons.find((entry) => entry.path.includes("healthEncryption=1"));
assert.ok(cron, "the backfill has a daily cron, inert until enabled");
assert.match(fs.readFileSync("lib/health-encryption-backfill.ts", "utf8"), /HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED === "true"/);
const sources = [];
const walk = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = `${dir}/${entry.name}`; if (entry.isDirectory()) walk(full); else if (/\.tsx?$/.test(entry.name)) sources.push(full); } };
walk("app/api/enterprise"); for (const file of fs.readdirSync("lib").filter((name) => name.startsWith("health-"))) sources.push(`lib/${file}`);
const sealedNames = new Set(Object.values(crypto.HEALTH_ENCRYPTED_FIELDS).flat().filter((name) => !["summary", "title", "description", "label", "route", "reason"].includes(name)));
for (const file of sources) {
  const text = fs.readFileSync(file, "utf8");
  for (const name of sealedNames) assert.ok(!new RegExp(`\\b${name}\\s*:\\s*\\{\\s*(contains|startsWith|endsWith|in|search)\\b`).test(text), `${file} filters on sealed field ${name}`);
}

// The new encrypted consultation.reason shares its name with unencrypted
// reasons (appointments, stock movements, credit notes, etc.). Check the
// model-qualified Prisma call instead of rejecting valid unrelated searches.
for (const file of sources) {
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const receiver = node.expression.expression;
      if (ts.isPropertyAccessExpression(receiver) && receiver.name.text === "healthConsultation") {
        for (const arg of node.arguments) {
          assert.doesNotMatch(arg.getText(source), /\breason\s*:\s*\{\s*(contains|startsWith|endsWith|in|search)\b/, `${file} filters on sealed HealthConsultation.reason`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
}
assert.ok(crypto.isHealthEncryptedField("HealthConsultation", "reason"));
assert.ok(!crypto.isHealthEncryptedField("HealthAppointment", "reason"));

// 9. No client component reaches the database client (it now loads node:crypto).
const importPattern = /^\s*(?:import|export)\s+(?!type\b)([^;]*?)\s+from\s+["'](@\/[^"']+)["']/gm;
const resolveModule = (spec) => [".ts", ".tsx", "/index.ts", "/index.tsx", ""].map((suffix) => spec.slice(2) + suffix).find((candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile());
const graph = new Map();
const depsOf = (file) => {
  if (graph.has(file)) return graph.get(file);
  const list = [];
  for (const match of fs.readFileSync(file, "utf8").matchAll(importPattern)) {
    const names = match[1].trim();
    if (names.startsWith("{") && names.slice(1, -1).split(",").every((part) => !part.trim() || part.trim().startsWith("type "))) continue;
    const target = resolveModule(match[2]);
    if (target) list.push(target);
  }
  graph.set(file, list);
  return list;
};
const clientFiles = [];
const collect = (dir) => { for (const entry of fs.readdirSync(dir, { withFileTypes: true })) { const full = `${dir}/${entry.name}`; if (entry.isDirectory()) { if (entry.name !== "node_modules") collect(full); } else if (/\.tsx?$/.test(entry.name) && /^\s*["']use client["']/.test(fs.readFileSync(full, "utf8").slice(0, 200))) clientFiles.push(full); } };
for (const dir of ["app", "components", "lib", "hooks"]) if (fs.existsSync(dir)) collect(dir);
for (const file of clientFiles) {
  const seen = new Set([file]);
  const stack = [file];
  while (stack.length) {
    const current = stack.pop();
    assert.notEqual(current, "lib/prisma.ts", `client file ${file} imports the database client`);
    for (const next of depsOf(current)) if (!seen.has(next)) { seen.add(next); stack.push(next); }
  }
}

// 10. Build guard.
assert.deepEqual(checkHealthEncryptionKey({ HEALTH_DATA_ENCRYPTION_KEY: keyA }), []);
assert.deepEqual(checkHealthEncryptionKey({ HEALTH_DATA_ENCRYPTION_KEY: keyB, HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS: keyA }), []);
assert.equal(checkHealthEncryptionKey({}).length, 1);
assert.equal(checkHealthEncryptionKey({ HEALTH_DATA_ENCRYPTION_KEY: "abc" }).length, 1);
assert.equal(checkHealthEncryptionKey({ HEALTH_DATA_ENCRYPTION_KEY: keyA, HEALTH_DATA_ENCRYPTION_PREVIOUS_KEYS: "nope" }).length, 1);

setEnv(env);
console.log("qa-health-field-encryption-1455: ok");
