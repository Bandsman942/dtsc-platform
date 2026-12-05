import { z } from "zod";

const label = z.string().trim().min(1).max(120);
const description = z.string().trim().min(1).max(500);
const valueText = z.string().trim().min(1).max(100);
const decimal = z.string().regex(/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/);
const base = { title: label, context: description };
const widget = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("kpi"), items: z.array(z.strictObject({ label, value: valueText, unit: label, detail: description.optional() })).min(1).max(8) }),
  z.strictObject({ ...base, kind: z.literal("bar"), unit: label, items: z.array(z.strictObject({ label, value: decimal })).min(1).max(20) }),
  z.strictObject({ ...base, kind: z.literal("table"), headers: z.array(label).min(1).max(10), rows: z.array(z.array(valueText).min(1).max(10)).min(1).max(50) }),
  z.strictObject({ ...base, kind: z.literal("timeline"), items: z.array(z.strictObject({ when: label, label, detail: description })).min(1).max(20) }),
  z.strictObject({ ...base, kind: z.literal("alert"), tone: z.enum(["info", "warning", "danger"]), detail: description }),
]);
export type AssistantWidget = z.infer<typeof widget>;
export type AssistantResponsePart = { kind: "markdown"; content: string } | { kind: "widget"; widget: AssistantWidget };

export function parseAssistantWidget(raw: string): AssistantWidget | null {
  if (raw.length > 24_000) return null;
  let input: unknown;
  try { input = JSON.parse(raw); } catch { return null; }
  const result = widget.safeParse(input);
  if (!result.success) return null;
  const parsed = result.data;
  if (parsed.kind === "table" && parsed.rows.some(row => row.length !== parsed.headers.length)) return null;
  return parsed;
}

/** Interpret only closed top-level dtsc-widget fences, never nested ordinary
 * code fences, and retain malformed or unsupported markup as Markdown. */
export function splitAssistantResponse(content: string): AssistantResponsePart[] {
  if (content.length > 200_000) return [{ kind: "markdown", content }];
  const parts: AssistantResponsePart[] = [];
  const lines = content.split("\n");
  let cursor = 0;
  let open: { marker: string; info: string; index: number } | null = null;
  let widgets = 0;
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].replace(/\r$/, "");
    const match = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line);
    if (!match) continue;
    const marker = match[1];
    const info = match[2].trim();
    if (!open) {
      if (marker[0] === "\x60" && info.includes("\x60")) continue;
      open = { marker, info, index };
      continue;
    }
    if (marker[0] !== open.marker[0] || marker.length < open.marker.length || info) continue;
    if (open.info === "dtsc-widget" && widgets < 8) {
      const parsed = parseAssistantWidget(lines.slice(open.index + 1, index).join("\n"));
      if (parsed) {
        if (open.index > cursor) parts.push({ kind: "markdown", content: lines.slice(cursor, open.index).join("\n") });
        parts.push({ kind: "widget", widget: parsed });
        cursor = index + 1;
        widgets++;
      }
    }
    open = null;
  }
  if (cursor < lines.length) parts.push({ kind: "markdown", content: lines.slice(cursor).join("\n") });
  return parts.length ? parts : [{ kind: "markdown", content }];
}

/** This is a presentation hint, not a capability, source or action grant. */
export function buildAssistantWidgetInstruction(locale: string) {
  const intro = locale === "en"
    ? "When a visualization materially helps, optionally emit a closed fenced block with language dtsc-widget and exactly one JSON object. Use only facts supplied by the user or authorized sources, explicitly identify context/period and whether values are hypothetical. Do not invent figures, convert currencies, round exact values or imply an action was performed. Keep ordinary Markdown for simple answers. These widgets are read-only and never execute tools. Use at most 8 blocks. Examples below describe shape only, not facts."
    : "Quand une visualisation améliore réellement la compréhension, tu peux émettre un bloc clôturé de langage dtsc-widget contenant exactement un objet JSON. Utilise uniquement les faits fournis par l'utilisateur ou les sources autorisées, précise contexte/période et caractère hypothétique éventuel. N'invente aucun chiffre, ne convertis pas les devises, n'arrondis pas les valeurs exactes et ne prétends pas exécuter une action. Garde le Markdown normal pour les réponses simples. Ces widgets sont en lecture seule et n'exécutent aucun outil. Au plus 8 blocs. Les exemples suivants illustrent uniquement le format, pas des faits.";
  return intro + "\n" + [
    '{"kind":"kpi","title":"...","context":"...","items":[{"label":"...","value":"...","unit":"...","detail":"..."}]}',
    '{"kind":"bar","title":"...","context":"...","unit":"...","items":[{"label":"...","value":"12.50"}]}',
    '{"kind":"table","title":"...","context":"...","headers":["..."],"rows":[["..."]]}',
    '{"kind":"timeline","title":"...","context":"...","items":[{"when":"...","label":"...","detail":"..."}]}',
    '{"kind":"alert","title":"...","context":"...","tone":"warning","detail":"..."}',
  ].join("\n") + "\n" + (locale === "en" ? "Bar values must be plain decimal strings, with the same explicit unit for every item; no percentages or totals inferred by the renderer." : "Les valeurs du graphique sont des chaînes décimales simples de même unité explicite ; le moteur n'infère aucun pourcentage ni total.");
}
