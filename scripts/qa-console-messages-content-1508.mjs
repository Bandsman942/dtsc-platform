import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import ts from "typescript";

// #1508: tickets, mailings, publications and banners. The real rules run against a store in memory.
const read = (path) => readFileSync(path, "utf8");
const DAY = 86_400_000;
const HOUR = 3_600_000;
let store;
const answer = (body, init) => ({ status: init?.status ?? 200, body });
const stubs = {
  "node:crypto": await import("node:crypto"),
  "next/server": { NextResponse: { json: answer }, after: (task) => store.after.push(task) },
  zod: await import("zod"),
  "@prisma/client": {
    Prisma: { sql: (parts, ...values) => ({ parts, values }), join: (values) => values, empty: null, PrismaClientKnownRequestError: class extends Error {} },
    UserRole: { ADMIN: "ADMIN", MANAGER: "MANAGER", SUPPORT: "SUPPORT", CLIENT: "CLIENT" }, UserStatus: { ACTIVE: "ACTIVE" }, TicketPriority: {}, TicketStatus: {},
  },
  "@/lib/prisma": {
    prisma: {
      supportTicket: { findUnique: async () => store.ticket, updateMany: async ({ data }) => { store.saved = data; return { count: 1 }; } },
      ticketMessage: { create: async ({ data }) => { store.message = data; return { id: "message", ...data }; } },
      supportTicketEvent: { create: async ({ data }) => { store.events.push(data); return { id: "event" }; } },
      enterpriseDomainEvent: { create: async ({ data }) => store.queue.push(data), createMany: async ({ data }) => store.queue.push(...data) },
      $transaction: async (work) => typeof work === "function" ? work(stubs["@/lib/prisma"].prisma) : Promise.all(work),
    },
  },
  "@/lib/auth": { getSession: async () => ({ userId: store.me }) },
  "@/lib/settings": { getAppSettings: async () => ({ supportAutoCloseDays: 7 }) },
  "@/lib/audit": { writeApiLog: async () => null, writeAuditLog: async (entry) => store.audit.push(entry) },
  "@/lib/rate-limit": { getRateLimitKey: () => "key", rateLimit: async () => ({ ok: true }) },
  "@/lib/request-security": { isSameOriginRequest: () => true },
  "@/lib/organizations": { DTSC_INTERNAL_ORGANIZATION_ID: "dtsc-internal" },
  "@/lib/notification-targets": { supportNotificationTarget: (id) => `/support?ticketId=${id}` },
  "@/lib/push/queue": { buildWebPushDomainEventData: () => ({}) },
  "@/lib/support-access": {
    supportActor: async (session) => session, supportAgents: async (id) => store.agents.filter((agent) => !id || agent === id).map((agent) => ({ id: agent })),
    canManageSupportTickets: () => store.manages, canUserAccessSupportTicket: (ticket, session) => ticket.userId === session.userId || store.manages,
  },
  "@/lib/support-notify": { notifySupport: async (notice, target) => store.notices.push([notice, target.userIds]), supportReaders: async () => ["reader"] },
};
const loaded = new Map();
function load(path) {
  if (loaded.has(path)) return loaded.get(path).exports;
  const target = { exports: {} };
  loaded.set(path, target);
  const { outputText } = ts.transpileModule(read(path), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } });
  new Function("module", "exports", "require", outputText)(target, target.exports, (id) => {
    if (id in stubs) return stubs[id];
    assert.ok(/^(@|\.)\//.test(id), `${path}: unexpected dependency ${id}`);
    const file = id.startsWith("@/") ? id.slice(2) : join(dirname(path), id).replace(/\.tsx?$/, "");
    return file.endsWith(".json") ? JSON.parse(read(file)) : load(existsSync(`${file}.ts`) ? `${file}.ts` : `${file}.tsx`);
  });
  return target.exports;
}

