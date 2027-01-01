#!/usr/bin/env node
// Design 3.0, lot 9 4/5 (lot #1509): what the agent produces, attachments in Agent mode, drop and paste everywhere.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AI_HARNESS, hasClasses } from "./lib/design-contract.mjs";

const read = (file) => readFileSync(file, "utf8");
const contract = AI_HARNESS.agentResults;

// 1. Two control tools of the loop: a Studio document, and an enterprise action draft that writes nothing.
const outputs = read(contract.contract);
assert.match(outputs, /AGENT_DOCUMENT_TOOL = "AGENT_DOCUMENT_CREATE"/);
assert.match(outputs, /AGENT_ACTION_DRAFT_TOOL = "AGENT_ACTION_DRAFT_PREPARE"/);
assert.match(outputs, /AGENT_DOCUMENT_FORMATS = \["TEXT", "TABLE", "PRESENTATION"\]/);
assert.match(outputs, /AGENT_OUTPUT_LIMITS = Object\.freeze\(\{ title: 120, content: 20_000, documentsPerRun: 3, draftsPerRun: 3 \}\)/);
assert.match(outputs, /enterpriseActionInputs\[toolCode\]\.safeParse\(value\.arguments\)/, "a draft follows the Studio's own schema");
assert.match(outputs, /if \(!input\.actionDrafts\) return \[document\];/, "drafts only where the person may prepare actions");
assert.doesNotMatch(outputs, /executeAiTool|executePreparedEnterpriseAction|prisma\./, "the agent never runs a business action");

const runtime = read("lib/ai/agent/runtime.ts");
assert.match(runtime, /const outputsAvailable = Boolean\(offeredTools\.length && input\.sourceConversationId\)/, "outputs open with a conversation's answer");
assert.match(runtime, /\.\.\.\(outputsAvailable \? agentOutputProviderTools\(\{ actionDrafts: Boolean\(input\.actionDrafts\) \}\) : \[\]\)/);
const handled = runtime.slice(runtime.indexOf("if (outputsAvailable && (toolCall.name === AGENT_DOCUMENT_TOOL"));
assert.ok(handled.length > 0 && handled.indexOf("saveAiAgentRunOutput") > 0, "the loop keeps what the agent produced");
assert.ok(handled.indexOf("continue;") < handled.indexOf("executeAiTool"), "a document or draft never reaches the Tool Gateway");
assert.match(handled, /input\.actionDrafts \? parseAgentActionDraft/);
assert.match(runtime, /status: saved \? \(isDocument \? "DOCUMENT_CREATED" : "DRAFT_PREPARED"\) : "OUTPUT_REFUSED"/);

