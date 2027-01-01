import { mayBeEmbedded } from "@/lib/ai/data-sensitivity";
import type { AiDataClassification } from "@/lib/ai/types";

/** Subjects offered when a document is added. The value is kept in `moduleCode`. */
export const KNOWLEDGE_SUBJECTS = ["", "HEALTH", "HR", "FINANCE", "LEGAL"] as const;

export const KNOWLEDGE_SENSITIVE_REFUSED = "KNOWLEDGE_SENSITIVE_REFUSED";

const HEALTH_SECTORS = new Set(["HEALTH_CARE", "PHARMACY"]);

// `moduleCode` was a free field until #1514: people wrote it in French as well.
const SENSITIVE_MODULES: ReadonlyArray<[RegExp, AiDataClassification]> = [
  [/HEALTH|SANTE|MEDIC|PATIENT|CLINI/, "HEALTH_SENSITIVE"],
  [/HR|\bRH\b|PAYROLL|PAIE(?!M)|SALAIRE|SALARY|SALARIES|PERSONNEL|HUMAINES|HUMAN/, "HR_SENSITIVE"],
  [/FINANCE|FINANCIAL|FINANCIER|ACCOUNT|BUDGET|COMPTA|TRESOR|TREASUR|BANQUE|BANK|PAIEMENT|PAYMENT|FISCAL/, "FINANCIAL_SENSITIVE"],
  [/LEGAL|CONTRACT|CONTRAT|JURIDI|LITIGE/, "LEGAL_SENSITIVE"],
];

export type KnowledgeOrigin = { confidentiality: string; sectorCode?: string | null; moduleCode?: string | null };

export function isHealthSector(sectorCode?: string | null) {
  return HEALTH_SECTORS.has(String(sectorCode || ""));
}

export function resolveKnowledgeDataClassification({ confidentiality, sectorCode, moduleCode }: KnowledgeOrigin): AiDataClassification {
  if (confidentiality === "PUBLIC") return "PUBLIC";
  if (isHealthSector(sectorCode)) return "HEALTH_SENSITIVE";
  const written = String(moduleCode || "").normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
  const sensitive = SENSITIVE_MODULES.find(([pattern]) => pattern.test(written));
  if (sensitive) return sensitive[1];
  if (confidentiality === "CONFIDENTIAL" || confidentiality === "MANAGERS_ONLY") return "CONFIDENTIAL";
  return "INTERNAL";
}

/** Its text would leave DTSC to be prepared: refused (#1514). */
export function isKnowledgePreparationRefused(origin: KnowledgeOrigin) {
  return !mayBeEmbedded([resolveKnowledgeDataClassification(origin)]);
}