const now = Date.now();
const ticket = (change = {}) => ({
  id: "ticket", userId: "client", organizationId: "company", assignedToDtscUserId: null, subject: "Panne", status: "OPEN", priority: "MEDIUM", resolution: null,
  createdAt: new Date(now - 2 * HOUR), updatedAt: new Date(now - HOUR), firstRespondedAt: new Date(now - HOUR), resolvedAt: null, closedAt: null,
  slaFirstResponseDueAt: new Date(now + 6 * HOUR), slaResolutionDueAt: new Date(now + 70 * HOUR), slaPausedAt: null, slaBreachedAt: null, ...change,
});
async function write(me, body, change) {
  store = { me, manages: me !== "client" && me !== "stranger", ticket: ticket(change), agents: ["agent", "colleague"], events: [], audit: [], notices: [], queue: [], after: [] };
  const response = await load("app/api/support/tickets/[id]/messages/route.ts").POST({ json: async () => body, headers: new Headers() }, { params: Promise.resolve({ id: "ticket" }) });
  return { ...response, ...store };
}

// 1. The customer answers: deadlines run again, shifted by the time spent waiting.
let result = await write("client", { content: "Voici le document." }, { status: "IN_PROGRESS", slaPausedAt: new Date(now - 10 * HOUR) });
assert.equal(result.status, 200);
assert.equal(result.saved.slaPausedAt, null);
assert.equal(result.saved.status, "IN_PROGRESS");
assert.ok(Math.abs(result.saved.slaResolutionDueAt - (now + 80 * HOUR)) < 5000, "ten hours of waiting are given back");
assert.deepEqual(result.notices, [["customerMessage", ["reader"]]]);

// 2. An answer opens a resolved ticket again, until it closes by itself.
result = await write("client", { content: "Le problème revient." }, { status: "RESOLVED", resolvedAt: new Date(now - 2 * DAY) });
assert.deepEqual([result.status, result.saved.status, result.saved.resolvedAt], [200, "OPEN", null]);
assert.equal(result.notices[0][0], "customerReopened");
for (const change of [{ status: "RESOLVED", resolvedAt: new Date(now - 8 * DAY) }, { status: "CLOSED", resolvedAt: new Date(now), closedAt: new Date(now) }]) {
  result = await write("client", { content: "Encore moi." }, change);
  assert.deepEqual([result.status, result.body.reasonCode, result.saved], [409, "TICKET_FINISHED", undefined]);
}
assert.equal((await write("agent", { content: "Suite" }, { status: "RESOLVED", resolvedAt: new Date(now) })).status, 409, "DTSC reopens first");

// 3. DTSC answers and decides in one sending. Nobody in charge: the person who answers is.
result = await write("agent", { content: "Pouvez-vous nous envoyer le relevé ?", after: "WAIT" }, { firstRespondedAt: null });
assert.ok(result.saved.slaPausedAt && result.saved.firstRespondedAt);
assert.deepEqual([result.saved.status, result.saved.assignedToDtscUserId], ["IN_PROGRESS", "agent"]);
assert.deepEqual(result.notices, [["reply", ["client"]]]);
result = await write("agent", { content: "C’est réparé.", after: "RESOLVE" }, { assignedToDtscUserId: "colleague" });
assert.deepEqual([result.saved.status, result.saved.resolution, result.saved.assignedToDtscUserId], ["RESOLVED", "C’est réparé.", undefined]);
assert.equal(result.notices[0][0], "resolved");
assert.equal((await write("agent", { content: "Nous regardons." }, {})).saved.slaPausedAt, null, "an older caller keeps the ticket to handle");
result = await write("agent", { content: "Désolés du retard.", after: "WAIT" }, { firstRespondedAt: null, slaFirstResponseDueAt: new Date(now - HOUR) });
assert.ok(result.saved.slaBreachedAt, "a late first answer stays on record");
// The customer cannot decide in the place of DTSC.
result = await write("client", { content: "Résolvez-le", after: "RESOLVE" }, {});
assert.deepEqual([result.saved.status, result.saved.resolution], ["OPEN", undefined]);

