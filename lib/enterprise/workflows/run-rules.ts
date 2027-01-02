/** What a run is waiting for, and the order of its steps. Read by the service and by the screens: no access to data here. */
export const STOPPED_RUNS = ["BLOCKED", "FAILED"] as const;
export const ENDED_RUNS = ["COMPLETED", "REJECTED", "FAILED", "CANCELLED"] as const;
export const isStopped = (status: string) => (STOPPED_RUNS as readonly string[]).includes(status);
/** A failure that nobody took up in a month is history. What is blocked can still go on: it stays until someone decides. */
export const STOPPED_DAYS = 30;

export type RunAction = "RETRY" | "RESTART" | "CANCEL";
export type RunRights = { canRetry: boolean; canCancel: boolean; canStartManual: boolean };
export function runActions(run: { status: string; attemptsLeft: boolean; restartable: boolean }, rights: RunRights): RunAction[] {
  const ended = (ENDED_RUNS as readonly string[]).includes(run.status);
  return [
    ...(isStopped(run.status) && run.attemptsLeft && rights.canRetry ? ["RETRY" as const] : []),
    // Once its attempts are spent a failed run is over: the same record can go through the workflow again.
    ...(run.status === "FAILED" && !run.attemptsLeft && run.restartable && rights.canStartManual ? ["RESTART" as const] : []),
    ...(!ended && rights.canCancel ? ["CANCEL" as const] : []),
  ];
}

export type DefinitionAction = "START" | "PUBLISH" | "EDIT" | "RETIRE" | "ARCHIVE";
export type DefinitionRights = { canStartManual: boolean; canPublish: boolean; canEditDraft: boolean; canCreateDraft: boolean; canRetire: boolean };
/** What can be done with a workflow: its published version works until it is stopped, whatever is being prepared beside it. */
export function definitionActions(definition: { status: string; allowManualStart: boolean; draft: boolean; everRan: boolean }, rights: DefinitionRights): DefinitionAction[] {
  const active = definition.status === "ACTIVE";
  return [
    ...(active && definition.allowManualStart && rights.canStartManual ? ["START" as const] : []),
    ...(definition.draft && rights.canPublish ? ["PUBLISH" as const] : []),
    ...(rights.canEditDraft && (definition.draft || rights.canCreateDraft) ? ["EDIT" as const] : []),
    ...(active && rights.canRetire ? ["RETIRE" as const] : []),
    ...(!active && rights.canRetire ? ["ARCHIVE" as const] : []),
  ];
}

type Step = { code: string; stepType: string; position: number };
type Route = { from: string; to: string; outcome?: string | null; priority?: number };
/** The way things go when everything goes well: yes, approved, next. */
const LIKELY = ["DEFAULT", "TRUE", "APPROVED", "FALSE", "REJECTED", "CANCELLED"];
export const routesFrom = <R extends Route>(routes: R[], code: string) => routes.filter((route) => route.from === code).sort((left, right) => LIKELY.indexOf(left.outcome || "DEFAULT") - LIKELY.indexOf(right.outcome || "DEFAULT") || (left.priority || 0) - (right.priority || 0));
/** The steps from one of them to the end, by the likely way. A graph that loops, as a draft may, stops where it began again. */
export function wayFrom<S extends Step>(steps: S[], routes: Route[], from?: string): S[] {
  const byCode = new Map(steps.map((step) => [step.code, step]));
  const way: S[] = [];
  let current = from ? byCode.get(from) : steps.find((step) => step.stepType === "START");
  while (current && !way.includes(current)) { way.push(current); const next = routesFrom(routes, current.code)[0]; current = next ? byCode.get(next.to) : undefined; }
  return way;
}
/** Every step once, in the order they are met: the likely way first, then what each other answer leads to, then what nothing leads to. */
export function readingOrder<S extends Step>(steps: S[], routes: Route[]): S[] {
  const byCode = new Map(steps.map((step) => [step.code, step]));
  const order: S[] = [];
  const visit = (step: S | undefined) => {
    if (!step || order.includes(step)) return;
    order.push(step);
    for (const route of routesFrom(routes, step.code)) visit(byCode.get(route.to));
  };
  visit(steps.find((step) => step.stepType === "START"));
  for (const step of [...steps].sort((left, right) => left.position - right.position)) if (!order.includes(step)) order.push(step);
  const ends = order.filter((step) => step.stepType === "END");
  return [...order.filter((step) => step.stepType !== "END"), ...ends];
}
