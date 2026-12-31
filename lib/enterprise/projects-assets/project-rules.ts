/** What a project allows, read by its lists, its record, its writes and the dashboards: one rule, one place. */
export const PROJECT_OPEN_STATUSES = ["DRAFT", "PLANNED", "ACTIVE", "IN_PROGRESS", "AT_RISK", "BLOCKED"];
export const PROJECT_FINISHED_STATUSES = ["COMPLETED", "CLOSED", "CANCELLED"];
export const projectIsOpen = (status: string) => PROJECT_OPEN_STATUSES.includes(status);

export type ProjectAction = "PLAN" | "START" | "MARK_AT_RISK" | "BLOCK" | "RESUME" | "COMPLETE" | "REOPEN" | "CLOSE" | "CANCEL";
export const PROJECT_TRANSITIONS: Record<string, ProjectAction[]> = {
  DRAFT: ["PLAN", "CANCEL"],
  PLANNED: ["START", "CANCEL"],
  ACTIVE: ["COMPLETE", "MARK_AT_RISK", "BLOCK", "CANCEL"],
  IN_PROGRESS: ["COMPLETE", "MARK_AT_RISK", "BLOCK", "CANCEL"],
  AT_RISK: ["RESUME", "COMPLETE", "BLOCK", "CANCEL"],
  BLOCKED: ["RESUME", "CANCEL"],
  COMPLETED: ["CLOSE", "REOPEN"],
};
/** These say why, so that whoever opens the project later understands its state. */
export const PROJECT_REASONED_ACTIONS: ProjectAction[] = ["MARK_AT_RISK", "BLOCK", "REOPEN", "CANCEL"];

export const MILESTONE_DONE = ["COMPLETED", "APPROVED"];
export const MILESTONE_EDITABLE = ["PLANNED", "REJECTED"];
export const DELIVERABLE_EDITABLE = ["DRAFT", "CHANGES_REQUESTED", "REJECTED"];
/** Taken out of the project: it stays in the history, and no longer counts in its progress nor in its end. */
export const ITEM_REMOVED = "CANCELLED";
/** Nothing is expected of these any more. A rejected deliverable still has to be corrected. */
export const DELIVERABLE_SETTLED = ["ACCEPTED", ITEM_REMOVED];

type Item = { status: string };
/** The share of accepted deliverables, or of finished milestones when the project has no deliverable. */
export function projectProgress(project: { status: string; progressPercent: number }, deliverables: { counted: number; accepted: number }, milestones: { counted: number; done: number }) {
  if (["COMPLETED", "CLOSED"].includes(project.status)) return 100;
  if (deliverables.counted) return Math.round((deliverables.accepted / deliverables.counted) * 100);
  if (milestones.counted) return Math.round((milestones.done / milestones.counted) * 100);
  return project.progressPercent;
}

/** Everything that still keeps a project from being completed, told at once and before the attempt. */
export function completionBlockers(project: { milestones: Item[]; deliverables: Item[]; risks: Item[]; issues: Item[] }) {
  const count = (items: Item[], waits: (status: string) => boolean) => items.filter((item) => waits(item.status)).length;
  return {
    milestones: count(project.milestones, (status) => status !== ITEM_REMOVED && !MILESTONE_DONE.includes(status)),
    deliverables: count(project.deliverables, (status) => status !== ITEM_REMOVED && status !== "ACCEPTED"),
    risks: count(project.risks, (status) => status === "OPEN"),
    issues: count(project.issues, (status) => status === "OPEN"),
  };
}

/** Whoever made a deliverable, or sent it, does not judge it. */
export const mayReviewDeliverable = (deliverable: { createdByUserId: string }, submittedByUserId: string | null | undefined, userId: string) =>
  deliverable.createdByUserId !== userId && submittedByUserId !== userId;
