import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";

registerHooks({ resolve: (specifier, context, next) => next(specifier.startsWith("@/") ? pathToFileURL(`${process.cwd()}/${specifier.slice(2)}.ts`).href : specifier, context) });
const read = (path) => readFileSync(path, "utf8");
const { mayBeEmbedded } = await import("../lib/ai/data-sensitivity.ts");
const { isKnowledgePreparationRefused, resolveKnowledgeDataClassification, KNOWLEDGE_SUBJECTS } = await import("../lib/enterprise-ai/knowledge-classification.ts");
const { EMBEDDING_SENSITIVE_REFUSED, knowledgeFailureReason } = await import("../lib/ai/knowledge-failures.ts");

// 1. What a document is, from its subject, its former module and its sector.
const classify = (moduleCode, confidentiality = "INTERNAL", sectorCode = "COMMERCE_RETAIL") => resolveKnowledgeDataClassification({ moduleCode, confidentiality, sectorCode });
for (const [classification, modules] of Object.entries({
  HEALTH_SENSITIVE: ["HEALTH", "Santé", "Dossiers patients"],
  HR_SENSITIVE: ["HR", "RH", "Paie", "Salaires", "Ressources humaines", "PAYROLL"],
  FINANCIAL_SENSITIVE: ["FINANCE", "Finances", "Comptabilité", "Trésorerie", "Paiements", "BUDGET"],
  LEGAL_SENSITIVE: ["LEGAL", "Juridique", "Contrats"],
  INTERNAL: [null, "", "Ventes", "Marché", "Stock"],
})) for (const written of modules) assert.equal(classify(written), classification, String(written));
assert.equal(classify("", "CONFIDENTIAL"), "CONFIDENTIAL");
assert.equal(classify("", "INTERNAL", "PHARMACY"), "HEALTH_SENSITIVE");
assert.equal(classify("FINANCE", "PUBLIC", "HEALTH_CARE"), "PUBLIC");

// 2. Every subject of the list but the general one is refused, unless the document is public.
assert.deepEqual(KNOWLEDGE_SUBJECTS.filter((moduleCode) => isKnowledgePreparationRefused({ moduleCode, confidentiality: "MANAGERS_ONLY" })), ["HEALTH", "HR", "FINANCE", "LEGAL"]);
assert.ok(KNOWLEDGE_SUBJECTS.every((moduleCode) => !isKnowledgePreparationRefused({ moduleCode, confidentiality: "PUBLIC" })));

// 3. Nothing leaves without a known and allowed classification.
assert.equal(mayBeEmbedded([]), false);
assert.equal(mayBeEmbedded(["INTERNAL", "SECRET"]), false);
assert.equal(mayBeEmbedded(["PUBLIC", "INTERNAL", "CONFIDENTIAL"]), true);
assert.equal(knowledgeFailureReason(EMBEDDING_SENSITIVE_REFUSED), "SENSITIVE");
const embeddings = read("lib/ai/embeddings.ts");
assert.match(embeddings, /createEmbeddings\(inputs: string\[\], classifications: readonly AiDataClassification\[\]\) \{\s+if \(inputs\.length && !mayBeEmbedded\(classifications\)\) throw/, "The last point before the provider refuses a sensitive text.");

// 4. The refusal comes before the storage, and a stored one is not prepared again.
const knowledge = read("lib/enterprise-ai/knowledge.ts");
const refusal = knowledge.indexOf("throw new Error(KNOWLEDGE_SENSITIVE_REFUSED)");
assert.ok(refusal > 0 && refusal < knowledge.indexOf("enterpriseAiKnowledgeSource.create("), "Refused before the document is stored.");
assert.match(knowledge, /dataClassification: \{ notIn: \[\.\.\.NEVER_EMBEDDED_CLASSIFICATIONS\] \}/);
const upload = read("app/api/enterprise/ai/knowledge-sources/route.ts");
assert.ok(upload.indexOf("statusCode: 422") < upload.indexOf("await prepareEnterpriseAiKnowledgeSource("));
const action = read("app/api/enterprise/ai/knowledge-sources/[id]/route.ts");
assert.ok(action.indexOf("isKnowledgePreparationRefused(source)") < action.indexOf('status: "PROCESSING", errorMessage: null'));
assert.match(action, /source\._count\.chunks \? "READY" : "FAILED"/, "A restored document is ready only when it is prepared.");
for (const path of ["app/api/enterprise/ai/chat/route.ts", "app/api/enterprise/ai/agent/route.ts", "lib/ai/agent/resume.ts"]) assert.match(read(path), /dataClassifications: preparedTurn\.routePolicy\.dataClassifications/, path);

console.log("PASS sensitive documents #1514 — subjects, former modules and sectors classified, nothing sensitive sent to be prepared");
