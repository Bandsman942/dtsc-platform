/**
 * Design 3.0, lot 9 4/5 (#1509): what the agent produces during a run.
 * Pure: the two control tools, their checks and the way the interface shows them.
 *
 * - A document (text, table or presentation, in Markdown) opens in the Studio, where the person
 *   edits it and saves it as a version of the answer. Nothing is published or shared.
 * - An enterprise action draft (task, request, meeting, prospect, budget, purchases report) is checked
 *   against the same schema as in the Studio, then waits there for the person's approval: the agent
 *   never writes a business record. Drafts are offered only where the person may prepare actions.
 * - Both are control tools of the loop, outside the Tool Gateway, like the plan (lot 9 2/5).
 */
import { enterpriseActionCodes, enterpriseActionInputs, type EnterpriseActionCode } from "@/lib/ai/tools/enterprise-action-contract";

export const AGENT_DOCUMENT_TOOL = "AGENT_DOCUMENT_CREATE" as const;
export const AGENT_ACTION_DRAFT_TOOL = "AGENT_ACTION_DRAFT_PREPARE" as const;
export const AGENT_DOCUMENT_FORMATS = ["TEXT", "TABLE", "PRESENTATION"] as const;
export type AgentDocumentFormat = (typeof AGENT_DOCUMENT_FORMATS)[number];
export const AGENT_OUTPUT_LIMITS = Object.freeze({ title: 120, content: 20_000, documentsPerRun: 3, draftsPerRun: 3 });

const clean = (value: unknown, max: number) => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text && text.length <= max ? text : null;
};

export function parseAgentDocument(args: unknown): { title: string; format: AgentDocumentFormat; content: string } | null {
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const value = args as Record<string, unknown>;
  const title = clean(value.title, AGENT_OUTPUT_LIMITS.title)?.replace(/\s+/g, " ");
  const content = clean(value.content, AGENT_OUTPUT_LIMITS.content);
  const format = (AGENT_DOCUMENT_FORMATS as readonly unknown[]).includes(value.format) ? value.format as AgentDocumentFormat : null;
  return title && content && format ? { title, format, content } : null;
}

/** A draft follows the Studio's own schema for that action; its title is what the person reads. */
export function parseAgentActionDraft(args: unknown): { toolCode: EnterpriseActionCode; arguments: Record<string, unknown>; title: string } | null {
  if (!args || typeof args !== "object" || Array.isArray(args)) return null;
  const value = args as Record<string, unknown>;
  const toolCode = (enterpriseActionCodes as readonly unknown[]).includes(value.toolCode) ? value.toolCode as EnterpriseActionCode : null;
  if (!toolCode) return null;
  const parsed = enterpriseActionInputs[toolCode].safeParse(value.arguments);
  if (!parsed.success) return null;
  const data = parsed.data as Record<string, unknown>;
  const title = String(data.title ?? data.legalName ?? "").trim().slice(0, AGENT_OUTPUT_LIMITS.title);
  return title ? { toolCode, arguments: data, title } : null;
}

/** The control tools as the model sees them; drafts only where the person may prepare actions. */
export function agentOutputProviderTools(input: { actionDrafts: boolean }) {
  const document = {
    code: AGENT_DOCUMENT_TOOL,
    description: "Créer un document du Studio pour la personne : texte, tableau ou présentation, en Markdown (titres, listes, tableaux Markdown ; une présentation sépare ses diapositives par ---). À utiliser quand la demande appelle un livrable à garder ou à retravailler. Le document s’ouvre au Studio ; rien n’est publié ni partagé.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["title", "format", "content"],
      properties: {
        title: { type: "string", minLength: 1, maxLength: AGENT_OUTPUT_LIMITS.title },
        format: { enum: AGENT_DOCUMENT_FORMATS },
        content: { type: "string", minLength: 1, maxLength: AGENT_OUTPUT_LIMITS.content },
      },
    },
  };
  if (!input.actionDrafts) return [document];
  const draft = {
    code: AGENT_ACTION_DRAFT_TOOL,
    description: "Préparer un brouillon d’action d’entreprise (ERP_TASK_CREATE, ERP_INTERNAL_REQUEST_DRAFT_CREATE, ERP_MEETING_CREATE, ERP_CRM_PROSPECT_CREATE, ERP_BUDGET_DRAFT_CREATE ou ERP_PROCUREMENT_REPORT_GENERATE) avec ses arguments complets. Le brouillon n’écrit rien : la personne le vérifie et le valide elle-même au Studio.",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["toolCode", "arguments"],
      properties: {
        toolCode: { enum: enterpriseActionCodes },
        arguments: { type: "object" },
      },
    },
  };
  return [document, draft];
}

