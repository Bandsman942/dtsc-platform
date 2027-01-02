import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { workflowTestLoader } from "./lib/workflow-test-loader.mjs";

const read = (path) => readFileSync(path, "utf8");
const load = workflowTestLoader({ "@/lib/prisma": { prisma: {} } });
const API = "app/api/enterprise/[organizationId]/", F = "@/lib/enterprise/finance/", W = "@/lib/enterprise/workflows/";

// 1. A report: whole periods, said by their name, and what each person may do with it.
{
  const { reportActions, reportFailure, reportPeriod, periodShape } = load(`${F}report-rules`);
  const at = (choice, today) => Object.values(reportPeriod(choice, today)).join(" ");
  assert.deepEqual([at("LAST_MONTH", "2027-01-01"), at("LAST_MONTH", "2028-03-31"), at("THIS_QUARTER", "2027-05-31"), at("THIS_YEAR", "2027-05-31"), at("ALL", "2027-05-31")],
    ["2026-12-01 2026-12-31", "2028-02-01 2028-02-29", "2027-04-01 2027-06-30", "2027-01-01 2027-12-31", " "]);
  assert.deepEqual([["2026-12-01", "2026-12-31"], ["2027-04-01", "2027-06-30"], ["2027-01-01", "2027-12-31"], ["2027-01-02", "2027-01-31"], ["2027-02-01", "2027-04-30"], [null, null]].map(([from, to]) => periodShape(from, to).kind), ["MONTH", "QUARTER", "YEAR", "RANGE", "RANGE", "ALL"]);
  const may = (status, manage, archivedAt = null) => reportActions({ status, archivedAt }, manage).slice(3).join(" ");
  assert.deepEqual([may("GENERATED", true), may("GENERATED", false), may("PUBLISHED", true), may("ARCHIVED", true, new Date())], ["PUBLISH ARCHIVE", "", "ARCHIVE", ""]);
  assert.equal(reportActions({ status: "ARCHIVED", archivedAt: new Date() }, false).join(), "PDF,XLSX,CSV", "what was kept can still be taken out");
  assert.deepEqual(["REPORT_NO_DATA", "REPORT_FINANCE_SOURCE_FORBIDDEN", "INVALID_REPORT_BUDGET", "ECONNRESET", null].map(reportFailure), ["NO_DATA", "RIGHTS", "INPUT", "OTHER", "OTHER"]);
}

// 2. What a report says first. Two currencies are never added up, and nothing is invented.
{
  const { reportFigures } = load(`${F}report-figures`);
  const line = (id, department, currency, planned, actual) => ({ budgetLineId: id, name: id, departmentId: department, category: "C", currency, planned, actual, committed: "0", available: "0", budgetTitle: "B", deepLink: id === "a" ? "/enterprise-modules/FINANCE_BUDGETS?budget=b" : "https://elsewhere.test/" });
  const budget = { schema: "budget-vs-actual.v1", currencies: [{ currency: "USD", planned: "300", actual: "330.30", committed: "0", available: "-30.30", utilizationPercent: "110.1" }, { currency: "CDF", planned: "1000", actual: "10", committed: "0", available: "990", utilizationPercent: "1" }], lines: [line("a", "d1", "USD", "100", "130.1"), line("b", "d2", "USD", "200", "200.2"), line("c", "d1", "CDF", "1000", "10")] };
  const figures = reportFigures({ meta: {}, data: budget });
  assert.deepEqual(figures.currencies.map(({ currency, budget: read, over }) => [currency, read.actual, over.map((part) => part.id)]), [["USD", 330.3, ["d1", "d2"]], ["CDF", 10, []]], "the furthest first, currency by currency");
  assert.deepEqual(figures.currencies[0].groups.map(({ kind, parts }) => [kind, parts.map(({ id, amount, planned }) => [id, amount, planned])]), [["department", [["d2", 200.2, 200], ["d1", 130.1, 100]]]]);
  assert.deepEqual(figures.lines.map((entry) => entry.url), ["/enterprise-modules/FINANCE_BUDGETS?budget=b", null, null], "a link leaves the platform for nowhere");
  const loose = reportFigures({ data: { ...budget, lines: [...budget.lines, line("z", null, "USD", "1", "1")] } });
  assert.equal(loose.currencies[0].groups[0].kind, "category", "a line without a department: the bars would say less than the total");
  const bought = reportFigures({ data: { schema: "procurement-summary.v1", receiptCount: 2, byStatus: [{ currency: "USD", status: "APPROVED", amount: "10.10", count: 1 }, { currency: "USD", status: "CANCELLED", amount: "5.20", count: 1 }], bySupplier: [], unbudgeted: [] } });
  assert.deepEqual(bought.currencies[0].purchases, { amount: 15.3, count: 2, dropped: 5.2, unbudgeted: 0 }, "what was cancelled is told apart");
  assert.equal(reportFigures({ data: { schema: "retail-executive.v1" } }), null);
}

