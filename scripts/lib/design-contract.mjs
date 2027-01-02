import { readFileSync } from "node:fs";

/**
 * What the shared components look like today, in one place for every test.
 * A design change edits the component, this contract and docs/DTSC_FRONTEND_DESIGN_SYSTEM.md together:
 * no other test repeats these classes, and none is removed or loosened.
 */
export const DESIGN = Object.freeze({
  focusRing: "focus-visible:ring-2 focus-visible:ring-dtsc-focus",
  headerSurface: "bg-dtsc-surface px-3.5 py-3",
  headerTitle: "text-title text-dtsc-ink",
  workspaceRhythm: "space-y-6 sm:space-y-7",
  workspaceRhythmCompact: "space-y-3 sm:space-y-4",
  contentRhythm: "space-y-6 sm:space-y-8",
  contentRhythmCompact: "space-y-4 sm:space-y-5",
  sectionTitle: "text-heading text-dtsc-ink",
  sectionPadding: "gap-4 px-4 py-4 sm:px-5 sm:py-5",
  sectionPaddingCompact: "gap-2 px-3 py-3 sm:px-4 sm:py-3",
  toolbarSurface: "rounded-2xl bg-dtsc-page/70",
  toolbarPadding: "p-3.5 sm:p-4",
  toolbarPaddingCompact: "p-2.5 sm:p-3",
  listTitle: "text-body font-semibold text-dtsc-ink",
  detailTitle: "text-body font-semibold text-dtsc-ink",
  metricValue: "text-title tabular-nums text-dtsc-ink",
  statusBadge: "rounded-full border text-caption font-semibold",
  emptyState: "border-dashed bg-dtsc-page/35",
  listControls: "rounded-xl bg-dtsc-page/55",
  dialogHeader: "border-b border-dtsc-border bg-dtsc-surface",
  dialogPanel: "rounded-sheet shadow-sheet",
  mainAction: "bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover",
  field: "rounded-control border bg-dtsc-surface",
  panel: "rounded-2xl border border-dtsc-border bg-dtsc-surface",
  compactTable: "text-caption sm:text-meta",
  fieldHelp: "break-words text-sm leading-6 text-dtsc-muted",
  requiredMark: "text-red-700 dark:text-red-300",
  mobileNavigation: "bg-dtsc-surface border-dtsc-border",
  mobileHeaderControl: "h-11 w-11 shrink-0 rounded-control",
});

/**
 * Design 3.0, lot 7 (#1463): the AI harnesses. `files` are counted apart by qa-design-drift-1328 (aiHarness* counters),
 * and the shared shell of the general and the enterprise assistant carries `classes`.
 */