// 4. A note is no message, reaches the colleagues it names, and is refused to everyone else.
result = await write("agent", { content: "@Colleague peux-tu regarder ?", internal: true, mentions: ["colleague", "client", "agent"] }, { status: "CLOSED" });
assert.deepEqual([result.status, result.message, result.saved], [201, undefined, undefined]);
assert.equal(result.events[0].internalNote, "@Colleague peux-tu regarder ?");
assert.deepEqual(result.notices, [["mentioned", ["colleague"]]]);
assert.ok(!JSON.stringify(result.audit).includes("regarder"), "the text of a note stays out of the log");
result = await write("client", { content: "Note", internal: true }, {});
assert.deepEqual([result.status, result.events], [403, []]);
const dataset = read("lib/console/console-support.ts");
assert.match(dataset, /detail && scope\.canManage\s+\? prisma\.supportTicketEvent\.findMany/);
const history = dataset.slice(dataset.indexOf("events: {"), dataset.indexOf("take: 11", dataset.indexOf("events: {")));
assert.ok(history && !/internalNote: (true|scope)/.test(history), "the history carries no note");

// 5. Views of the list, and what each filter opens.
const { supportView, supportWhere, SUPPORT_VIEWS } = load("lib/console/console-support.ts");
assert.equal(supportView({}, true), "todo");
assert.equal(supportView({}, false), "all");
assert.equal(supportView({ priority: "URGENT" }, true), "todo");
for (const filters of [{ search: "x" }, { organizationId: "x" }, { open: true }, { status: "CLOSED" }]) assert.equal(supportView(filters, true), "all");
assert.equal(supportView({ overdueOnly: true }, true), "late");
assert.equal(supportView({ queue: "mine" }, false), "all", "a customer has no team view");
const { views } = supportWhere({}, { userId: "me", canManage: true, visibility: {}, staff: true }, new Date(now), new Date(now - 7 * DAY));
assert.deepEqual(Object.keys(views).sort(), [...SUPPORT_VIEWS].sort());
assert.equal(views.todo.slaPausedAt, null);
assert.deepEqual(views.waiting.slaPausedAt, { not: null });
const sla = load("lib/support-sla.ts");
assert.equal(sla.supportStatusNow({ status: "RESOLVED", resolvedAt: new Date(now - 8 * DAY) }, 7), "CLOSED");
assert.equal(sla.supportStatusNow({ status: "RESOLVED", resolvedAt: new Date(now - 8 * DAY) }, 30), "RESOLVED", "the setting decides");
assert.equal(sla.supportDueAt({ firstRespondedAt: null, slaFirstResponseDueAt: new Date(now + HOUR), slaResolutionDueAt: new Date(now) }).getTime(), now);

// 6. The newsletter reaches everyone who agreed, in groups the provider accepts, and says how to leave.
const { enqueueNewsletter } = load("lib/mail/admin-broadcast-queue.ts");
const { BROADCAST_GROUP_SIZE } = load("lib/mail/broadcast-constants.ts");
const { newsletterReaders } = load("lib/mail/newsletter-guard.ts");
const { NEWSLETTER_FOOTER } = load("lib/mail/newsletter-footer.ts");
assert.deepEqual(newsletterReaders, { consent: true, status: { notIn: ["UNSUBSCRIBED", "ARCHIVED"] } });
assert.ok(BROADCAST_GROUP_SIZE < 100);
const recipients = Array.from({ length: 5_203 }, (_, index) => ({ id: `s${index}`, email: `s${index}@example.test`, name: `Abonné ${index}` }));
const queue = async (content) => { store = { queue: [] }; const queued = await enqueueNewsletter({ recipients, subject: "Nouveautés", content, contentHtml: `<p>${content}</p>` }); return { queued, master: store.queue[0], deliveries: store.queue.slice(1) }; };
let sent = await queue("Bonjour à tous");
assert.equal(sent.queued.recipients, 5_203);
assert.equal(new Set(sent.deliveries.flatMap(({ payloadJson }) => payloadJson.recipientEmails)).size, 5_203);
assert.ok(sent.deliveries.every(({ payloadJson }) => payloadJson.recipientEmails.length <= BROADCAST_GROUP_SIZE));
assert.equal(sent.deliveries.reduce((sum, { entityId }) => sum + Number(entityId.split(":")[3]), 0), 5_203, "the number of people stays readable after the addresses are gone");
assert.ok(sent.master.payloadJson.message.includes(NEWSLETTER_FOOTER) && sent.master.payloadJson.htmlMessage.includes(NEWSLETTER_FOOTER));
assert.equal(sent.master.payloadJson.kind, "NEWSLETTER");
sent = await queue("Bonjour {user}");
assert.equal(sent.deliveries.length, 5_203);
assert.equal(new Set(sent.deliveries.map(({ idempotencyKey }) => idempotencyKey)).size, 5_203);
const newsletter = read("app/api/admin/newsletter-broadcast/route.ts");
assert.doesNotMatch(newsletter, /take: \d/, "no silent limit");
assert.ok(newsletter.indexOf("if (body.data.test)") < newsletter.indexOf("enqueueNewsletter({"), "a test never reaches the subscribers");
assert.match(read("lib/mail/admin-broadcast-worker.ts"), /split_part\("entityId", ':', 1\) = \$\{broadcastId\}/, "starting one mailing never wakes the older ones");
assert.match(read("app/api/admin/newsletter-subscribers/route.ts"), /status === "UNSUBSCRIBED" \? \{ consent: false \}/);