// 3. A period ends at the last minute of its last day, and a programmed report covers whole days.
{
  const service = read("lib/enterprise/finance/report-service.ts"), schedules = read("lib/enterprise/reporting/schedule-service.ts");
  assert.match(service, /lt: enterpriseBusinessDateStart\(followingCivilDate\(periodEnd\), timezone\)/);
  assert.match(service, /createdAt: moment/); assert.match(service, /receivedAt: moment/);
  const { ENTERPRISE_BULK_LIMITS } = load("@/lib/enterprise/bulk-jobs/constants");
  assert.ok(ENTERPRISE_BULK_LIMITS.financeReportCalculationVersion >= 2, "figures that change are figures of another version");
  assert.match(schedules, /"LAST_7_DAYS"\) return \{ periodStart: dateOnlyShift\(due\.year, due\.month, due\.day, -7\), periodEnd: eve \}/);
  assert.match(schedules, /nextRunAt: dueAt \}, data: \{ nextRunAt: followingRun\(schedule, dueAt\)/, "one time that fails does not stop the next ones");
}

// 4. What may be done with a run and with a workflow.
{
  const { definitionActions, readingOrder, runActions, wayFrom } = load(`${W}run-rules`);
  const ALL = { canRetry: true, canCancel: true, canStartManual: true, canPublish: true, canEditDraft: true, canCreateDraft: true, canRetire: true }, NONE = Object.fromEntries(Object.keys(ALL).map((key) => [key, false]));
  const run = (status, attemptsLeft = true, restartable = true, rights = ALL) => runActions({ status, attemptsLeft, restartable }, rights).join(" ");
  assert.deepEqual([run("BLOCKED"), run("FAILED"), run("FAILED", false), run("FAILED", false, false), run("RUNNING"), run("COMPLETED"), run("BLOCKED", true, true, NONE)], ["RETRY CANCEL", "RETRY", "RESTART", "", "CANCEL", "", ""]);
  const workflow = (status, draft, extra = {}, rights = ALL) => definitionActions({ status, allowManualStart: true, draft, everRan: true, ...extra }, rights).join(" ");
  assert.deepEqual([workflow("ACTIVE", false), workflow("ACTIVE", true), workflow("DRAFT", true), workflow("RETIRED", false), workflow("ACTIVE", false, { allowManualStart: false }), workflow("ACTIVE", true, {}, NONE)],
    ["START EDIT RETIRE", "START PUBLISH EDIT RETIRE", "PUBLISH EDIT ARCHIVE", "EDIT ARCHIVE", "EDIT RETIRE", ""]);
  const step = (code, stepType, position) => ({ code, stepType, position });
  const steps = [step("REFUSED", "END", 0), step("START", "START", 1), step("ASK", "CREATE_APPROVAL", 2), step("TELL", "NOTIFICATION", 3), step("DONE", "END", 4)];
  const routes = [{ from: "ASK", to: "REFUSED", outcome: "REJECTED" }, { from: "ASK", to: "TELL", outcome: "APPROVED" }, { from: "START", to: "ASK", outcome: null }, { from: "TELL", to: "DONE" }];
  assert.deepEqual([wayFrom(steps, routes).map((entry) => entry.code).join(" "), readingOrder(steps, routes).map((entry) => entry.code).join(" ")], ["START ASK TELL DONE", "START ASK TELL DONE REFUSED"]);
  assert.deepEqual(wayFrom(steps, [...routes, { from: "DONE", to: "ASK" }], "ASK").map((entry) => entry.code), ["ASK", "TELL", "DONE"], "a draft that loops does not hold the page");
}

