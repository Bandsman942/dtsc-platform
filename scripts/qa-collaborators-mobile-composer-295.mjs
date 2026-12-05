import fs from "node:fs";

const shellPath = "components/collaborators/collaborators-immersive-conversation-shell.tsx";
const composerPath = "components/chat/VoiceConversationComposer.tsx";
const viewportPath = "components/chat/use-immersive-conversation-viewport.ts";

for (const path of [shellPath, composerPath, viewportPath]) {
  if (!fs.existsSync(path)) {
    console.error(`FAIL fichier introuvable: ${path}`);
    process.exit(1);
  }
}

const shell = fs.readFileSync(shellPath, "utf8");
const composer = fs.readFileSync(composerPath, "utf8");
const viewport = fs.readFileSync(viewportPath, "utf8");

const workspace = fs.readFileSync("components/collaborators/collaborators-conversation-workspace.tsx", "utf8");
const renderer = fs.readFileSync("components/chat/collaboration-formatted-text.tsx", "utf8");
const css = fs.readFileSync("app/mobile-stability.css", "utf8");
for (const [source, token] of [
  [shell, 'border-radius: 1.25rem;'],
  [shell, 'overscroll-behavior: contain;'],
  [shell, 'env(safe-area-inset-bottom)'],
  [composer, 'data-collaboration-composer="true"'],
  [composer, 'data-collaboration-composer-actions'],
  [composer, '{actions}'],
  [composer, 'data-collaboration-format-rail'],
  [composer, 'MAX_COMPOSER_HEIGHT = 144'],
  [composer, 'rows={1}'],
  [composer, 'min-h-9'],
  [composer, 'textarea.style.height = "auto"'],
  [composer, 'textarea.style.overflowY = height > MAX_COMPOSER_HEIGHT ? "auto" : "hidden"'],
  [composer, 'new ResizeObserver'],
  [composer, 'aria-label={placeholder}'],
  [workspace, 'actions={<><Button'],
  [workspace, 'aria-label={collaborationExperienceT(userPreferences.locale, "conversationUiAttach")}'],
  [workspace, 'aria-label={t("savedDraft")}'],
  [workspace, 'touch-auto space-y-2'],
  [renderer, 'data-collaboration-table-scroll'],
  [renderer, 'data-no-group-swipe'],
  [renderer, 'w-max min-w-full table-auto'],
  [renderer, 'min-w-[6rem] max-w-[20rem]'],
  [renderer, '[word-break:normal]'],
  [css, 'touch-action: pan-x pan-y !important;'],
]) {
  if (!source.includes(token)) {
    console.error(`FAIL contrat compositeur/tableau absent: ${token}`);
    process.exit(1);
  }
}
if (/\[data-collaboration-composer="true"\]\s*>\s*form\s*\{[^}]*border-radius:\s*9999px/s.test(shell) || shell.includes('> .mb-2.flex.justify-end') || shell.includes('margin-left: 3.15rem')) {
  console.error("FAIL superposition absolue ou capsule forcée");
  process.exit(1);
}

for (const token of [
  "window.visualViewport?.addEventListener(\"resize\", syncViewport)",
  'privateMainElement.style.height = `${viewportHeight}px`',
  'body.style.overscrollBehavior = "none"',
]) {
  if (!viewport.includes(token)) {
    console.error(`FAIL contrat clavier/VisualViewport absent: ${token}`);
    process.exit(1);
  }
}

console.log("PASS #295 compact mobile collaborator composer contract");
