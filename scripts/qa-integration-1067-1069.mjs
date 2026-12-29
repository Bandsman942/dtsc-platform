import assert from "node:assert/strict";
import { readConsolePages } from "./lib/console-pages.mjs";
import { readFileSync } from "node:fs";
const read=path=>readFileSync(path,"utf8");
const pkg=JSON.parse(read("package.json"));
const general=read("app/chat/page.tsx");
const chat=read("components/chat/chat-workspace-v2.tsx");
const enterprise=read("components/enterprise/enterprise-ai-workspace.tsx");
const product=read("lib/ai/product-awareness.ts");
const actions=read("components/chat/assistant-approvals.tsx");
const history=read("components/chat/ai-tool-action-history.tsx");
const consolePage=readConsolePages();
const consoleShell=read("components/admin/console-workspace-shell.tsx");
const changelog=read("docs/CHANGELOG.md");
assert.match(pkg.version,/^1\.\d+\.\d+$/);
const [major, minor, patch] = pkg.version.split(".").map(Number);
assert.ok(major === 1 && (minor > 6 || (minor === 6 && patch >= 3)), "The integrated release must remain at or above v1.6.3 across patch and later minor releases");
for(const id of ["1067","1068","1069"]){
 assert(pkg.scripts["qa:regression"].includes(`qa-hotfix-${id}`),`Regression pipeline missing #${id}`);
 assert(changelog.includes(`Hotfix #${id}`),`Changelog missing #${id}`);
}
assert.match(product,/RELEASE CANDIDATE/);
assert.match(general,/desktopWorkspaceMode="conversation"/);
assert.doesNotMatch(general,/<AssistantApprovals|<AiToolActionHistory/,"Do not mount action history against frozen initial query.");
// #1463: the split, the rail and the phone return come from the shared AssistantShell.
assert.match(chat,/<AssistantShell /);
assert.match(chat,/<ConversationRail /);
assert.match(chat,/data-assistant-message-pane/);
assert.match(chat,/<ThreadHeader [^>]*onBack=/);
// #1470: approvals and verified actions live in the thread, bound to the open conversation.
assert.match(chat,/<AssistantApprovals scope="chatbot" regionId="assistant-approvals" conversationId=\{activeConversationId \|\| null\}/);
assert.match(chat,/<AiToolActionHistory conversationId=\{activeConversationId \|\| null\}/);
assert.match(chat,/window\.addEventListener\("popstate"/);
assert.match(chat,/window\.history\.pushState/);
assert.match(enterprise,/<AssistantShell /);
assert.match(enterprise,/<ThreadHeader [^>]*onBack=/);
assert.match(chat,/AiToolActionHistory/);
assert.match(actions,/TICKET_NOT_CONFIRMED/);
assert.match(actions,/EMAIL_NOT_CONFIRMED/);
assert.match(history,/data-ai-verified-actions/);
assert.match(consolePage,/resolveConsoleSpace\(stringParams\.group\)/);
assert.match(consoleShell,/ConsoleSectionHeader/);
assert.match(read("components/admin/console-section-header.tsx"),/data-console-breadcrumb/);
assert.match(consolePage,/resolveConsoleView/);
assert.match(read("components/admin/console-list-tools.tsx"),/ConsoleSavedViewsDialog/);
assert.match(read("components/admin/console-server-pagination.tsx"),/data-console-server-pagination/);
console.log("PASS #1067+#1068+#1069: combined release, navigation, evidence and Console contracts");
