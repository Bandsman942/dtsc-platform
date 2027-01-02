import { readingOrder, routesFrom } from "@/lib/enterprise/workflows/run-rules";
import type { WorkflowConditionOperator, WorkflowStepType } from "@/lib/enterprise/workflows/constants";
import type { WorkflowStepInput, WorkflowTransitionInput, WorkflowVersionInput } from "@/lib/enterprise/workflows/validators";

/**
 * How a draft is changed from the screen: a step is put between two others, moved out, or led elsewhere, and the routes follow.
 * Nothing is guessed about a route that carries its own condition: it is kept as it was written. No access to data here.
 */
export type Draft = WorkflowVersionInput;
export type DraftStep = WorkflowStepInput;
export type Answer = "DEFAULT" | "TRUE" | "FALSE" | "APPROVED" | "REJECTED" | "CANCELLED";
export type Way = { answer: Answer; to: string | null; /** Led by a condition of its own, or by several routes: read here, not changed. */ kept: boolean };
type Saved = { steps: Array<{ code: string; name: string; description?: string | null; stepType: string; position: number; configurationJson: unknown }>; transitions: Array<{ fromStep: { code: string }; toStep: { code: string }; outcome: string | null; priority: number; conditionJson: unknown }>; configurationJson?: unknown };

const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** A version as the server keeps it, written back the way it is sent. */
export function draftOf(version: Saved): Draft {
  return {
    steps: version.steps.map((step) => ({ code: step.code, name: step.name, ...(step.description ? { description: step.description } : {}), stepType: step.stepType, position: step.position, configuration: object(step.configurationJson) })) as unknown as DraftStep[],
    transitions: version.transitions.map((route) => ({ fromStepCode: route.fromStep.code, toStepCode: route.toStep.code, ...(route.outcome ? { outcome: route.outcome as Answer } : {}), priority: route.priority, ...(route.conditionJson ? { condition: route.conditionJson as WorkflowTransitionInput["condition"] } : {}) })),
    ...(version.configurationJson ? { configuration: version.configurationJson as Draft["configuration"] } : {}),
  };
}

export const answersOf = (type: string): Answer[] => type === "END" ? [] : type === "CONDITION" ? ["TRUE", "FALSE"] : type === "CREATE_APPROVAL" ? ["APPROVED", "REJECTED", "CANCELLED"] : ["DEFAULT"];
const answer = (route: WorkflowTransitionInput) => route.outcome || "DEFAULT";
const routesOf = (draft: Draft) => draft.transitions.map((route) => ({ from: route.fromStepCode, to: route.toStepCode, outcome: route.outcome, priority: route.priority }));
/** Where each answer of a step leads. */
export function waysOf(draft: Draft, step: Pick<DraftStep, "code" | "stepType">): Way[] {
  const routes = draft.transitions.filter((route) => route.fromStepCode === step.code);
  return answersOf(step.stepType).map((key) => {
    const own = routes.filter((route) => answer(route) === key || (key !== "DEFAULT" && answer(route) === "DEFAULT"));
    const plain = own.filter((route) => !route.condition).sort((left, right) => left.priority - right.priority);
    return { answer: key, to: plain[0]?.toStepCode ?? null, kept: own.length > 1 || own.some((route) => route.condition) || own.some((route) => answer(route) !== key) };
  });
}
export const stepsInOrder = (draft: Draft) => readingOrder(draft.steps, routesOf(draft));
/** Every step that can come after this one. */
export function after(draft: Draft, code: string) {
  const found = new Set<string>();
  const visit = (from: string) => { for (const route of draft.transitions) if (route.fromStepCode === from && !found.has(route.toStepCode)) { found.add(route.toStepCode); visit(route.toStepCode); } };
  visit(code);
  return found;
}
/** Where a step may lead: anywhere that does not come back to it. */
export const destinations = (draft: Draft, code: string) => stepsInOrder(draft).filter((step) => step.code !== code && step.stepType !== "START" && !after(draft, step.code).has(code));

