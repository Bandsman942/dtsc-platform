import { z } from "zod";

const label = z.string().trim().min(1).max(120);
const description = z.string().trim().min(1).max(500);
const valueText = z.string().trim().min(1).max(100);
const decimal = z.string().regex(/^-?(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/);
const base = { title: label, context: description };
const month = z.string().regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])$/);
const date = z.string().regex(/^[1-9]\d{3}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/).refine(value => {
  // A civil date is not an instant. Validate the Gregorian month directly,
  // without deriving a business date from a UTC timestamp.
  const [year, monthNumber, day] = value.split("-").map(Number);
  return monthNumber >= 1 && monthNumber <= 12 && day >= 1 && day <= daysInCivilMonth(year, monthNumber);
});
function daysInCivilMonth(year: number, monthNumber: number): number {
  if (monthNumber === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(monthNumber) ? 30 : 31;
}
const option = z.strictObject({ label, detail: description.optional() });
const widget = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("kpi"), items: z.array(z.strictObject({ label, value: valueText, unit: label, detail: description.optional() })).min(1).max(8) }),
  z.strictObject({ ...base, kind: z.literal("bar"), unit: label, items: z.array(z.strictObject({ label, value: decimal })).min(1).max(20) }),
  z.strictObject({ ...base, kind: z.literal("table"), headers: z.array(label).min(1).max(10), rows: z.array(z.array(valueText).min(1).max(10)).min(1).max(50) }),
  z.strictObject({ ...base, kind: z.literal("timeline"), items: z.array(z.strictObject({ when: label, label, detail: description })).min(1).max(20) }),
  z.strictObject({ ...base, kind: z.literal("alert"), tone: z.enum(["info", "warning", "danger"]), detail: description }),
  z.strictObject({ ...base, kind: z.literal("calendar"), month, events: z.array(z.strictObject({ date, label, detail: description.optional() })).max(40) }),
  z.strictObject({ ...base, kind: z.literal("flow"), steps: z.array(z.strictObject({ label, detail: description.optional() })).min(2).max(12) }),
  z.strictObject({ ...base, kind: z.literal("comparison"), options: z.array(option).min(2).max(5), criteria: z.array(z.strictObject({ label, values: z.array(valueText).min(2).max(5) })).min(1).max(15) }),
  z.strictObject({ ...base, kind: z.literal("formula"), expression: z.string().trim().min(1).max(200), detail: description.optional() }),
  z.strictObject({ ...base, kind: z.literal("preview"), label, text: z.string().min(1).max(8_000) }),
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
  if (parsed.kind === "calendar" && parsed.events.some(event => !event.date.startsWith(parsed.month + "-"))) return null;
  if (parsed.kind === "comparison" && parsed.criteria.some(criterion => criterion.values.length !== parsed.options.length)) return null;
  return parsed;
}

type LocatedAssistantFence = { info: string; startLine: number; endLine: number };

/** Return only closed top-level Markdown fences. */
export function locateAssistantFences(content: string): LocatedAssistantFence[] {
  if (content.length > 200_000) return [];
  const located: LocatedAssistantFence[] = [];
  const lines = content.split("\n");
  let open: { marker: string; info: string; index: number } | null = null;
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
    located.push({ info: open.info, startLine: open.index, endLine: index });
    open = null;
  }
  return located;
}

/** Interpret valid widget fences and retain unrecognized markup as Markdown. */
type LocatedAssistantWidget = { widget: AssistantWidget; startLine: number; endLine: number };
export function locateAssistantWidgets(content: string): LocatedAssistantWidget[] {
  const located: LocatedAssistantWidget[] = [];
  const lines = content.split("\n");
  for (const { info, startLine, endLine } of locateAssistantFences(content)) {
    if (info !== "dtsc-widget") continue;
    const widget = parseAssistantWidget(lines.slice(startLine + 1, endLine).join("\n"));
    if (widget) located.push({ widget, startLine, endLine });
    if (located.length === 8) break;
  }
  return located;
}

