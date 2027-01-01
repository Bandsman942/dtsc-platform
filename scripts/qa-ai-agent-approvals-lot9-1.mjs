#!/usr/bin/env node
// Design 3.0, lot 9 1/5 (lot #1509): approvals that go through in the three agent modes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";
import {
  PREVIEWED_CONFIRMATION_TOOLS,
  applyConfirmationEdits,
  buildConfirmationPreview,
  editableConfirmationFields,
  formImportTable,
} from "../lib/ai/tools/confirmation-preview-contract.ts";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.approvals;

// 1. Every tool that asks for a confirmation has a preview: the registry and the contract agree.
const confirmable = new Set();
for (const file of ["lib/ai/tool-registry.ts", "lib/ai/tools/manufacturing-action-contract.ts", "lib/ai/tools/tailoring-action-contract.ts"]) {
  const source = read(file);
  for (const code of PREVIEWED_CONFIRMATION_TOOLS) if (source.includes(`"${code}"`)) confirmable.add(code);
}
assert.deepEqual([...confirmable].sort(), [...PREVIEWED_CONFIRMATION_TOOLS].sort(), "the seven agent tools that need an approval");
assert.deepEqual([...PREVIEWED_CONFIRMATION_TOOLS], [...contract.tools]);

// 2. Previews: identifiers never shown, an unresolved one leaves the preview incomplete.
const order = { reference: "OF-2027-001", title: "Chemises uniformes", status: "DRAFT", plannedQuantity: "40" };
const submit = buildConfirmationPreview({ toolCode: "ERP_MANUFACTURING_ORDER_SUBMIT", args: { orderId: "ord_123", revision: 2, approverUserId: "usr_9" }, resolved: { order, approverName: "Awa Diallo" } });
assert.ok(submit, "manufacturing preview");
assert.deepEqual(submit.fields.map((field) => field.code), ["order", "orderTitle", "orderStatus", "plannedQuantity", "approver"]);
assert.equal(submit.fields.find((field) => field.code === "orderStatus").value, "Brouillon");
assert.ok(!JSON.stringify(submit).includes("ord_123") && !JSON.stringify(submit).includes("usr_9"), "no identifier in a preview");
assert.equal(buildConfirmationPreview({ toolCode: "ERP_MANUFACTURING_ORDER_SUBMIT", args: { orderId: "x", revision: 1, approverUserId: "y" }, resolved: { order, approverName: null } }), null, "an approver outside the organization cannot be shown");
assert.equal(buildConfirmationPreview({ toolCode: "ERP_TAILORING_FITTING_COMPLETE", args: { fittingId: "f", revision: 1, result: "PASS" }, resolved: { fitting: null } }), null);

const fitting = buildConfirmationPreview({ toolCode: "ERP_TAILORING_FITTING_COMPLETE", args: { fittingId: "f", revision: 1, result: "ADJUSTMENTS_REQUIRED", notes: "Reprendre la taille" }, locale: "en", resolved: { fitting: { reference: "ESS-14" }, order } });
assert.equal(fitting.fields.find((field) => field.code === "result").value, "Adjustments required");
assert.equal(fitting.fields.find((field) => field.code === "notes").long, true);

const alteration = buildConfirmationPreview({ toolCode: "ERP_TAILORING_ALTERATION_UPDATE", args: { alterationId: "a", revision: 3, status: "IN_PROGRESS" }, resolved: { alteration: { typeLabel: "Raccourcir", areaLabel: "Manche", status: "OPEN", fittingReference: "ESS-14" }, order } });
assert.deepEqual(alteration.fields.map((field) => [field.code, field.value]).slice(0, 5), [["alteration", "Raccourcir · Manche"], ["fitting", "ESS-14"], ["order", "OF-2027-001"], ["currentStatus", "Ouverte"], ["newStatus", "En cours"]]);

const finishingArgs = { productionOrderId: "o", garmentBundleId: "b", qualityCheckId: "q", status: "READY", pressed: true, threadTrimmed: true, fasteningsChecked: false, packaged: true };
assert.equal(buildConfirmationPreview({ toolCode: "ERP_TAILORING_FINISHING_UPDATE", args: finishingArgs, resolved: { order, bundleCode: "LOT-7", qualityCheck: null } }), null, "a named quality check must resolve");
const finishing = buildConfirmationPreview({ toolCode: "ERP_TAILORING_FINISHING_UPDATE", args: finishingArgs, resolved: { order, bundleCode: "LOT-7", qualityCheck: { checkType: "FINAL", result: "PASS" } } });
assert.equal(finishing.fields.find((field) => field.code === "qualityCheck").value, "Contrôle final · conforme");
assert.deepEqual(finishing.fields.filter((field) => typeof field.flag === "boolean").map((field) => field.flag), [true, true, false, true], "the whole checklist is shown");