// 5. A draft that is changed from the screen stays one that the server accepts, whatever is added, moved out or led elsewhere.
{
  const E = load(`${W}draft-editing`), { workflowVersionSchema } = load(`${W}validators`), { ENTERPRISE_WORKFLOW_TEMPLATES } = load(`${W}templates`);
  const valid = (draft, said) => { const read = workflowVersionSchema.safeParse(draft); assert.ok(read.success, `${said}: ${JSON.stringify(read.error?.issues?.[0])}`); return draft; };
  const ends = { refused: "Refusé" }, codes = (draft) => E.stepsInOrder(draft).map((entry) => entry.code).join(" ");
  const leads = (draft, code) => E.waysOf(draft, draft.steps.find((entry) => entry.code === code)).map((way) => way.to).join(" ");
  const notice = { stepType: "NOTIFICATION", name: "Prévenir", configuration: { recipient: { strategy: "ENTITY_CREATOR" }, titleTemplate: "T", bodyTemplate: "B" } };
  const approval = { stepType: "CREATE_APPROVAL", name: "Valider", configuration: { assignment: { strategy: "DEPARTMENT_MANAGER" } } };
  let draft = valid(E.emptyDraft({ start: "Début", end: "Fin" }), "empty");
  let { draft: asked, code } = E.insertStep(draft, { after: "START", answer: "DEFAULT" }, approval, ends);
  valid(asked, "an approval");
  assert.deepEqual([codes(asked), leads(asked, code)], ["START APPROVAL_1 END_1 END_2", "END_1 END_2 END_2"]);
  const told = E.insertStep(asked, { after: code, answer: "REJECTED" }, notice, ends);
  valid(told.draft, "a notice to whom is refused");
  assert.equal(leads(told.draft, code), `END_1 ${told.code} ${told.code}`, "refused and cancelled go together until they are told apart");
  const once = E.setWay(told.draft, code, "REJECTED", "END_1");
  assert.equal(leads(once, code), "END_1 END_1 END_1");
  const gone = valid(E.removeStep(asked, code), "the approval taken away");
  assert.deepEqual([codes(gone), leads(gone, "START")], ["START END_1", "END_1"], "the end of what was refused goes with it");
  assert.equal(E.removeStep(asked, "START"), asked);
  assert.ok(!E.destinations(asked, code).some((entry) => entry.code === "START" || entry.code === code), "a step never leads back to itself");
  for (const template of ENTERPRISE_WORKFLOW_TEMPLATES) {
    const own = template.version, before = JSON.stringify(own);
    valid(own, template.code);
    for (const entry of own.steps.filter((item) => !["START", "END"].includes(item.stepType))) {
      valid(E.removeStep(own, entry.code), `${template.code}: ${entry.code} taken away`);
      for (const way of E.waysOf(own, entry).filter((item) => !item.kept)) valid(E.insertStep(own, { after: entry.code, answer: way.answer }, notice, ends).draft, `${template.code}: after ${entry.code} ${way.answer}`);
      const copy = E.duplicateStep(own, entry.code, "Copie", ends);
      if (copy.code) valid(copy.draft, `${template.code}: ${entry.code} twice`);
    }
    assert.equal(JSON.stringify(own), before, "a template is never written over");
  }
  assert.equal(E.writeMarks(E.readMarks("Valider {{entity.title}} ({{entity.reference}})", "fr")), "Valider {{entity.title}} ({{entity.reference}})");
  assert.equal(E.readMarks("Valider {{entity.title}}", "fr"), "Valider [titre]");
  assert.equal(E.writeMarks("Voir [annexe]"), "Voir [annexe]");
}

// 6. The editor proposes what the engine can do with the record, and nothing else.
{
  const choices = read("lib/enterprise/workflows/editor-choices.ts");
  assert.ok(choices.includes("getWorkflowEntityAdapter(entityType)") && choices.includes("[...adapter.domainActions]") && choices.includes("adapter.conditionFields"));
  const assignees = read(API + "workflows/[id]/assignees/route.ts");
  assert.ok(assignees.includes("requireWorkflowDefinitionSourceAccess") && !/email: member\.user\.email/.test(assignees));
}