export const AGENT_OUTPUT_INSTRUCTION = "Livrables : pour un document à garder (compte rendu, tableau, présentation), crée-le avec AGENT_DOCUMENT_CREATE plutôt que de tout mettre dans la réponse, puis résume-le en une ou deux phrases. Un brouillon d’action préparé avec AGENT_ACTION_DRAFT_PREPARE n’est jamais exécuté : dis que la personne peut le vérifier et le valider au Studio.";

export function agentOutputResult(kind: "DOCUMENT_SAVED" | "DRAFT_SAVED" | "DOCUMENT_INVALID" | "DRAFT_INVALID" | "LIMIT") {
  if (kind === "DOCUMENT_SAVED") return JSON.stringify({ ok: true, status: "DOCUMENT_SAVED", note: "Le document est dans le volet Résultats ; la personne l’ouvre au Studio." });
  if (kind === "DRAFT_SAVED") return JSON.stringify({ ok: true, status: "DRAFT_SAVED", note: "Brouillon seulement : rien n’est créé tant que la personne ne l’a pas validé au Studio." });
  if (kind === "LIMIT") return JSON.stringify({ ok: false, status: "LIMIT_REACHED", reason: `Au plus ${AGENT_OUTPUT_LIMITS.documentsPerRun} documents et ${AGENT_OUTPUT_LIMITS.draftsPerRun} brouillons par exécution.` });
  if (kind === "DOCUMENT_INVALID") return JSON.stringify({ ok: false, status: "INVALID_INPUT", reason: `Un titre court, un format TEXT, TABLE ou PRESENTATION et un contenu Markdown de ${AGENT_OUTPUT_LIMITS.content} caractères au plus sont requis.` });
  return JSON.stringify({ ok: false, status: "INVALID_INPUT", reason: "Le code d’action ou ses arguments ne respectent pas le formulaire du Studio." });
}

/** How an output reads in the Results panel: words for the person, never a code. */
export type AgentOutputView = {
  id: string;
  kind: "DOCUMENT" | "ACTION_DRAFT";
  title: string;
  format: AgentDocumentFormat | null;
  content: string | null;
  toolCode: EnterpriseActionCode | null;
  arguments: Record<string, unknown> | null;
  /** The answer where the Studio opens it; null until the run has answered. */
  messageId: string | null;
};

export function agentOutputView(row: { id: string; kind: string; title: string; format: string | null; content: string | null; toolCode: string | null; argumentsJson: unknown; messageId: string | null; enterpriseMessageId: string | null }): AgentOutputView {
  const draft = row.kind === "ACTION_DRAFT";
  return {
    id: row.id,
    kind: draft ? "ACTION_DRAFT" : "DOCUMENT",
    title: row.title,
    format: (AGENT_DOCUMENT_FORMATS as readonly string[]).includes(row.format || "") ? row.format as AgentDocumentFormat : null,
    content: draft ? null : row.content,
    toolCode: draft && (enterpriseActionCodes as readonly string[]).includes(row.toolCode || "") ? row.toolCode as EnterpriseActionCode : null,
    arguments: draft && row.argumentsJson && typeof row.argumentsJson === "object" && !Array.isArray(row.argumentsJson) ? row.argumentsJson as Record<string, unknown> : null,
    messageId: row.messageId || row.enterpriseMessageId || null,
  };
}