const rows = [{ name: "Entrepôt Nord", code: "EN" }, { name: "Entrepôt Sud", siteCode: "S1" }];
const table = formImportTable(rows);
assert.deepEqual(table.columns, ["Name", "Code", "Site code"]);
assert.deepEqual(table.rows, [["Entrepôt Nord", "EN", ""], ["Entrepôt Sud", "", "S1"]], "every row and every column");
const imported = buildConfirmationPreview({ toolCode: "ENTERPRISE_FORM_BATCH_IMPORT", args: { formCode: "WAREHOUSES", rows }, resolved: { importTargetLabel: "Entrepôts" } });
assert.equal(imported.fields.find((field) => field.code === "rowCount").value, "2 lignes");
assert.equal(formImportTable([Object.fromEntries(Array.from({ length: 13 }, (_, index) => [`c${index}`, index]))]), null, "too wide to be shown in full: approval stays disabled");

const ticket = buildConfirmationPreview({ toolCode: "SUPPORT_TICKET_CREATE", args: { subject: "Accès", message: "Impossible d’ouvrir la paie depuis hier.", priority: "HIGH" } });
assert.equal(ticket.priority, "HIGH", "lots 7 and 8 fields are kept");
assert.equal(buildConfirmationPreview({ toolCode: "SUPPORT_TICKET_CREATE", args: { subject: "Accès", message: "Impossible d’ouvrir la paie.", priority: "SOON" } }), null);
assert.equal(buildConfirmationPreview({ toolCode: "ERP_PROCUREMENT_REPORT_GENERATE", args: {} }), null, "a tool without a preview cannot be approved here");

// 3. « Modifier »: only the listed fields, never identifiers, revisions or rows.
assert.deepEqual(editableConfirmationFields("ERP_MANUFACTURING_ORDER_SUBMIT"), []);
assert.deepEqual(editableConfirmationFields("ENTERPRISE_FORM_BATCH_IMPORT"), []);
assert.deepEqual(applyConfirmationEdits("ERP_TAILORING_ALTERATION_UPDATE", { alterationId: "a", revision: 3, status: "OPEN", notes: null }, { newStatus: "COMPLETED", notes: "  " }), { alterationId: "a", revision: 3, status: "COMPLETED", notes: null });
assert.throws(() => applyConfirmationEdits("ERP_TAILORING_ALTERATION_UPDATE", { alterationId: "a", revision: 3, status: "OPEN" }, { alterationId: "other" }), /EDIT_FIELD_NOT_ALLOWED/);
assert.throws(() => applyConfirmationEdits("ERP_TAILORING_ALTERATION_UPDATE", { alterationId: "a", revision: 3, status: "OPEN" }, { revision: 9 }), /EDIT_FIELD_NOT_ALLOWED/);
assert.throws(() => applyConfirmationEdits("SUPPORT_TICKET_CREATE", { subject: "A", message: "B", priority: "LOW" }, { priority: "LOW" }), /EDIT_UNCHANGED/);
assert.throws(() => applyConfirmationEdits("ERP_MANUFACTURING_ORDER_SUBMIT", { orderId: "o", revision: 1, approverUserId: "u" }, { approver: "x" }), /EDIT_NOT_ALLOWED/);

