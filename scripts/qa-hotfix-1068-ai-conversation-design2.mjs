import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = p => readFileSync(p,"utf8");
const personal=read("components/chat/chat-workspace-v2.tsx");
const enterprise=read("components/enterprise/enterprise-ai-workspace.tsx");
const shared=read("components/chat/assistant-conversation-ui.tsx");
const shell=read("components/chat/assistant-shell.tsx");
const back=read("components/chat/assistant-thread-back-button.tsx");
const root=read("components/chat/assistant-immersive-workspace-shell.tsx");
const app=read("app/layout.tsx");
const styles=read("app/assistant-design2.css");
const generalPage=read("app/chat/page.tsx");
const enterprisePage=read("app/enterprise-modules/[moduleCode]/page.tsx");
const guard=read("components/chat/AGENTS.md");

for(const [name,code] of [["general",personal],["enterprise",enterprise]]) {
  // #1463: both harnesses draw their split, rail and return through the shared AssistantShell.
  assert.match(code,/<AssistantShell /,`${name} must use the shared assistant shell`);
  assert.match(code,/<ConversationRail /,`${name} must retain the shared conversation rail`);
  assert.match(code,/data-assistant-message-pane/,`${name} must have independent message pane`);
  assert.match(code,/<ThreadHeader [^>]*onBack=/,`${name} mobile return must use history`);
  assert.match(code,/window\.history\.pushState/,`${name} must preserve deep-link history`);
  assert.match(code,/window\.addEventListener\("popstate"/,`${name} must respond to browser back/forward`);
  assert.match(code,/AssistantComposer/,`${name} must reuse canonical composer`);
  if (name === "enterprise") {
    assert.match(code,/filter !== "PINNED"/,`${name} must preserve pinned filter`);
    assert.match(code,/filter === "ARCHIVED"/,`${name} must preserve archive filter`);
  } else {
    const history = read("app/api/conversations/route.ts");
    assert.match(code,/history: "1", filter/);
    assert.ok(history.includes("${filter} <> 'PINNED'"));
    assert.ok(history.includes("${filter} = 'ARCHIVED'"));
  }
}
assert.match(shell,/data-ai-conversation-design2/,"the shell keeps the DS2 layout hooks");
assert.match(shell,/data-assistant-history-pane/,"the shell keeps a visible desktop rail");
assert.match(shell,/lg:grid-cols-\[17\.5rem_minmax\(0,1fr\)\]/,"the shell provides a stable responsive split");
assert.match(shell,/<AssistantThreadBackButton onBack=\{onBack\}/,"the thread header returns to the rail on a phone");
assert.match(back,/Retour aux conversations/);
assert.match(back,/lg:hidden/);
assert.match(back,/aria-label=\{label\}/);
assert.match(generalPage,/hideContextualBack desktopWorkspaceMode="conversation"/);
assert.match(enterprisePage,/hideContextualBack desktopWorkspaceMode="conversation"/);
assert.match(root,/data-assistant-immersive-root/);
assert.match(styles,/@media \(min-width: 1024px\)/);
assert.match(styles,/prefers-reduced-motion/);
assert.match(app,/import "\.\/assistant-design2\.css"/);
assert.match(shared,/onKeyDown/);
assert.match(shared,/event\.shiftKey/);
assert.match(shared,/event\.nativeEvent\.isComposing/);
assert.match(guard,/ne doit pas déclencher de `scrollIntoView/);
console.log("PASS #1068: shared desktop split, mobile return, URL-first history and responsive assistant UX");