// 2. Storage: one additive table; outputs belong to the person's run and follow the conversation.
const migration = read(contract.migration);
assert.match(migration, /CREATE TABLE "AiAgentRunOutput"/);
assert.match(migration, /FOREIGN KEY \("runId"\) REFERENCES "AiAgentRun"\("id"\) ON DELETE CASCADE/);
assert.doesNotMatch(migration, /DROP|ALTER COLUMN/);
const persistence = read("lib/ai/agent/persistence.ts");
const save = persistence.slice(persistence.indexOf("export async function saveAiAgentRunOutput"), persistence.indexOf("export async function attachAiAgentRunOutputs"));
assert.match(save, /prisma\.\$transaction/);
assert.match(save, /documentsPerRun|draftsPerRun/, "a run keeps a bounded number of results");
const attach = persistence.slice(persistence.indexOf("export async function attachAiAgentRunOutputs"));
assert.match(attach.slice(0, 700), /messageId: null, enterpriseMessageId: null/, "an output is linked once, to the run's answer");
for (const file of ["app/api/chat/agent/route.ts", "app/api/enterprise/ai/agent/route.ts", "lib/ai/agent/resume.ts"]) {
  assert.match(read(file), /attachAiAgentRunOutputs\(/, `${file}: the answer carries the results`);
}
const retention = read("lib/enterprise-ai/retention.ts");
const erase = retention.slice(retention.indexOf("async function eraseConversations"), retention.indexOf("async function eraseDeletedMessages"));
assert.ok(erase.indexOf("tx.aiAgentRunOutput.deleteMany") > 0 && erase.indexOf("tx.aiAgentRunOutput.deleteMany") < erase.indexOf("enterpriseAiConversation.deleteMany"), "the results leave before the conversation");
const conversationDelete = read("app/api/conversations/[id]/route.ts");
assert.match(conversationDelete, /aiAgentRunOutput\.deleteMany/, "deleting a personal conversation removes its results");
assert.match(conversationDelete, /aiAgentRunNote\.deleteMany/, "and the messages written to its agent");
const runRoute = read("app/api/ai/agent/runs/[id]/route.ts");
assert.match(runRoute, /outputs: outputs\.map\(agentOutputView\)/);

// 3. Attachments in Agent mode: the same attachments as the discussion, linked to the person's message.
const turn = read(contract.attachments);
assert.match(turn, /^import "server-only";/m);
const chatAgent = read("app/api/chat/agent/route.ts");
assert.match(chatAgent, /chatAgentRequestSchema\.safeParse/);
assert.match(chatAgent, /ATTACHMENTS_UNAVAILABLE/);
assert.match(chatAgent, /loadAgentAttachmentTurn\(/);
const validators = read("lib/validators.ts");
assert.match(validators, /chatAgentRequestSchema = chatRequestSchema\.extend\(\{[\s\S]{0,200}attachmentIds: z\.array\(z\.string\(\)\.regex\(\/\^att_\[a-f0-9\]\{32\}\$\/\)\)\.max\(4\)/);
const enterpriseAgent = read("app/api/enterprise/ai/agent/route.ts");
assert.match(enterpriseAgent, /linkAssistantAttachments\(/);
assert.match(enterpriseAgent, /actionDrafts: Boolean\(access\.canUseActionDrafts && !specialist && useTools\)/, "drafts follow the person's right to prepare actions");
assert.match(runtime, /input\.vision \? \{ vision: true \}/, "an image asks for a model that reads images");

// 4. Interface: the Results panel, the Studio opening on a document or a draft, drop and paste.
const panel = read(contract.panel);
assert.match(panel, /export function AgentResults/);
assert.match(panel, /export const AGENT_OPEN_STUDIO_EVENT = "dtsc:agent-open-studio"/);
for (const [name, cls] of Object.entries(contract.classes)) assert.ok(hasClasses(panel, cls), `${name} (${cls})`);
const dock = read(contract.dock);
assert.match(dock, /<AgentResults /);
assert.match(dock, /openAgentOutputInStudio\(/);
assert.match(dock, /useAssistantAttachments\(/);
assert.match(dock, /fileTransferHandlers\(/);
const composer = read("components/chat/assistant-conversation-ui.tsx");
assert.match(composer, /data-assistant-drop-target/);
assert.match(composer, /onPaste=/);
const attachments = read("components/chat/assistant-attachments.tsx");
assert.match(attachments, /export function fileTransferHandlers/);
for (const marker of contract.markers) {
  assert.ok([panel, dock, composer].some((source) => source.includes(marker)), marker);
}
const studio = read(contract.studio);
assert.match(studio, /initialDocument\?: \{ title: string; content: string \} \| null/);
assert.match(studio, /initialDocumentRef\.current && data\.canEdit && \(data\.selected\?\.revision \?\? 0\) === data\.latestRevision/, "the document fills the editor only on the latest version the person may edit");
assert.match(studio, /initial=\{initialAction \|\| null\}/);
const actionForm = read(contract.actionForm);
assert.match(actionForm, /enterpriseActionCodes as readonly string\[\]\)\.includes\(initial\.toolCode\)/, "only a known action fills the form");
assert.doesNotMatch(actionForm.slice(actionForm.indexOf("export function AssistantActionPreview"), actionForm.indexOf(" const crm=")), /fetch\(|executePrepared|useEffect/, "opening a draft approves nothing");
for (const file of contract.discussions) {
  const source = read(file);
  assert.match(source, /window\.addEventListener\(AGENT_OPEN_STUDIO_EVENT, open\)/, `${file}: the Studio opens on the agent's result`);
  assert.match(source, /detail\.conversationId !== activeConversationIdRef\.current/, `${file}: only for the open conversation`);
  assert.match(source, /initialDocument=\{artifactSource\.document\} initialAction=\{artifactSource\.action\}/, `${file}: the Studio receives it`);
}

// 5. Texts.
const fr = JSON.parse(read("locales/fr.json")).aiHarness;
const en = JSON.parse(read("locales/en.json")).aiHarness;
for (const key of contract.keys) assert.ok(fr[key] && en[key], `aiHarness.${key}`);
for (const key of contract.keys) assert.doesNotMatch(fr[key] + en[key], /ERP_|AGENT_|DOCUMENT_|DRAFT_/, `${key}: no raw code`);
assert.match(fr.agentResultsHint, /ne crée rien tant que vous ne l’avez pas validé/);

console.log("qa-ai-agent-results-lot9-4: OK");
