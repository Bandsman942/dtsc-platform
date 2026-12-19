import assert from "node:assert/strict";
import { calculateSupportSla, transitionTiming, isCompleted, supportSlaBreached } from "../lib/support-sla.ts";

const hour = 3600000;
const start = new Date("2026-12-19T08:00:00Z");
const after = (h) => new Date(start.getTime() + h * hour);
const timing = calculateSupportSla("MEDIUM", start);
const fresh = {
  status: "OPEN",
  createdAt: start,
  priority: "MEDIUM",
  firstRespondedAt: null,
  resolvedAt: null,
  closedAt: null,
  slaPausedAt: null,
  slaBreachedAt: null,
  slaResolutionDueAt: timing.resolutionDueAt,
  slaFirstResponseDueAt: timing.firstResponseDueAt,
};
const change = (ticket, h, data) => ({
  ...ticket,
  ...transitionTiming(ticket, { status: ticket.status, ...data }, after(h)),
});
assert.equal(isCompleted("OPEN"), false);
assert.equal(isCompleted("RESOLVED"), true);
const paused = change(fresh, 2, { pauseSla: true });
assert.deepEqual(change(paused, 5, { pauseSla: true }).slaPausedAt, after(2));
const resumed = change(paused, 6, { pauseSla: false });
assert.equal(resumed.slaPausedAt, null);
assert.deepEqual(resumed.slaFirstResponseDueAt, after(12));
assert.deepEqual(resumed.slaResolutionDueAt, after(76));
const changed = change(resumed, 7, { priority: "HIGH" });
assert.deepEqual(changed.slaFirstResponseDueAt, after(8));
assert.deepEqual(changed.slaResolutionDueAt, after(28));
assert.deepEqual(change(changed, 9, {}).slaBreachedAt, after(9));
const done = change(changed, 10, { status: "RESOLVED" });
const closed = change(done, 14, { status: "CLOSED" });
assert.deepEqual(closed.resolvedAt, after(10));
assert.deepEqual(closed.closedAt, after(14));
const reopened = change(closed, 20, { status: "IN_PROGRESS" });
assert.equal(reopened.resolvedAt, null);
assert.equal(reopened.closedAt, null);
assert.equal(reopened.slaBreachedAt, null);
assert.deepEqual(reopened.slaFirstResponseDueAt, after(24));
assert.deepEqual(reopened.slaResolutionDueAt, after(44));
assert.equal(supportSlaBreached({ dueAt: after(3), pausedAt: after(2), now: after(5) }), false);
console.log("Support #1310 · timing, pause, resume, priority, resolution and reopening passed");