// 4. Server: previews are resolved in the organization; approval refuses an incomplete one;
//    editing stores a new confirmation in one transaction and never executes anything.
const pending = read(contract.pendingRoute);
assert.match(pending, /resolveConfirmationPreview\(\{ toolCode, args, organizationId/);
assert.match(pending, /preview\(row\.toolCode, row\.argumentsJson\)/);
const resolver = read(contract.resolver);
for (const model of ["enterpriseProductionOrder", "organizationMember", "enterpriseTailoringFitting", "enterpriseTailoringAlteration", "enterpriseTailoringGarmentBundle", "enterpriseProductionQualityCheck"]) {
  assert.match(resolver, new RegExp(`prisma\\.${model}\\.findFirst\\(\\{\\s*where: \\{[^}]*organizationId`), `${model} is read inside the organization`);
}
const confirm = read("app/api/ai/tools/confirm/route.ts");
assert.match(confirm, /CONFIRMATION_PREVIEW_INCOMPLETE/, "the server refuses what the card shows as incomplete");
assert.ok(confirm.indexOf("CONFIRMATION_PREVIEW_INCOMPLETE") < confirm.indexOf("confirmAiToolConfirmation({"), "before anything is confirmed");
const revise = read(contract.reviseRoute);
for (const control of ["isSameOriginRequest", "await rateLimit", "requireActiveOrganizationMembership", "applyConfirmationEdits", "getAiToolInputSchema", "authorizeAiTool", "reviseAiToolConfirmation", "writeAuditLog", "STUDIO_APPROVAL_REQUIRED"]) {
  assert.ok(revise.includes(control), `revise: ${control}`);
}
assert.doesNotMatch(revise, /executeAiTool|confirmAiToolConfirmation/, "editing never executes or approves");
const confirmation = read("lib/ai/tools/confirmation.ts");
const reviseFn = confirmation.slice(confirmation.indexOf("export async function reviseAiToolConfirmation"));
assert.match(reviseFn, /prisma\.\$transaction/);
assert.match(reviseFn, /status: "CANCELLED"/, "the previous confirmation is cancelled");
assert.match(reviseFn, /data: \{ pendingConfirmationId: id \}/, "the waiting run follows the new confirmation");

// 5. One card for the three modes and the thread; Valider resumes the agent with the same press.
const approvals = read(AI_HARNESS.thread.approvals);
assert.match(approvals, /export function ApprovalDecision/);
for (const file of contract.modes) assert.match(read(file), /<ApprovalDecision /, `${file}: the shared card`);
const dock = read("components/chat/ai-agent-run-dock.tsx");
const confirmAction = dock.slice(dock.indexOf("async function confirmAction"), dock.indexOf("async function rejectAction"));
assert.match(confirmAction, /await resumeRun\(\)/, "approving resumes the agent");
assert.doesNotMatch(dock, /canApprovePreview|Reprendre l’agent|"Resume agent"/, "no second press, no tool whitelist on the client");
assert.match(dock, /data-agent-resume-fallback/, "a resume button remains only after a reload or a failed resume");
const copilot = read("components/chat/VoiceConversationComposer.tsx");
const approve = copilot.slice(copilot.indexOf("async function approveAgentAction"), copilot.indexOf("async function rejectAgentAction"));
assert.ok(approve.indexOf("/api/ai/tools/confirm") < approve.indexOf("/resume"), "the copilot approves, then resumes");
assert.match(approve, /updateDraft\(content\)/, "the copilot's answer fills the draft");
assert.match(copilot, /=== "WAITING_CONFIRMATION"( \|\| \w+ === "WAITING_INPUT")?\) return;/, "a waiting notice never fills the draft");
const resume = read("lib/ai/agent/resume.ts");
assert.match(resume, /checkCopilotGroupAccess\(copilot\.groupId, input\.session\)/, "the copilot resume checks the group again");
const copilotRoute = read("app/api/collaborators/ai/agent/route.ts");
assert.match(copilotRoute, /copilot: \{ groupId, instruction \}/);
const copilotTurn = read("lib/ai/agent/copilot-turn.ts");
const ruleLines = (source) => [...source.matchAll(/^\s+"(Tu es le mode Agent|Le fil de conversation|Aide à analyser|Ne lis aucune|N’envoie jamais|N’essaie jamais)[^"]*",$/gm)].map((match) => match[0].trim());
assert.equal(ruleLines(copilotTurn).length, 6);
assert.deepEqual(ruleLines(copilotTurn), ruleLines(copilotRoute), "the resumed copilot keeps the rules it started with");
for (const bound of ["take: 24", "slice(0, 1600)", "slice(-16_000)", "deletedAt: null"]) assert.ok(copilotRoute.includes(bound) && copilotTurn.includes(bound), `same thread bounds: ${bound}`);
assert.match(read("lib/ai/agent/persistence.ts"), /export async function forgetAiAgentRunCopilotInstruction/, "the kept instruction is removed once the run ends");
assert.match(read("app/api/ai/agent/runs/active/route.ts"), /conversationId: \{ not: null \}/, "the assistant never recovers a copilot run");

// 6. Card look and texts; never « always allow ».
const ui = read(AI_HARNESS.thread.ui);
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(hasClasses(name === "editInput" ? approvals : ui, cls), `approvals: ${name} (${cls})`);
for (const marker of contract.markers) assert.ok((ui + approvals).includes(marker), marker);
for (const file of [...contract.modes, AI_HARNESS.thread.ui, AI_HARNESS.thread.approvals]) assert.doesNotMatch(read(file), contract.retired, `${file}: no permanent authorization`);
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;
for (const key of contract.keys) {
  assert.ok(fr[key] && en[key], `aiHarness.${key}`);
}
for (const code of ["order", "orderTitle", "orderStatus", "plannedQuantity", "approver", "fitting", "result", "notes", "alteration", "currentStatus", "newStatus", "bundle", "qualityCheck", "pressed", "threadTrimmed", "fasteningsChecked", "packaged", "importTarget", "rowCount", "sourceLabel"]) {
  const key = "field" + code.charAt(0).toUpperCase() + code.slice(1);
  assert.ok(fr[key] && en[key], `aiHarness.${key}`);
}

console.log("qa-ai-agent-approvals-lot9-1: OK");