/** Positions follow the order of reading, and an end that nothing leads to any more goes away with what led to it. */
function tidy(draft: Draft): Draft {
  const reached = new Set(draft.transitions.map((route) => route.toStepCode));
  const ends = draft.steps.filter((step) => step.stepType === "END");
  const idle = new Set(ends.filter((step) => !reached.has(step.code)).map((step) => step.code));
  const steps = draft.steps.filter((step) => !idle.has(step.code) || ends.length === idle.size);
  const order = readingOrder(steps, routesOf(draft)).map((step) => step.code);
  return { ...draft, steps: steps.map((step) => ({ ...step, position: order.indexOf(step.code) })).sort((left, right) => left.position - right.position) };
}
function route(from: string, to: string, key: Answer): WorkflowTransitionInput { return { fromStepCode: from, toStepCode: to, outcome: key, priority: key === "CANCELLED" ? 1 : 0 }; }
function lead(draft: Draft, code: string, key: Answer, to: string): Draft {
  const others = draft.transitions.filter((entry) => !(entry.fromStepCode === code && answer(entry) === key));
  return { ...draft, transitions: [...others, route(code, to, key)] };
}
/** Leads an answer elsewhere. What is refused and what is cancelled go together until they are told apart. */
export function setWay(draft: Draft, code: string, key: Answer, to: string): Draft {
  const step = draft.steps.find((entry) => entry.code === code);
  if (!step) return draft;
  const before = waysOf(draft, step), way = before.find((entry) => entry.answer === key);
  if (!way || way.kept || way.to === to) return draft;
  const cancelled = before.find((entry) => entry.answer === "CANCELLED");
  const together = key === "REJECTED" && cancelled && !cancelled.kept && (cancelled.to === way.to || cancelled.to === null);
  const next = lead(draft, code, key, to);
  return tidy(together ? lead(next, code, "CANCELLED", to) : next);
}

const PREFIX: Record<string, string> = { CONDITION: "QUESTION", CREATE_APPROVAL: "APPROVAL", CREATE_TASK: "TASK", NOTIFICATION: "NOTICE", WAIT_UNTIL: "WAIT", DOMAIN_ACTION: "ACTION", ASSIGN: "PERSON", END: "END" };
/** The name of a step inside the engine. Nobody has to write it. */
export function newCode(draft: Draft, type: string) {
  const taken = new Set(draft.steps.map((step) => step.code));
  for (let count = 1; ; count += 1) { const code = `${PREFIX[type] || "STEP"}_${count}`; if (!taken.has(code)) return code; }
}
type Content = Omit<DraftStep, "code" | "position">;
/** The end of what was refused, made if the draft has none. */
function refusedEnd(draft: Draft, name: string) {
  const found = draft.steps.find((step) => step.stepType === "END" && step.configuration.outcome === "REJECTED");
  if (found) return { draft, code: found.code };
  const code = newCode(draft, "END");
  return { draft: { ...draft, steps: [...draft.steps, { code, name, stepType: "END", position: draft.steps.length, configuration: { outcome: "REJECTED" } } as DraftStep] }, code };
}
/** Puts a step on a way: what came next comes after it. `endNames`: what the ends that have to be made are called. */
export function insertStep(draft: Draft, place: { after: string; answer: Answer }, content: Content, endNames: { refused: string }): { draft: Draft; code: string } {
  const from = draft.steps.find((step) => step.code === place.after);
  const former = from ? waysOf(draft, from).find((way) => way.answer === place.answer)?.to : null;
  const fallback = draft.steps.find((step) => step.stepType === "END" && step.configuration.outcome !== "REJECTED")?.code || draft.steps.find((step) => step.stepType === "END")?.code;
  const next = former || fallback;
  if (!from || !next) return { draft, code: "" };
  const code = newCode(draft, content.stepType);
  let grown: Draft = { ...draft, steps: [...draft.steps, { ...content, code, position: draft.steps.length } as DraftStep] };
  const both = from.stepType === "CREATE_APPROVAL" && place.answer === "REJECTED" && waysOf(draft, from).find((way) => way.answer === "CANCELLED")?.to === former;
  grown = lead(grown, from.code, place.answer, code);
  if (both) grown = lead(grown, from.code, "CANCELLED", code);
  if (content.stepType === "CREATE_APPROVAL") {
    const refused = refusedEnd(grown, endNames.refused);
    grown = lead(lead(lead(refused.draft, code, "APPROVED", next), code, "REJECTED", refused.code), code, "CANCELLED", refused.code);
  } else for (const key of answersOf(content.stepType)) grown = lead(grown, code, key, next);
  return { draft: tidy(grown), code };
}
export const updateStep = (draft: Draft, code: string, content: Partial<Content>): Draft => ({ ...draft, steps: draft.steps.map((step) => step.code === code ? { ...step, ...content } as DraftStep : step) });
/** Takes a step away: what led to it leads to what it led to, by its likely way. */
export function removeStep(draft: Draft, code: string): Draft {
  const step = draft.steps.find((entry) => entry.code === code);
  if (!step || step.stepType === "START") return draft;
  const next = routesFrom(routesOf(draft), code)[0]?.to;
  const transitions = draft.transitions.filter((entry) => entry.fromStepCode !== code).flatMap((entry) => entry.toStepCode !== code ? [entry] : next && next !== entry.fromStepCode ? [{ ...entry, toStepCode: next }] : []);
  return tidy({ ...draft, steps: draft.steps.filter((entry) => entry.code !== code), transitions });
}
/** The same step once more, right after it on its likely way. */
export function duplicateStep(draft: Draft, code: string, name: string, endNames: { refused: string }) {
  const step = draft.steps.find((entry) => entry.code === code);
  const way = step && waysOf(draft, step)[0];
  if (!step || !way || way.kept || step.stepType === "START") return { draft, code: "" };
  const { stepType, configuration, description } = step;
  return insertStep(draft, { after: code, answer: way.answer }, { stepType, configuration, description, name } as Content, endNames);
}
/** What a workflow begins with when it does not come from a template: it starts, and it ends. */
export const emptyDraft = (names: { start: string; end: string }): Draft => ({
  steps: [{ code: "START", name: names.start, stepType: "START", position: 0, configuration: {} }, { code: "END_1", name: names.end, stepType: "END", position: 1, configuration: { outcome: "COMPLETED" } }],
  transitions: [route("START", "END_1", "DEFAULT")],
});

