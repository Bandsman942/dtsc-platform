import type { REQUEST_STATUSES, TASK_STATUSES } from "@/lib/enterprise/core-v2/constants";
import { REQUEST_COORDINATION_ACTIONS, REQUEST_TRANSITIONS, TASK_ACTIONS, TASK_TRANSITIONS } from "@/lib/enterprise/core-v2/constants";

/** What a person may do on a task or on a request. The list, the record and the server read the same rules. */
export type WorkAccess = { submit: boolean; manage: boolean };
export type TaskAction = (typeof TASK_ACTIONS)[number];
export type RequestAction = keyof typeof REQUEST_TRANSITIONS;

export const TASK_OPEN = ["TODO", "IN_PROGRESS", "BLOCKED"];
export const REQUEST_OPEN = ["SUBMITTED", "IN_REVIEW", "APPROVED"];
/** These are read by others: they ask for a reason. */
export const TASK_REASONED: TaskAction[] = ["BLOCK", "CANCEL", "ARCHIVE", "REOPEN"];

type TaskPeople = { status: string; createdByUserId: string; assignedToUserId: string | null };
export function mayActOnTask(task: TaskPeople, action: TaskAction, userId: string, access: WorkAccess) {
  if (access.manage) return true;
  if (!access.submit || action === "ARCHIVE") return false;
  const creator = task.createdByUserId === userId;
  if (action === "CANCEL") return creator;
  if (action === "REOPEN") return creator || (task.status === "DONE" && task.assignedToUserId === userId);
  return task.assignedToUserId ? task.assignedToUserId === userId : creator;
}
export const mayEditTask = (task: TaskPeople, userId: string, access: WorkAccess) =>
  TASK_OPEN.includes(task.status) && (access.manage || (access.submit && [task.createdByUserId, task.assignedToUserId].includes(userId)));
export const taskActions = (task: TaskPeople, userId: string, access: WorkAccess) =>
  TASK_ACTIONS.filter((action) => TASK_TRANSITIONS[action].from.includes(task.status as (typeof TASK_STATUSES)[number]) && mayActOnTask(task, action, userId, access));

type RequestPeople = { status: string; requestedByUserId: string; assignedToUserId: string | null };
export function mayActOnRequest(request: RequestPeople, action: RequestAction, userId: string, access: WorkAccess) {
  const requester = request.requestedByUserId === userId;
  if (action === "SUBMIT") return requester && access.submit;
  if (action === "ARCHIVE") return access.manage;
  if (action === "CANCEL" || action === "RESPOND" || action === "REOPEN") return access.manage || (requester && access.submit);
  return access.manage || (request.assignedToUserId === userId && access.submit);
}
export const mayEditRequest = (request: RequestPeople, userId: string, access: WorkAccess) =>
  request.status === "DRAFT" ? request.requestedByUserId === userId && access.submit : access.manage && ["SUBMITTED", "IN_REVIEW"].includes(request.status);

/** `asked`: someone waits for an answer from the requester. An answer is offered only then. */
export function requestActions(request: RequestPeople, userId: string, access: WorkAccess, asked: boolean) {
  const all = Object.keys(REQUEST_TRANSITIONS) as RequestAction[];
  return all.filter((action) => {
    // Handling a request says how it was handled: the step with an answer takes the place of the one without.
    if (action === "FULFILL" || action === "CLOSE") return false;
    if (action === "RESPOND" && !asked) return false;
    if (action === "REQUEST_INFORMATION" && asked) return false;
    return REQUEST_TRANSITIONS[action].from.includes(request.status as (typeof REQUEST_STATUSES)[number]) && mayActOnRequest(request, action, userId, access);
  });
}
export const isCoordinationAction = (action: RequestAction): action is (typeof REQUEST_COORDINATION_ACTIONS)[number] => (REQUEST_COORDINATION_ACTIONS as readonly string[]).includes(action);
