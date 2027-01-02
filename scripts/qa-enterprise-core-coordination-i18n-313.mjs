import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const failures = [];
const check = (condition, message) => { if (!condition) failures.push(message); };

const targets = [
  "components/enterprise/core-v2/enterprise-meetings-workspace.tsx",
  "components/enterprise/core-v2/meeting-form.tsx",
  "components/enterprise/core-v2/meeting-coordination-panel.tsx",
  "components/enterprise/core-v2/enterprise-requests-workspace.tsx",
  "components/enterprise/professional/work-forms.tsx",
  "components/enterprise/professional/meeting-parts.tsx",
  "components/enterprise/core-v2/request-coordination-panel.tsx",
  "components/enterprise/core-v2/enterprise-approvals-workspace.tsx",
  "components/enterprise/core-v2/approval-coordination-panel.tsx",
];

const fr = JSON.parse(read("locales/enterprise-core.fr.json"));
const en = JSON.parse(read("locales/enterprise-core.en.json"));
const frKeys = Object.keys(fr).sort();
const enKeys = Object.keys(en).sort();
check(JSON.stringify(frKeys) === JSON.stringify(enKeys), "Enterprise Core FR/EN catalogs must keep exact key parity");
for (const key of frKeys) {
  check(typeof fr[key] === "string" && fr[key].trim().length > 0, `Missing French copy for ${key}`);
  check(typeof en[key] === "string" && en[key].trim().length > 0, `Missing English copy for ${key}`);
}

for (const file of targets) {
  const source = read(file);
  // #1513: the requests and the approvals read the catalogue of the daily work, through the same engine.
  check(source.includes("enterpriseCoreT") || source.includes("workText(locale)"), `${file} must use a canonical translator`);
  check(!/locale\s*===\s*["']en["']\s*\?\s*["'`]/.test(source), `${file} still contains a local locale===en customer-copy ternary`);
  check(!/\ben\s*\?\s*["'`]/.test(source), `${file} still contains a local en customer-copy ternary`);
  check(!source.includes('"en-GB"') && !source.includes('"fr-FR"') && !source.includes('"en-US"'), `${file} must not hardcode visible date locales`);
  check(!source.includes("toLocaleString(enterpriseCoreT("), `${file} must not translate a locale identifier as customer copy`);
}

// #1530: the list, the record and the words of a meeting are in two files: the same guarantees are read where they live.
const meetings = read("components/enterprise/core-v2/enterprise-meetings-workspace.tsx");
const meetingParts = read("components/enterprise/professional/meeting-parts.tsx");
check(meetings.includes('address.get("meeting")'), "Meetings deep-link contract must remain intact");
check(meetings.includes("meetingPlace(locale, item)") && meetingParts.includes("meetingLocationModeLabel(locale, meeting.locationMode)"), "Meeting location mode must be projected through a localized label");
check(meetings.includes("t(`mt.act.${action}`)") && meetings.includes('t("mt.act.START")'), "Meeting action helper must receive locale explicitly");
check(meetings.includes('openLabel={t("open", { name: item.title })}'), "Meeting dynamic open label must be canonical i18n");
check(!meetings.includes("{meeting.locationMode}</StatusBadge>"), "Raw meeting location mode must not render in the detail badge");
check(!meetings.includes("pendingAction?.action} ·"), "Raw meeting action code must not render in the confirmation dialog");

const meetingForm = read("components/enterprise/core-v2/meeting-form.tsx");
check(meetingForm.includes("MEETING_LOCATION_MODES.map((id) => ({ id, label: meetingLocationModeLabel(locale, id) }))"), "Meeting form must localize every mode");
for (const mode of ["ONLINE", "PHYSICAL", "HYBRID"]) check(meetingParts.includes(`enterpriseCoreT(locale, "meeting.locationMode.${mode}")`), `Meeting words must localize ${mode} mode`);

const meetingCoordination = read("components/enterprise/core-v2/meeting-coordination-panel.tsx");
check(meetingCoordination.includes("coreFormatEnterpriseDate(conflict.startAt, locale)"), "Meeting conflict date must use the locale-aware Enterprise helper");
check(meetingCoordination.includes("coreFormatEnterpriseDate(version.createdAt, locale)"), "Meeting minutes version date must use the locale-aware Enterprise helper");
check(meetingCoordination.includes("coreStatusLabel(locale, status)"), "Agenda status choices must render canonical localized status labels");
check(meetingCoordination.includes("coreStatusLabel(locale, task.status)"), "Linked task status must render a localized label");
check(!meetingCoordination.includes(">{status}</button>"), "Raw agenda status must not be rendered as a button label");
check(!meetingCoordination.includes("{task.title} · {task.status}"), "Raw linked task status must not be rendered");

