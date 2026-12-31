/** Shared clinical lifecycle; action names are not interchangeable even when
 * several actions reach the same status. */
const graph: Record<string, Record<string, string>> = {
  DRAFT: { start: "IN_PROGRESS", cancel: "CANCELLED" },
  IN_PROGRESS: { wait_exams: "PENDING_EXAMS", close: "CLOSED", cancel: "CANCELLED" },
  PENDING_EXAMS: { resume: "IN_PROGRESS", review: "REVIEW", cancel: "CANCELLED" },
  REVIEW: { resume: "IN_PROGRESS", close: "CLOSED", cancel: "CANCELLED" },
  CLOSED: { reopen: "IN_PROGRESS" },
};
export const CONSULTATION_PERMISSIONS = ["health.consultations.view", "health.consultations.view_sensitive", "health.consultations.create", "health.consultations.update", "health.consultations.close", "health.consultations.reopen", "health.consultations.cancel"] as const;
export const CONSULTATION_STATUSES = Object.keys(graph).concat("CANCELLED");
export const CONVERTIBLE_APPOINTMENT_STATUSES = ["SCHEDULED", "CONFIRMED", "IN_PROGRESS", "DONE"];
export const CONSULTATION_PAGE_SIZE = 12;
export const CONSULTATION_PICKER_SIZE = 30;
export function consultationNextStatus(status: string, action: string): string | null {
  const actions = Object.hasOwn(graph, status) ? graph[status] : undefined;
  return actions && Object.hasOwn(actions, action) ? actions[action] : null;
}