export function splitAssistantResponse(content: string): AssistantResponsePart[] {
  const located=locateAssistantWidgets(content);
  if(!located.length)return [{kind:"markdown",content}];
  const lines=content.split("\n");
  const parts:AssistantResponsePart[]=[];
  let cursor=0;
  for(const item of located){
    if(item.startLine>cursor)parts.push({kind:"markdown",content:lines.slice(cursor,item.startLine).join("\n")});
    parts.push({kind:"widget",widget:item.widget});
    cursor=item.endLine+1;
  }
  if(cursor<lines.length)parts.push({kind:"markdown",content:lines.slice(cursor).join("\n")});
  return parts;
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
    '{"kind":"calendar","title":"...","context":"...","month":"2026-12","events":[{"date":"2026-12-05","label":"...","detail":"..."}]}',
    '{"kind":"flow","title":"...","context":"...","steps":[{"label":"..."},{"label":"..."}]}',
    '{"kind":"comparison","title":"...","context":"...","options":[{"label":"A"},{"label":"B"}],"criteria":[{"label":"...","values":["...","..."]}]}',
    '{"kind":"formula","title":"...","context":"...","expression":"x^{2}+1","detail":"..."}',
    '{"kind":"preview","title":"...","context":"...","label":"...","text":"..."}',
  ].join("\n") + "\n" + (locale === "en" ? "Bar values must be plain decimal strings, with the same explicit unit for every item; no percentages or totals inferred by the renderer. Calendar dates are explicit ISO dates within the given month, not bookings. Flow is a linear sequence. Formula supports basic operators, powers, subscripts, fractions and roots only, without evaluation. Preview is plain text only, not an executable document." : "Les valeurs du graphique sont des chaînes décimales simples de même unité explicite ; le moteur n'infère aucun pourcentage ni total. Les dates du calendrier sont explicites au format ISO dans le mois indiqué, sans réservation. Le diagramme est une séquence linéaire. La formule accepte opérateurs simples, puissances, indices, fractions et racines, sans évaluation. L'aperçu est du texte brut, pas un document exécutable.");
}

export function assistantCalendarDays(monthValue: string): Array<string | null> {
  if (!month.safeParse(monthValue).success) return [];
  const [year, m] = monthValue.split("-").map(Number);
  const offset = (new Date(Date.UTC(year, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = daysInCivilMonth(year, m);
  const days: Array<string | null> = Array.from({length:offset}, () => null);
  for (let day = 1; day <= count; day++) days.push(monthValue + "-" + String(day).padStart(2, "0"));
  while (days.length % 7) days.push(null);
  return days;
}

export type ArtifactTable = Extract<AssistantWidget,{kind:"table"}>;
type Located = ReturnType<typeof locateAssistantWidgets>[number];
/** Change just the selected validated block, preserving other source bytes.
 * Reject stale ranges, wrong shapes and overflowing drafts. */
export function replaceArtifactTable(content:string,original:Located,next:ArtifactTable):string|null {
  if(original.widget.kind!=="table"||next.kind!=="table")return null;
  const current=locateAssistantWidgets(content).find(item=>item.startLine===original.startLine&&item.endLine===original.endLine);
  if(!current||JSON.stringify(current.widget)!==JSON.stringify(original.widget))return null;
  const raw=JSON.stringify(next),validated=parseAssistantWidget(raw);
  if(!validated||validated.kind!=="table"||validated.title!==next.title||validated.context!==next.context||JSON.stringify(validated.headers)!==JSON.stringify(next.headers)||JSON.stringify(validated.rows)!==JSON.stringify(next.rows))return null;
  const lines=content.split("\n"),fence="\x60\x60\x60";
  // Preserve the original newline style at the boundary of the edited block.
  const cr=lines[original.endLine].endsWith("\r")?"\r":"";
  const replacement=[fence+"dtsc-widget"+cr,raw+cr,fence+cr];
  const value=[...lines.slice(0,original.startLine),...replacement,...lines.slice(original.endLine+1)].join("\n");
  return value.length<=100000?value:null;
}

// Structured editing never changes widget kind or interprets arbitrary code.
export function editArtifactWidget(content:string,original:Located,raw:string):string|null{
  const current=locateAssistantWidgets(content).find(item=>item.startLine===original.startLine&&item.endLine===original.endLine);
  if(!current||JSON.stringify(current.widget)!==JSON.stringify(original.widget))return null;
  const next=parseAssistantWidget(raw);
  if(!next||next.kind!==current.widget.kind)return null;
  const lines=content.split("\n"),fence="\x60\x60\x60";
  const cr=lines[current.endLine].endsWith("\r")?"\r":"";
  const value=[...lines.slice(0,current.startLine),fence+"dtsc-widget"+cr,JSON.stringify(next)+cr,fence+cr,...lines.slice(current.endLine+1)].join("\n");
  return value.length<=100000?value:null;
}
export function appendArtifactWidget(content:string,raw:string):string|null{
  const next=parseAssistantWidget(raw),before=locateAssistantWidgets(content);
  if(!next||before.length>=8)return null;
  const fence="\x60\x60\x60",value=content+"\n\n"+fence+"dtsc-widget\n"+JSON.stringify(next)+"\n"+fence;
  if(value.length>100000)return null;
  const after=locateAssistantWidgets(value);
  // Refuse append into an unclosed code fence or one that changes earlier widgets.
  if(after.length!==before.length+1||JSON.stringify(after.slice(0,-1))!==JSON.stringify(before)||JSON.stringify(after[after.length-1].widget)!==JSON.stringify(next))return null;
  return value;
}