const requests = read("components/enterprise/core-v2/enterprise-requests-workspace.tsx");
check(requests.includes('address.get("request")'), "Requests deep-link contract must remain intact");
check(requests.includes("...priorityItems(locale)]"), "Request priority filter must use canonical locale-aware choices");
check(requests.includes("label: t(`r.act.${action}`)"), "Request action helper must receive locale explicitly");
check(requests.includes('openLabel={t("open", { name: entry.title })}'), "Request dynamic open label must be canonical i18n");
check(!requests.includes("priorityChoicesEn") && !requests.includes("priorityChoicesFr"), "Request workspace must not use parallel FR/EN priority arrays");
check(!requests.includes("pendingAction?.action} ·"), "Raw request action code must not render in the confirmation dialog");

const requestForm = read("components/enterprise/professional/work-forms.tsx");
check(requestForm.includes("items={priorityItems(locale)}"), "Request form must use canonical locale-aware priority choices");
check(!requestForm.includes("priorityChoicesEn") && !requestForm.includes("priorityChoicesFr"), "Request form must not use parallel FR/EN priority arrays");

const workParts = read("components/enterprise/professional/work-parts.tsx");
const requestCoordination = read("components/enterprise/core-v2/request-coordination-panel.tsx");
check(requestCoordination.includes("dayAndHour(locale, comment.at)"), "Request coordination dates must use the locale-aware helper");
check(workParts.includes("known(locale, `ev.${entry.type.replace(/^ENTERPRISE_/, \"\")}`) || t(\"ev.other\")") && requests.includes("{...workHistory(locale)}"), "Request lifecycle event type must be projected through a localized label");
check(requestCoordination.includes("workStatus(locale, task.status)") && requestCoordination.includes("approvalStatus(locale, approval.status)"), "The statuses of the tasks and of the decisions of a request must be localized");
check(requests.includes("workStatus(locale, id, true)") && workParts.includes("known(locale, `${many ? \"sts\" : \"st\"}.${status}`) || statusLabel(locale, status)"), "Request statuses must be localized");
check(!requestCoordination.includes("<StatusBadge>{event.eventType}</StatusBadge>"), "Raw request lifecycle event type must not render");

const approvals = read("components/enterprise/core-v2/enterprise-approvals-workspace.tsx");
check(approvals.includes('address.get("approval")'), "Approvals deep-link contract must remain intact");
check(approvals.includes("approvalActions(record, locale"), "Approval action helper must receive locale explicitly");
check(approvals.includes("canonicalApprovalTargetLabel(approval.targetEntityType, locale)"), "Approval target type must be localized in list projections");
check(!approvals.includes("pending?.approval.targetEntityType}>{"), "Approval confirmation must not rely on a raw target type label");

const approvalCoordination = read("components/enterprise/core-v2/approval-coordination-panel.tsx");
check(approvalCoordination.includes("day(locale, version.submittedAt)"), "Approval version date must use the locale-aware helper");
check(approvalCoordination.includes("day(locale, decision.createdAt)"), "Approval decision date must use the locale-aware helper");
check(approvalCoordination.includes("approvalDecisionLabel(locale, decision.decision)"), "Approval decision codes must be projected through localized labels");
check(!approvalCoordination.includes("<StatusBadge>{decision.decision}</StatusBadge>"), "Raw approval decision code must not render");

for (const key of [
  "status.TRIAGED",
  "status.ASSIGNED",
  "status.WAITING_REQUESTER",
  "status.WAITING_APPROVAL",
  "status.CORRECTION_REQUESTED",
  "status.REOPENED",
  "status.DISCUSSED",
  "status.DEFERRED",
  "meeting.locationMode.ONLINE",
  "meeting.locationMode.PHYSICAL",
  "meeting.locationMode.HYBRID",
  "approval.decision.APPROVE",
  "approval.decision.REJECT",
  "requests.coordination.event.ENTERPRISE_REQUEST_REQUEST_INFORMATION",
  "requests.coordination.event.ENTERPRISE_REQUEST_RESPOND",
  "requests.coordination.event.ENTERPRISE_REQUEST_RESOLVE",
  "requests.coordination.event.ENTERPRISE_REQUEST_CLOSE",
  "requests.coordination.event.ENTERPRISE_REQUEST_REOPEN",
]) {
  check(typeof fr[key] === "string" && typeof en[key] === "string", `Canonical coordination key missing in FR/EN: ${key}`);
}

const runner = read("scripts/run-regression-qa-ci.mjs");
check(runner.includes("qa-enterprise-core-coordination-i18n-313.mjs"), "#313 QA must be integrated into Regression QA");

for (const tempFile of [
  ".github/workflows/tmp-313-enterprise-coordination-i18n.yml",
  "scripts/tmp-313-enterprise-coordination-i18n-codemod.mjs",
  "scripts/tmp-313-enterprise-coordination-i18n-fixup.mjs",
]) {
  check(!fs.existsSync(path.join(root, tempFile)), `Temporary #313 artifact must not remain in final branch: ${tempFile}`);
}

if (failures.length) {
  console.error("Issue #313 Enterprise coordination i18n QA failed:\n" + failures.map((failure) => `- ${failure}`).join("\n"));
  process.exit(1);
}
console.log("Issue #313 Enterprise coordination i18n QA passed: Meetings, Requests and Approvals use canonical FR/EN copy, locale-aware dates/statuses and no raw coordination codes in guarded customer surfaces.");
