import type { ActivityItem } from "@/components/activities/activity-types";

export const activityViews = ["day","tasks","projects","requests","reviews","work","calendar","reports","procedures","all","hr"] as const;
export type ActivityView = typeof activityViews[number];
export const groupingKeys = ["status","priority","entityType","progress"] as const;
export const taskLanes = ["TODO","IN_PROGRESS","BLOCKED","PENDING_VALIDATION","COMPLETED","VALIDATED"] as const;
export const liveStates = ["TODO","PLANNED","PENDING","OPEN","ASSIGNED","IN_PROGRESS","BLOCKED","REJECTED","LATE","DELAYED","TO_CORRECT","WAITING","CORRECTION_REQUESTED"];
export const PAGE_SIZE = 20;
export const LANE_SIZE = 6;

export type WorkspaceItem = ActivityItem & {
  lane: string; owner: string | null; revision: string; reason: string | null;
  canExecute: boolean; canReview: boolean; canPlan: boolean;
  scheduled: string | null; minutes: number | null; prerequisite: string | null;
  waiting: boolean; done: number; results: number; source: string | null; prerequisiteId: string | null; frequency?: string;
};
export type ActivitySnapshot = {
  rows: WorkspaceItem[]; total: number; filtered: number; counts: Record<string,number>;
  lanes: Record<string,number>; page: number; pending: number; overdue: number;
  completed: number; validated: number; onTime: number; dated: number;
  today: string; minutes: number; approved: number | null; generated: string;
};
export type Query = Record<string, string | string[] | undefined>;
function dateValue(value:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return "";
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value ? value : "";
}
export function readActivityFilters(query: Query) {
  const get = (key:string) => typeof query[key] === "string" ? query[key].trim() : "";
  const view = activityViews.find(key => key === get("view")) ?? "day";
  const group = groupingKeys.find(key => key === get("group")) ?? "status";
  const token = (key:string) => /^[A-Z0-9_]{1,64}$/.test(get(key)) ? get(key) : "";
  const start = dateValue(get("start")), end = dateValue(get("end"));
  return {
    view, group, start, end, q:get("q").slice(0,120), owner:get("owner").slice(0,100),
    mode: get("mode")==="kanban" && !["day","work","reports","hr"].includes(view) ? "kanban" : "list",
    scope: get("scope")==="team" ? "team" : "mine",
    status:token("status"), priority:token("priority"), lane:token("lane"),
    page: Math.max(1,Math.min(10000000, Math.floor(Number(get("page"))) || 1)),
    invalid: Boolean((start && end && start>end) || (get("start") && !start) || (get("end") && !end)),
  };
}
export type ActivityFilters = ReturnType<typeof readActivityFilters>;
export function activityUrl(filters:ActivityFilters, change:Partial<ActivityFilters> = {}) {
  const next = {...filters, page:1, ...change};
  const query = new URLSearchParams();
  for(const [key,value] of Object.entries(next)) {
    if (key !== "invalid" && value && !(key==="page" && value === 1)) query.set(key,String(value));
  }
  return "/activities?" + query.toString();
}
export function allowedTaskSteps(state:string, canExecute:boolean, canReview:boolean) {
  if (state === "PENDING_VALIDATION") return canReview ? ["VALIDATED","REJECTED"] : [];
  if (state === "COMPLETED") return canExecute ? ["PENDING_VALIDATION"] : [];
  if (!canExecute || !liveStates.includes(state)) return [];
  if (state === "BLOCKED") return ["IN_PROGRESS"];
  if (state === "IN_PROGRESS") return ["BLOCKED","COMPLETED","PENDING_VALIDATION"];
  return ["IN_PROGRESS","BLOCKED"];
}
export function weekOf(day:string) {
  const value = new Date(day);
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay()+6)%7));
  const start = value.toISOString().slice(0,10);
  value.setUTCDate(value.getUTCDate()+6);
  return {start,end:value.toISOString().slice(0,10)};
}