export const AI_HARNESS = Object.freeze({
  shell: "components/chat/assistant-shell.tsx",
  files: Object.freeze([
    "components/chat/assistant-shell.tsx",
    "components/chat/assistant-attachments.tsx",
    "components/chat/chat-workspace-v2.tsx",
    "components/chat/assistant-conversation-ui.tsx",
    "components/chat/assistant-immersive-workspace-shell.tsx",
    "components/enterprise/enterprise-ai-workspace.tsx",
    "components/chat/ai-agent-run-dock.tsx",
    "components/chat/assistant-thread-ui.tsx",
    "components/chat/assistant-approvals.tsx",
    "components/chat/ai-tool-action-history.tsx",
    "components/chat/assistant-agent-panel.tsx",
    "components/chat/assistant-artifact-studio.tsx",
    "components/chat/assistant-rich-content.tsx",
    "components/chat/assistant-markdown.tsx",
    "components/chat/assistant-thinking-indicator.tsx",
    "components/enterprise/enterprise-ai-radar.tsx",
    "components/chat/VoiceConversationComposer.tsx",
    "components/chat/assistant-commands.tsx",
  ]),
  classes: Object.freeze({
    shell: "bg-dtsc-page",
    rail: "border-r border-dtsc-border bg-dtsc-surface",
    railRowOpen: "bg-dtsc-selected",
    railRowTarget: "flex min-h-11 min-w-0 flex-1",
    railGroupTitle: "text-meta font-semibold text-dtsc-muted",
    railSectionOpen: "bg-dtsc-selected font-semibold text-dtsc-ink",
    threadTitle: "text-heading text-dtsc-ink",
    companyMark: "bg-dtsc-accent text-dtsc-accent-text",
    linkInAnswer: "[&_a]:text-dtsc-blue",
  }),
  /** AI harness 2/3 (#1470): the thread files, the classes they hold and the floating confirmations they replaced. */
  thread: Object.freeze({
    ui: "components/chat/assistant-thread-ui.tsx",
    conversation: "components/chat/assistant-conversation-ui.tsx",
    approvals: "components/chat/assistant-approvals.tsx",
    classes: Object.freeze({
      userBubble: "rounded-group bg-dtsc-soft px-4 py-3 text-body text-dtsc-ink",
      answer: "dtsc-assistant-markdown mt-2 min-w-0 text-body text-dtsc-ink",
      identityMark: "h-6 w-6 shrink-0 items-center justify-center rounded-full bg-dtsc-accent text-dtsc-accent-text",
      threadWidth: "max-w-[45rem]",
      composer: "rounded-group border border-input bg-dtsc-surface",
      composerFocus: "focus-within:border-dtsc-focus",
      messageAction: "inline-flex h-11 w-11 shrink-0",
      contextChip: "min-h-11 max-w-full shrink-0 items-center gap-1 rounded-full border border-dtsc-border bg-dtsc-soft",
      toolCallRow: "flex min-h-11 min-w-0 cursor-pointer list-none items-center gap-2",
      toolCallDetail: "rounded-control bg-dtsc-soft p-3 font-mono",
      approvalCard: "rounded-group border border-dtsc-border bg-dtsc-surface p-4",
    }),
    retired: Object.freeze(["components/chat/ai-tool-confirmation-dock.tsx", "components/chat/enterprise-ai-tool-confirmation-bridge.tsx"]),
    /** The look of the old thread: navy bubble, raw shadows and radii, gradients. */
    retiredLook: /#002b5b|shadow-\[|rounded-\[|bg-gradient-to/,
  }),
  /** AI harness 3/3 (#1472): one agent panel for the three agent modes, the result panel and the chart palette. */
  agent: Object.freeze({
    panel: "components/chat/assistant-agent-panel.tsx",
    modes: Object.freeze(["components/chat/ai-agent-run-dock.tsx", "components/chat/VoiceConversationComposer.tsx"]),
    states: Object.freeze({ PENDING: "agentWaiting", RUNNING: "agentRunning", RETRYING: "agentRetrying", WAITING_CONFIRMATION: "toApprove", WAITING_INPUT: "agentWaitingInput", READY_TO_RESUME: "agentReady", COMPLETED: "agentDone", FAILED: "agentFailed", CANCELLED: "agentStopped", BUDGET_EXHAUSTED: "agentBudget" }),
    classes: Object.freeze({
      panel: "rounded-group border border-dtsc-border bg-dtsc-surface",
      gauge: "h-1.5 overflow-hidden rounded-full bg-dtsc-soft",
      gaugeFill: "h-full rounded-full bg-dtsc-info",
    }),
    resultPanel: "lg:!h-dvh lg:!max-h-dvh lg:w-[min(100vw,56rem)]",
    chartTokens: 6,
    chartMinContrast: 3,
    /** What the agent of Design 2.0 drew: ambers, roses, small text, black weight and native lists. */
    retiredLook: /amber-|rose-|emerald-|text-\[0\.|font-black|<select/,
  }),
  /** Follow-up of the owner's review (#1474): a compact agent composer and a rich Studio editor. */
  followup: Object.freeze({
    composer: "rounded-group border border-input bg-dtsc-surface p-1.5 focus-within:border-dtsc-focus",
    inlineBodyMax: "max-h-[45dvh]",
    retiredInline: /max-h-\[55dvh\]/,
    richEditor: "components/chat/assistant-rich-document.tsx",
    richMarkdown: "lib/ai/assistant-rich-markdown.ts",
    richShell: "rounded-group border border-input bg-dtsc-surface",
    richActions: Object.freeze(["undo", "redo", "bold", "italic", "strike", "h2", "h3", "bullet", "ordered", "quote", "code", "codeBlock", "rule", "link"]),
    editorModes: Object.freeze(["rich", "source", "blocks"]),
    /** Colours of Design 2.0 the rich toolbar must not bring back. */
    retiredLook: /text-(cyan|blue|violet|emerald|rose|amber)-\d|text-\[|font-black|<select/,
  }),
  /** Lot 8 (#1478): conversation functions. 1/4 (#1479): regenerate, edit in place and versions « ‹ 2/3 › ». */
  conversation: Object.freeze({
    library: "lib/ai/message-versions.ts",
    assistants: Object.freeze(["components/chat/chat-workspace-v2.tsx", "components/enterprise/enterprise-ai-workspace.tsx"]),
    markers: Object.freeze({ edit: "data-assistant-edit-prompt", regenerate: "data-assistant-regenerate", versions: "data-assistant-version-switcher", inlineEdit: "data-assistant-inline-edit" }),
    classes: Object.freeze({
      inlineEditInput: "rounded-control border border-dtsc-border bg-dtsc-surface",
      versionPosition: "text-caption font-semibold tabular-nums text-dtsc-muted",
    }),
    keys: Object.freeze(["regenerate", "versions", "versionPrevious", "versionNext", "versionOf", "editLabel", "editHint", "editCancel", "versionError"]),
    /** « Réutiliser » copied a question into the composer; editing now creates a version in place. */
    retired: /AssistantReusePrompt|data-assistant-reuse-prompt|saveMessageEdit|messageDialog === "edit"/,
  }),
  /** Lot 8 2/4: steps at the head of an answer, written by the server only, folded once the answer ends. */
  steps: Object.freeze({
    library: "lib/ai/assistant-steps.ts",
    block: "components/chat/assistant-thread-ui.tsx",
    marker: "data-assistant-steps",
    classes: Object.freeze({
      summary: "min-h-11 items-center gap-1 rounded-control px-1 text-meta font-semibold text-dtsc-muted",
      list: "grid min-w-0 gap-0.5 border-l border-dtsc-border pl-3",
    }),
    keys: Object.freeze(["stepsCount", "stepsCountOne", "viewDetail", "stepTime", "stepWeb", "stepNews", "stepDocuments", "stepSources", "stepSourcesOne", "stepBusinessTools", "stepBusinessToolsOne", "stepAgentModel", "stepAgentTool", "stepAgentApproval"]),
    /** The after-the-fact line the steps block replaces in the enterprise assistant. */
    retired: /outil\(s\) métier consulté\(s\)|business tool\(s\) read/,
  }),
  /** Lot 8 3/4: the « / » menu, style and length from the input, clickable citations (interface only). */
  commands: Object.freeze({
    library: "lib/ai/assistant-commands.ts",
    builder: "components/chat/assistant-commands.tsx",
    composer: "components/chat/assistant-conversation-ui.tsx",
    groups: Object.freeze(["modes", "sources", "style", "memory"]),
    classes: Object.freeze({
      menu: "max-h-64 min-w-0 overflow-y-auto rounded-control border border-dtsc-border bg-dtsc-surface p-1",
      option: "flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-2 text-meta text-dtsc-ink",
      citation: "inline-flex min-h-11 max-w-full shrink-0 items-center gap-1 rounded-full border border-dtsc-border bg-dtsc-soft",
    }),
    keys: Object.freeze(["commands", "commandsEmpty", "commandGroupModes", "commandGroupSources", "commandGroupStyle", "commandGroupMemory", "commandAgent", "commandStudio", "commandStyle", "commandLength", "commandMemory", "commandSharedMemory", "styleProfessional", "styleDirect", "styleDetailed", "styleExecutive", "lengthShort", "lengthBalanced", "lengthDetailed", "citationOpen", "citationPage", "citedHere"]),
    /** The settings dialog used native lists and an untranslated « Executive ». */
    retired: /<select|>Executive</,
  }),
  /** Lot 8 4/4: files joined to a question, in the composer and on the sent message. */
  attachments: Object.freeze({
    contract: "lib/ai/assistant-attachment-contract.ts",
    server: "lib/ai/assistant-attachments.ts",
    upload: "app/api/ai/attachments/route.ts",
    discard: "app/api/ai/attachments/[id]/route.ts",
    client: "components/chat/assistant-attachments.tsx",
    composer: "components/chat/assistant-conversation-ui.tsx",
    migration: "prisma/migrations/20261231140000_assistant_attachments/migration.sql",
    limits: Object.freeze({ perMessage: 4, documentBytes: 2 * 1024 * 1024, imageBytes: 4 * 1024 * 1024 }),
    keys: Object.freeze(["stepAttachments", "stepAttachmentsOne", "attach", "attachHint", "attachments", "attachmentUploading", "attachmentReady", "attachmentLimit", "attachmentTooLarge", "attachmentType", "attachmentEmpty", "attachmentImageModel", "attachmentUnavailable", "attachmentSendError"]),
  }),
  /** Lot 9 1/5 (#1509): approvals that go through in the three agent modes. */
  approvals: Object.freeze({
    tools: Object.freeze(["SUPPORT_TICKET_CREATE", "DTSC_CONTACT_EMAIL_SEND", "ERP_MANUFACTURING_ORDER_SUBMIT", "ERP_TAILORING_FITTING_COMPLETE", "ERP_TAILORING_ALTERATION_UPDATE", "ERP_TAILORING_FINISHING_UPDATE", "ENTERPRISE_FORM_BATCH_IMPORT"]),
    contract: "lib/ai/tools/confirmation-preview-contract.ts",
    resolver: "lib/ai/tools/confirmation-preview.ts",
    pendingRoute: "app/api/ai/tools/pending/route.ts",
    reviseRoute: "app/api/ai/tools/revise/route.ts",
    /** The agent of /chat and of the enterprise assistant, the copilot, and the thread of both assistants. */
    modes: Object.freeze(["components/chat/ai-agent-run-dock.tsx", "components/chat/VoiceConversationComposer.tsx", "components/chat/assistant-approvals.tsx"]),
    classes: Object.freeze({
      table: "max-h-80 min-w-0 overflow-auto overscroll-contain rounded-control bg-dtsc-soft",
      editInput: "min-h-11 w-full min-w-0 rounded-control border border-dtsc-border bg-dtsc-surface",
    }),
    markers: Object.freeze(["data-assistant-approval-table", "data-assistant-approval-edit", "data-assistant-approval-edit-form"]),
    keys: Object.freeze(["manufacturingSubmitTitle", "fittingCompleteTitle", "alterationUpdateTitle", "finishingUpdateTitle", "formImportTitle", "flagYes", "flagNo", "importRows", "optional", "editApprovalHint", "editApprovalSave", "editApprovalSaved", "editApprovalError", "editApprovalUnchanged", "agentResumeFailed", "agentResumePending", "continueAgent"]),
    /** An action that changes data is never authorized for good. */
    retired: /Toujours autoriser|Always allow|alwaysAllow/,
  }),
  /** Lot 9 5/5 (#1554): the agent goes on once the page closes, « Travaux », end notice, minutes and cost. */
  agentBackground: Object.freeze({
    contract: "lib/ai/agent/background.ts",
    runtime: "lib/ai/agent/runtime.ts",
    workRoute: "app/api/ai/agent/runs/route.ts",
    activeRoute: "app/api/ai/agent/runs/active/route.ts",
    panel: "components/chat/assistant-agent-panel.tsx",
    dock: "components/chat/ai-agent-run-dock.tsx",
    classes: Object.freeze({
      workList: "min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface",
    }),
    markers: Object.freeze(["data-agent-work-list", "data-agent-work-item", "data-agent-work-open", "data-agent-background-hint", "data-agent-run-cost"]),
    keys: Object.freeze(["agentBackgroundHint", "agentDurationMax", "agentCost", "agentWork", "agentWorkCount", "agentWorkActive", "agentWorkOpen", "agentWorkFollow"]),
  }),
  /** Lot 9 4/5 (#1509): what the agent produces (Studio documents, action drafts), attachments in Agent mode, drop and paste. */
  agentResults: Object.freeze({
    contract: "lib/ai/agent/run-outputs.ts",
    attachments: "lib/ai/agent/attachment-turn.ts",
    migration: "prisma/migrations/20270101170000_agent_run_outputs/migration.sql",
    panel: "components/chat/assistant-agent-panel.tsx",
    dock: "components/chat/ai-agent-run-dock.tsx",
    studio: "components/chat/assistant-artifact-studio.tsx",
    actionForm: "components/chat/assistant-action-preview.tsx",
    /** IA générale and IA entreprise open the Studio on what the agent produced. */
    discussions: Object.freeze(["components/chat/chat-workspace-v2.tsx", "components/enterprise/enterprise-ai-workspace.tsx"]),
    classes: Object.freeze({
      result: "flex min-w-0 flex-wrap items-center gap-2 rounded-control bg-dtsc-soft px-3 py-2",
    }),
    markers: Object.freeze(["data-agent-results", "data-agent-result", "data-agent-result-open", "data-agent-result-copy", "data-agent-attach", "data-agent-attachments", "data-agent-attachment-input", "data-assistant-drop-target"]),
    keys: Object.freeze(["agentResults", "agentResultsHint", "agentResultAfterAnswer", "agentDocumentOpen", "agentDraftOpen", "agentDocumentText", "agentDocumentTable", "agentDocumentPresentation", "agentDraftTask", "agentDraftRequest", "agentDraftMeeting", "agentDraftProspect", "agentDraftBudget", "agentDraftReport", "agentDraftAction"]),
  }),
  /** Lot 9 3/5 (#1509): the person writes while the agent works; questions wait their turn in the discussion. */
  writeWhileWorking: Object.freeze({
    contract: "lib/ai/agent/run-notes.ts",
    notesRoute: "app/api/ai/agent/runs/[id]/notes/route.ts",
    noteRoute: "app/api/ai/agent/runs/[id]/notes/[noteId]/route.ts",
    migration: "prisma/migrations/20270101160000_agent_run_notes/migration.sql",
    composer: "components/chat/assistant-conversation-ui.tsx",
    queueHook: "components/chat/use-queued-questions.ts",
    /** IA générale and IA entreprise. */
    discussions: Object.freeze(["components/chat/chat-workspace-v2.tsx", "components/enterprise/enterprise-ai-workspace.tsx"]),
    classes: Object.freeze({
      note: "min-w-0 rounded-control bg-dtsc-soft px-3 py-2",
      queue: "mx-auto mb-2 w-full max-w-[45rem] rounded-group border border-dtsc-border bg-dtsc-surface p-2",
    }),
    markers: Object.freeze(["data-agent-notes", "data-agent-note", "data-agent-note-edit", "data-agent-note-remove", "data-agent-note-reuse", "data-agent-note-input", "data-assistant-queue", "data-assistant-queued", "data-assistant-queue-add"]),
    keys: Object.freeze(["agentNotes", "agentNotePending", "agentNoteRead", "agentNoteUnread", "agentNoteEdit", "agentNoteRemove", "agentNoteReuse", "agentNoteWrite", "agentNoteSend", "agentNoteHint", "agentNotePlaceholder", "agentNoteLimit", "agentNoteClosed", "agentNoteAlreadyRead", "agentNoteError", "agentNoteCancel", "queueTitle", "queueHint", "queuePaused", "queueSendNow", "queueEdit", "queueRemove", "queueSave", "queueAdd", "queueFull", "queueNoFiles"]),
  }),
  /** Lot 9 2/5 (#1509): the agent keeps a visible plan and may ask the person a question. */
  planQuestions: Object.freeze({
    contract: "lib/ai/agent/plan-questions.ts",
    answerRoute: "app/api/ai/agent/runs/[id]/answer/route.ts",
    migration: "prisma/migrations/20270101150000_agent_plan_questions/migration.sql",
    panel: "components/chat/assistant-agent-panel.tsx",
    /** The agent of /chat and of the enterprise assistant, and the copilot. */
    modes: Object.freeze(["components/chat/ai-agent-run-dock.tsx", "components/chat/VoiceConversationComposer.tsx"]),
    classes: Object.freeze({
      question: "min-w-0 rounded-group border border-dtsc-border bg-dtsc-surface p-4",
      choice: "h-auto min-h-11 justify-start whitespace-normal text-left",
    }),
    markers: Object.freeze(["data-agent-plan", "data-agent-plan-step", "data-agent-question", "data-agent-question-choice", "data-agent-question-free"]),
    keys: Object.freeze(["agentWaitingInput", "agentPlan", "agentPlanList", "agentPlanPending", "agentQuestionChoices", "agentQuestionFree", "agentQuestionSend", "agentQuestionHint", "agentQuestionExpired", "stepAgentPlan", "stepAgentQuestion"]),
  }),
  /** Text the 3.0 styles replace: under 12 px, weights above 600, capitals and letter spacing. */
  retiredText: /text-\[|text-xs|font-black|font-bold|uppercase|tracking-/,
});

/** The vertical coloured rail of Design 2.0. Size and space carry the hierarchy instead. */
export const RETIRED_RAIL = /border-l-\[3px\]/;

/** True when one class string of the source holds every expected class, in any order. */
export function hasClasses(source, classes) {
  const expected = classes.split(" ");
  return [...source.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)].some((match) => {
    const found = new Set((match[1] ?? match[2] ?? match[3]).split(/\s+/));
    return expected.every((name) => found.has(name));
  });
}

/** Every rule of a sheet, with the at-rules around it. */
export function cssRules(css) {
  const rules = [];
  const parents = [];
  let start = 0;
  // `@source "…/*.js"` holds a comment opening: these lines go first.
  const text = css.replace(/^@(?:import|source) [^;]*;/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === ";") { if (!parents.some((parent) => !parent.head.startsWith("@"))) start = index + 1; continue; }
    if (text[index] === "{") {
      parents.push({ head: text.slice(start, index).trim(), body: index + 1 });
      start = index + 1;
    } else if (text[index] === "}") {
      const { head, body } = parents.pop();
      if (!head.startsWith("@")) rules.push({ selector: head, body: text.slice(body, index), parents: parents.map((parent) => parent.head) });
      start = index + 1;
    }
  }
  return rules;
}

/** The delivered value of a DTSC role. `.dark` only repeats what changes, and a role can point to another one. */
export function designColor(name, theme = "light") {
  const rules = cssRules(readFileSync(new URL("../../app/design-system.css", import.meta.url), "utf8")).filter((rule) => !rule.parents.length);
  const declared = (selector) => rules.filter((rule) => rule.selector === selector)
    .map((rule) => rule.body.match(new RegExp(`--dtsc-${name}:\\s*([^;]+);`))?.[1].trim()).filter(Boolean).at(-1);
  const value = (theme === "dark" && declared(".dark")) || declared(":root");
  const target = value?.match(/^var\(--dtsc-([a-z-]+)\)$/)?.[1];
  return target ? designColor(target, theme) : value;
}

/** WCAG contrast between two `#rrggbb` colours. */
export function contrast(first, second) {
  const [high, low] = [first, second].map((hex) => {
    const [red, green, blue] = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
      .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05;
  }).sort((one, two) => two - one);
  return high / low;
}

/** The same colour as a browser reports it: `rgb(0, 43, 91)`. */
export function designRgb(name, theme = "light") {
  const hex = designColor(name, theme)?.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!hex) throw new Error(`dtsc-${name} has no hexadecimal value`);
  return `rgb(${hex.slice(1).map((part) => Number.parseInt(part, 16)).join(", ")})`;
}