/** The comparisons that make sense for a field. */
export function comparisons(type: "STRING" | "NUMBER" | "DATE" | "BOOLEAN"): WorkflowConditionOperator[] {
  return [...(type === "NUMBER" || type === "DATE" ? ["GREATER_THAN", "GREATER_THAN_OR_EQUAL", "LESS_THAN", "LESS_THAN_OR_EQUAL"] as const : []), "EQUALS", "NOT_EQUALS", "EXISTS", "NOT_EXISTS"];
}
export const ADDABLE: WorkflowStepType[] = ["CREATE_APPROVAL", "NOTIFICATION", "CREATE_TASK", "CONDITION", "WAIT_UNTIL", "DOMAIN_ACTION"];

/** What a text can say of the record, in the words of the reader. The engine keeps its own marks. */
const MARKS = { "entity.reference": ["référence", "reference"], "entity.title": ["titre", "title"], "entity.status": ["état", "status"], "workflow.name": ["workflow", "workflow"], "entity.requesterName": ["demandeur", "requester"], "entity.departmentName": ["département", "department"], "entity.id": ["identifiant", "identifier"] } as const;
/** The ones worth offering: the others come out empty today. */
export const OFFERED_MARKS = ["entity.title", "entity.reference", "workflow.name"] as const;
export const markWord = (mark: keyof typeof MARKS, locale: "fr" | "en") => `[${MARKS[mark][locale === "en" ? 1 : 0]}]`;
export const readMarks = (text: string, locale: "fr" | "en") => text.replace(/{{\s*([a-zA-Z.]+)\s*}}/g, (whole, mark: string) => mark in MARKS ? markWord(mark as keyof typeof MARKS, locale) : whole);
export const writeMarks = (text: string) => text.replace(/\[([^\][]{2,20})\]/g, (whole, word: string) => { const found = Object.entries(MARKS).find(([, words]) => words.some((entry) => entry === word.trim().toLowerCase())); return found ? `{{${found[0]}}}` : whole; });