// 7. Publications: archiving can be undone, and a save never covers someone else's.
const patch = read("app/api/admin/publications/[id]/route.ts");
assert.ok(patch.indexOf('reasonCode: "PUBLICATION_ARCHIVED"') < patch.indexOf("publicPublication.update({"));
assert.match(patch, /where: \{ id, updatedAt: existing\.updatedAt \}/);
assert.match(patch, /async function returnToDraft[^]*requireConsoleWrite\(req, CONSOLE_CAPABILITIES\.CONTENT_MANAGE\)[^]*published: false/);
assert.doesNotMatch(read("app/api/admin/publications/[id]/restore/route.ts"), /published: chosen\.published/, "an old draft never takes a page off the site");
assert.doesNotMatch(read("components/admin/public-publications-manager.tsx"), /définitivement/);

// 8. The state of a banner is what users see.
const { bannerState, bannerAudience } = load("lib/promotional-banner-shared.ts");
const banner = (change) => bannerState({ status: "ACTIVE", startsAt: null, endsAt: null, archivedAt: null, ...change }, new Date(now));
assert.equal(banner({}), "VISIBLE");
assert.equal(banner({ startsAt: new Date(now + DAY) }), "PLANNED");
assert.equal(banner({ endsAt: new Date(now - DAY) }), "ENDED");
assert.equal(banner({ status: "PAUSED", endsAt: new Date(now - DAY) }), "PAUSED");
assert.equal(banner({ archivedAt: new Date(now) }), "ARCHIVED");
assert.deepEqual(bannerAudience([], ["CLIENT"]), ["ADMIN", "MANAGER", "SUPPORT"]);
assert.deepEqual(bannerAudience(["CLIENT", "SUPPORT"], ["SUPPORT"]), ["CLIENT"]);
const { promotionalBannerWriteSchema } = load("lib/validators.ts");
const link = (ctaUrl) => promotionalBannerWriteSchema.safeParse({ title: "Titre", description: "Texte", surfaces: ["CHATBOT"], ctaLabel: "Voir", ctaUrl }).success;
assert.deepEqual(["/billing", "https://dtsc.example", "", "javascript:alert(1)", "//evil.example"].map(link), [true, true, true, false, false]);

// 9. Both languages say the same things.
const [fr, en] = ["fr", "en"].map((locale) => JSON.parse(read(`locales/${locale}.json`)));
assert.deepEqual(Object.keys(en.supportNotices), Object.keys(fr.supportNotices));
const { supportText } = load("components/support/support-copy.ts");
assert.equal(supportText("fr")("priority", "haute"), "Priorité haute");
assert.equal(supportText("en")("priority", "high"), "high priority");

console.log("PASS console messages and contents #1508 — turns, reopening, notes, complete newsletter, reversible archive, real banner state.");