// 7. A stop is told once, to whoever can act, in their language, without the record nor the reason.
{
  const notices = [];
  const tx = { organizationMember: { findMany: async () => [{ userId: "a", user: { locale: "fr" } }, { userId: "b", user: { locale: "en-GB" } }] }, notification: { createMany: async ({ data }) => notices.push(...data) }, enterpriseDomainEvent: { createMany: async () => {} } };
  const { tellWork } = workflowTestLoader({ "@/lib/prisma": { prisma: tx }, "@/lib/push/queue": { buildWebPushDomainEventData: (event) => event }, "@/lib/notifications": { deterministicNotificationId: (key) => key }, "@/lib/enterprise/module-access": {} })("@/lib/enterprise/core-v2/work-notices");
  const tell = (notice, extra = {}) => tellWork(tx, { organizationId: "org", actorUserId: "", notice, people: ["a", "b"], id: "x", revision: 3, ...extra });
  await tell("workflow.stopped", { name: "Validation de dépense" }); await tell("workflow.stopped", { name: "Validation de dépense" }); await tell("report.published");
  assert.deepEqual(notices.slice(0, 2).map(({ title, body, type, targetUrl }) => [title, body, type, targetUrl]), [["Un workflow s’est arrêté", "Validation de dépense", "WORKFLOW", "/enterprise-modules/WORKFLOWS?run=x"], ["A workflow has stopped", "Validation de dépense", "WORKFLOW", "/enterprise-modules/WORKFLOWS?run=x"]]);
  assert.equal(notices[0].id, notices[2].id, "the same stop, told twice, is one notice");
  assert.deepEqual([notices[4].body, notices[4].targetUrl], ["Ouvrez la fiche pour la consulter.", "/enterprise-modules/REPORTS?report=x"], "the title of a report is not written on a locked phone");
  const stop = read("lib/enterprise/workflows/stop-notice.ts");
  assert.ok(stop.includes("rights?.canRetry || !rights.canViewAllRuns") || /!rights\?\.canRetry \|\| !rights\.canViewAllRuns/.test(stop));
  assert.doesNotMatch(stop, /failure(Code|Message)|entity\.title/);
  // #1557: a published report is read by everyone who has access to reports. Whoever is told is exactly whoever can open it, by the one rule of every reading.
  const record = read("lib/enterprise/finance/report-record.ts"), notice = record.slice(record.indexOf("export async function tellReportPublished"));
  assert.match(notice, /if \(!rights\.canRead\) return false;/, "only whoever can open a report is told about it");
  assert.match(notice, /enterpriseReportVisibilityWhere\(\{ organizationId, userId, canSeeAll, limits: await reportLimits\(/);
  assert.match(read("lib/enterprise/finance/access.ts"), /canSeeAll \? \{\} : \{ OR: \[\{ generatedByUserId: userId \}, published\] \}/, "before it is published, a report stays with its author and whoever manages reports");
  const organization = "app/api/enterprise/[organizationId]";
  for (const path of [`${organization}/reports/route.ts`, `${organization}/reports/[id]/route.ts`, `${organization}/reports/[id]/export/route.ts`, `${organization}/reports/generations/[jobId]/route.ts`, `${organization}/gaming/reports/handler.ts`, `${organization}/operational-comments/route.ts`, "lib/ai/tools/executors/erp.ts", "lib/ai/tools/executors/report-analysis.ts", "lib/dashboard/metrics.ts"]) assert.match(read(path), /enterpriseReportVisibilityWhere\([\s\S]*?limits/, `${path} reads reports by the one rule`);
}

// 8. What was refused for a reason keeps it: it can be corrected, then tried again.
{
  const { workflowRefusal } = load(`${W}action-attempts`), { EnterpriseCoreV2Error } = load("@/lib/enterprise/core-v2/errors");
  const refusal = workflowRefusal(new EnterpriseCoreV2Error("Cette personne ne peut pas valider.", 409, "APPROVER_NOT_ELIGIBLE"));
  assert.deepEqual([refusal.code, refusal.status], ["APPROVER_NOT_ELIGIBLE", 409]);
  assert.deepEqual([workflowRefusal(new EnterpriseCoreV2Error("x", 500, "X")), workflowRefusal(new Error("socket hang up"))], [null, null], "what may have happened is not tried twice");
}

// 9. The screens: the list first, every word in both languages, nothing written by hand for the machine.
{
  const C = "components/enterprise/core-v2/enterprise-", P = "components/enterprise/professional/";
  const files = [`${C}reports-workspace.tsx`, `${C}workflows-workspace.tsx`, ...["report-parts", "report-body", "report-forms", "report-schedules", "workflow-words", "workflow-record", "workflow-step-form", "workflow-forms", "workflow-editor"].map((name) => `${P}${name}.tsx`)];
  const sources = files.map(read);
  for (const [index, source] of sources.entries()) {
    assert.doesNotMatch(source, /window\.(confirm|prompt|alert)|JSON\.parse|ModuleMetrics|rounded-card/, files[index]);
    assert.doesNotMatch(source, /locale === "en" \? "/, `${files[index]}: a word outside the dictionary`);
  }
  for (const source of sources.slice(0, 2)) assert.ok(source.includes("<HrRegister<") && source.includes("useAddress()") && source.includes("<FinanceRecordDialog"));
  const fr = JSON.parse(read("locales/professional-erp-work.fr.json")), en = JSON.parse(read("locales/professional-erp-work.en.json"));
  const all = sources.join("\n") + read(`${P}work-parts.tsx`);
  // Words that are looked up by the name of what they say: `known(locale, "field.…")`.
  const looked = [...all.matchAll(/known\(locale, `(\w+)\./g)].map((found) => `wk.wf.${found[1]}.`);
  const unused = Object.keys(fr).filter((key) => /^wk\.(rp|wf)\./.test(key) && !looked.some((start) => key.startsWith(start))).filter((key) => { const short = key.slice(3), parts = short.split("."); return !all.includes(`"${short}"`) && !parts.some((_, index) => index > 1 && all.includes(`${parts.slice(0, index).join(".")}.\${`)); });
  assert.deepEqual(unused, [], "words that no screen says");
  for (const key of Object.keys(fr)) assert.ok(en[key], key);
  // Nothing that the editor proposes is shown under the name that the machine gives it.
  const nothing = new Proxy({}, { get: () => () => undefined });
  const services = ["accounting/receivables-service", "accounting/payables-service", "accounting/payments-service", "accounting/journal-service", "accounting/asset-accounting-service", "accounting/accounting-document-approval-orchestration", "procurement/common-domain-adapter", "finance/report-service", "finance/budget-service", "finance/expense-service", "procurement/purchase-service", "core-v2/service", "module-access"];
  const engine = workflowTestLoader({ "@/lib/prisma": { prisma: {} }, ...Object.fromEntries(services.map((name) => [`@/lib/enterprise/${name}`, nothing])) });
  const { getWorkflowEntityAdapter } = engine(`${W}adapters`), { workflowChoices } = engine(`${W}editor-choices`), { WORKFLOW_ENTITY_TYPES, WORKFLOW_DOMAIN_EVENTS } = engine(`${W}constants`);
  let kinds = 0;
  for (const type of WORKFLOW_ENTITY_TYPES) {
    let adapter; try { adapter = getWorkflowEntityAdapter(type); } catch { continue; }
    kinds += 1;
    const { fields, actions } = workflowChoices(type);
    for (const word of [`of.${type}`, ...fields.map((field) => `field.${field.id}`), ...actions.map((action) => `do.${action}`), ...[...adapter.triggerEvents].filter((event) => WORKFLOW_DOMAIN_EVENTS.includes(event)).map((event) => `when.${event}`)]) assert.ok(fr[`wk.wf.${word}`], `${type}: ${word} has no name`);
  }
  assert.ok(kinds >= 8, "the kinds of records that a workflow follows are read");
}
console.log("Reports and workflows #1532: periods, figures, steps, drafts, notices and screens are consistent.");
