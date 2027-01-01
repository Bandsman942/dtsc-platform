"use client";

import { Bot, Check, ChevronDown, ChevronLeft, ChevronRight, FileSearch, ListPlus, Loader2, Paperclip, PlugZap, Plus, Send, Settings2, Sparkles, Square } from "lucide-react";
import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AssistantResponseBody } from "@/components/chat/assistant-rich-content";
import { ASSISTANT_LINK_STYLES, resolveAssistantModuleDeeplinks } from "@/components/chat/assistant-markdown";
import { Button } from "@/components/ui/button";
import { ActionMenu, type ActionMenuItem } from "@/components/ui/action-menu";
import { AssistantMessageAction, ContextChip } from "@/components/chat/assistant-thread-ui";
import { Dialog } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EmptyState } from "@/components/workspace/empty-state";
import { cn } from "@/lib/utils";
import { translate } from "@/lib/i18n";
import { ASSISTANT_ATTACHMENT_ACCEPT } from "@/lib/ai/assistant-attachment-contract";
import { assistantAttachmentIcon, fileTransferHandlers, type ComposerAttachment } from "@/components/chat/assistant-attachments";
import type { QueuedQuestion } from "@/components/chat/use-queued-questions";
import { ASSISTANT_COMMAND_GROUPS as COMMAND_GROUPS, assistantCommandQuery, filterAssistantCommands, type AssistantCommand } from "@/lib/ai/assistant-commands";

export type AssistantPreferenceState = {
  modelOverride: string | null;
  responseStyle: string | null;
  responseLength: string | null;
  reasoningEffort: string;
  useAccountProfile?: boolean;
  useProfessionalProfile?: boolean;
  usePersonalActivities?: boolean;
  usePersonalMemory?: boolean;
  usePersonalAgenda?: boolean;
  focusDocumentId?: string | null;
  useHistory?: boolean;
  useConnectedApps?: boolean;
  useCompanyContext?: boolean;
  useKnowledge: boolean;
  useTools?: boolean;
  customInstructions: string | null;
};

export function AssistantMessage({
  role,
  author,
  meta,
  children,
  actions,
  below,
  steps,
  locale = "fr",
}: {
  role: "user" | "assistant" | "system";
  author?: string;
  meta?: string;
  children: ReactNode;
  actions?: ReactNode;
  below?: ReactNode;
  /** The steps block at the head of an answer (lot 8 2/4). */
  steps?: ReactNode;
  locale?: string | null;
}) {
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const resolvedChildren = role === "assistant"
    && origin
    && isValidElement<{ children?: ReactNode }>(children)
    && children.type !== AssistantResponseBody
    && typeof children.props.children === "string"
    ? cloneElement(children, { children: resolveAssistantModuleDeeplinks(children.props.children, origin) })
    : children;
  const t = (key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);
  // Actions stay visible on touch screens and appear on hover or focus elsewhere.
  const actionReveal = "transition-opacity motion-reduce:transition-none sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100";

  if (role === "system") {
    return <div data-assistant-message="system" className="mx-auto max-w-[45rem] px-4 py-2 text-center text-meta text-dtsc-muted">{children}</div>;
  }
  if (role === "user") {
    return (
      <article data-assistant-message="user" aria-label={t("you")} className="group mx-auto flex w-full max-w-[45rem] flex-col items-end px-4 py-1 sm:px-5">
        <div data-assistant-user-bubble className="max-w-[88%] rounded-group bg-dtsc-soft px-4 py-3 text-body text-dtsc-ink [overflow-wrap:anywhere] sm:max-w-[78%]">{children}</div>
        {meta || actions ? <div className="mt-0.5 flex min-w-0 flex-wrap items-center justify-end gap-1 px-1 text-caption text-dtsc-muted">
          {meta ? <span>{meta}</span> : null}
          {actions ? <span className={cn("flex items-center gap-1", actionReveal)}>{actions}</span> : null}
        </div> : null}
      </article>
    );
  }
  return (
    <article data-assistant-message="assistant" aria-label={author || t("assistant")} className="group mx-auto w-full max-w-[45rem] px-4 py-2 sm:px-5 sm:py-3">
      <div className="flex min-w-0 items-center gap-2 text-meta font-semibold text-dtsc-ink">
        <span data-assistant-identity-mark aria-hidden="true" className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-dtsc-accent text-dtsc-accent-text"><Bot className="h-3.5 w-3.5" /></span>
        <span className="truncate">{author || t("assistant")}</span>
        {meta ? <span className="shrink-0 font-normal text-dtsc-muted">· {meta}</span> : null}
      </div>
      {steps ? <div className="mt-2 min-w-0">{steps}</div> : null}
      <div className={cn("dtsc-assistant-markdown mt-2 min-w-0 text-body text-dtsc-ink", ASSISTANT_LINK_STYLES)}>{resolvedChildren}</div>
      {below ? <div className="mt-3">{below}</div> : null}
      {actions ? <div data-assistant-message-actions className={cn("mt-1 flex min-h-11 flex-wrap items-center gap-1", actionReveal)}>{actions}</div> : null}
    </article>
  );
}

/** The one empty state of the assistants: the general and the enterprise assistant share it. */
export function AssistantEmptyState({
  title,
  description,
  suggestions,
  onSuggestion,
  disabled = false,
}: {
  title: string;
  description: string;
  suggestions: string[];
  onSuggestion: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div data-assistant-empty-state className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-3 py-8 sm:px-5">
      <EmptyState className="border-0 bg-transparent" icon={Sparkles}
        title={<h2 className="text-title text-dtsc-ink">{title}</h2>}
        description={<p className="text-body text-dtsc-muted">{description}</p>}
        action={suggestions.length ? <div className="grid w-full gap-2 sm:grid-cols-2">
          {suggestions.map((suggestion) => (
            <button key={suggestion} type="button" disabled={disabled} onClick={() => onSuggestion(suggestion)} className="min-h-11 min-w-0 break-words rounded-control border border-dtsc-border bg-dtsc-surface px-4 py-2.5 text-left text-body font-medium text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:cursor-not-allowed disabled:opacity-50">
              {suggestion}
            </button>
          ))}
        </div> : undefined} />
    </div>
  );
}

/** The composer height grows with the draft up to ten lines, then scrolls. */
const COMPOSER_MAX_HEIGHT = 240;

export type { AssistantCommand } from "@/lib/ai/assistant-commands";

export function AssistantComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled,
  sending,
  showSendingStatus = true,
  contextChips,
  commands,
  onCommandsOpen,
  modelLabel,
  onSettings,
  helper,
  onStop,
  attachments,
  locale = "fr",
  compact = false,
  queue,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  placeholder: string;
  disabled?: boolean;
  sending?: boolean;
  showSendingStatus?: boolean;
  /** Each context source of the conversation: in the « + » menu, and as a chip while it is active. */
  contextChips?: Array<{ key: string; label: string; active: boolean; disabled?: boolean; onClick: () => void }>;
  /** Commands of the « / » menu; the same choices stay in the « + » menu for touch screens. */
  commands?: AssistantCommand[];
  /** Called once when the « / » menu opens, to load what it lists (memory notes). */
  onCommandsOpen?: () => void;
  modelLabel?: string;
  onSettings?: () => void;
  helper?: string;
  onStop?: () => void;
  /** Files of the next question (lot 8 4/4): « Joindre un fichier » in the « + » menu, a chip for each file. */
  attachments?: { items: ComposerAttachment[]; onFiles: (files: File[]) => void; onRemove: (key: string) => void; message?: string; disabled?: boolean };
  locale?: string | null;
  compact?: boolean;
  /** Lot 9 3/5: questions typed during an answer wait here, editable and removable, until their turn. */
  queue?: { items: QueuedQuestion[]; paused: boolean; full: boolean; onEdit: (id: string, content: string) => void; onRemove: (id: string) => void; onSendNow: () => void };
}) {
  const lang = locale === "en" ? "en" : "fr";
  const t = (key: string) => translate(lang, "aiHarness." + key);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    const resize = () => {
      node.style.height = "auto";
      const height = node.scrollHeight;
      node.style.height = Math.min(height, COMPOSER_MAX_HEIGHT) + "px";
      node.style.overflowY = height > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
    };
    resize();
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => { if (width !== node.clientWidth) { width = node.clientWidth; resize(); } });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);
  const activeChips = (contextChips || []).filter((chip) => chip.active);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const attachmentStatusId = useId();
  const uploading = Boolean(attachments?.items.some((item) => item.status === "uploading"));
  const listId = useId();
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const query = assistantCommandQuery(value);
  const matches = query !== null && commands?.length ? filterAssistantCommands(commands, query) : [];
  const menuOpen = query !== null && Boolean(commands?.length) && dismissedFor !== value && !disabled;
  const highlighted = Math.min(activeIndex, Math.max(matches.length - 1, 0));
  const openedRef = useRef(false);
  useEffect(() => {
    if (menuOpen && !openedRef.current) onCommandsOpen?.();
    openedRef.current = menuOpen;
  }, [menuOpen, onCommandsOpen]);
  useEffect(() => { setActiveIndex(0); }, [query]);
  function runCommand(command: AssistantCommand) {
    if (command.disabled) return;
    // A command never sends: it clears « /… » and prepares the input or a setting.
    if (!command.keepsInput) onChange("");
    command.onSelect();
    textareaRef.current?.focus();
  }
  const commandItems: ActionMenuItem[] = COMMAND_GROUPS.flatMap((group) => (commands || []).filter((command) => command.group === group && (group !== "sources" || !contextChips?.some((chip) => chip.key === command.key)))
    .map((command, index) => ({ key: "command-" + command.key, label: command.label + (command.active ? " ✓" : ""), icon: command.active ? Check : Sparkles, disabled: command.disabled, separatorBefore: index === 0, onSelect: () => runCommand(command) })));
  const menuItems: ActionMenuItem[] = [
    ...(attachments ? [{ key: "attach", label: t("attach"), icon: Paperclip, disabled: attachments.disabled || disabled, onSelect: () => fileInputRef.current?.click() }] : []),
    ...(contextChips || []).map((chip) => ({ key: chip.key, label: chip.label + (chip.active ? " ✓" : ""), icon: chip.active ? Check : FileSearch, disabled: chip.disabled, onSelect: chip.onClick })),
    ...commandItems,
    { key: "connected-apps", label: t("connectedApps"), icon: PlugZap, separatorBefore: Boolean(contextChips?.length || commandItems.length), href: "/ai/apps" },
  ];
  const stopping = Boolean(sending && onStop);
  const canQueue = Boolean(sending && queue && !queue.full && value.trim());
  // Lot 9 4/5: a file dropped on the input or pasted into it joins the next question.
  const transfer = fileTransferHandlers(attachments ? attachments.onFiles : null, attachments?.disabled || disabled);
  return (
    <div data-assistant-composer-root data-compact={compact ? "true" : undefined} className="shrink-0 bg-dtsc-page px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 sm:px-5 sm:pb-3">
      {queue?.items.length ? <QueuedQuestions locale={lang} queue={queue} sending={Boolean(sending)} /> : null}
      <form
        data-assistant-drop-target={attachments ? "" : undefined}
        onDragOver={transfer.onDragOver}
        onDrop={transfer.onDrop}
        onPaste={transfer.onPaste}
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          // Escape stops a response in progress, without leaving the draft.
          if (event.key === "Escape" && stopping && !event.nativeEvent.isComposing) {
            event.preventDefault();
            onStop?.();
          }
        }}
        className="mx-auto w-full max-w-[45rem] rounded-group border border-input bg-dtsc-surface p-2 transition-colors focus-within:border-dtsc-focus focus-within:ring-1 focus-within:ring-dtsc-focus motion-reduce:transition-none"
      >
        {menuOpen ? <div id={listId} role="listbox" data-assistant-command-menu aria-label={t("commands")} className="mb-2 max-h-64 min-w-0 overflow-y-auto rounded-control border border-dtsc-border bg-dtsc-surface p-1">
          {matches.length ? COMMAND_GROUPS.map((group) => {
            const items = matches.filter((command) => command.group === group);
            if (!items.length) return null;
            return <div key={group} role="group" aria-label={t("commandGroup" + group[0].toUpperCase() + group.slice(1))}>
              <p aria-hidden="true" className="px-2 pb-0.5 pt-1.5 text-caption font-semibold text-dtsc-muted">{t("commandGroup" + group[0].toUpperCase() + group.slice(1))}</p>
              {items.map((command) => {
                const index = matches.indexOf(command);
                return <div key={command.key} id={`${listId}-${index}`} role="option" aria-selected={index === highlighted} aria-disabled={command.disabled || undefined} data-assistant-command={command.key}
                  onMouseDown={(event) => event.preventDefault()} onMouseEnter={() => setActiveIndex(index)} onClick={() => runCommand(command)}
                  className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-control px-2 text-meta text-dtsc-ink", index === highlighted && "bg-dtsc-selected", command.disabled && "cursor-not-allowed opacity-50")}>
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{command.label}</span>{command.description ? <span className="block truncate text-caption text-dtsc-muted">{command.description}</span> : null}</span>
                  {command.active ? <Check aria-hidden="true" className="h-4 w-4 shrink-0 text-dtsc-muted" /> : null}
                </div>;
              })}
            </div>;
          }) : <p className="px-2 py-2 text-meta text-dtsc-muted">{t("commandsEmpty")}</p>}
        </div> : null}
        <textarea
          ref={textareaRef}
          data-assistant-composer-input
          role={commands?.length ? "combobox" : undefined}
          aria-multiline={commands?.length ? true : undefined}
          aria-autocomplete={commands?.length ? "list" : undefined}
          aria-expanded={commands?.length ? menuOpen : undefined}
          aria-controls={menuOpen ? listId : undefined}
          aria-activedescendant={menuOpen && matches.length ? `${listId}-${highlighted}` : undefined}
          aria-label={placeholder}
          aria-describedby={stopping ? "assistant-composer-stop-hint" : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (menuOpen && !event.nativeEvent.isComposing) {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                if (matches.length) setActiveIndex((highlighted + (event.key === "ArrowDown" ? 1 : matches.length - 1)) % matches.length);
                return;
              }
              if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); setDismissedFor(value); return; }
              if ((event.key === "Enter" && !event.shiftKey) || event.key === "Tab") {
                const command = matches[highlighted];
                if (command) { event.preventDefault(); runCommand(command); return; }
                if (event.key === "Enter") { event.preventDefault(); return; }
              }
            }
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className="block min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-body text-dtsc-ink outline-none placeholder:text-dtsc-muted disabled:cursor-not-allowed"
          style={{ maxHeight: COMPOSER_MAX_HEIGHT }}
        />
        <div className="flex min-w-0 items-center gap-1">
          <ActionMenu label={translate(lang, "enterpriseAiShell.composerTools")} align="left" items={menuItems}
            trigger={<Plus aria-hidden="true" className="h-5 w-5" />}
            triggerClassName="h-11 w-11 shrink-0 justify-center rounded-full border-0 bg-transparent px-0 text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink" />
          {onSettings ? <ActionMenu label={`${t("modelSettings")}${modelLabel ? " · " + modelLabel : ""}`} align="left"
            items={[{ key: "settings", label: t("modelSettings"), icon: Settings2, onSelect: onSettings }]}
            trigger={<><span className="max-w-24 truncate sm:max-w-40">{modelLabel || t("model")}</span><ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0" /></>}
            triggerClassName="shrink-0 gap-1 rounded-full border-0 bg-transparent px-2 text-meta font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink" /> : null}
          <div data-horizontal-rail data-assistant-context-chips aria-label={t("activeContexts")} className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {attachments?.items.map((item) => <ContextChip key={item.key} locale={lang} label={item.fileName} icon={assistantAttachmentIcon(item.kind, item.status === "uploading")} onRemove={() => attachments.onRemove(item.key)} removeDisabled={item.status === "uploading" || sending} className="max-w-56" />)}
            {activeChips.map((chip) => <ContextChip key={chip.key} locale={lang} label={chip.label} icon={<Check />} onRemove={chip.onClick} removeDisabled={chip.disabled} />)}
          </div>
          {canQueue ? (
            <Button type="submit" size="icon" variant="outline" data-assistant-queue-add className="h-11 w-11 shrink-0 rounded-full" aria-label={t("queueAdd")} title={t("queueAdd")}>
              <ListPlus aria-hidden="true" className="h-4 w-4" />
            </Button>
          ) : null}
          {stopping ? (
            <Button type="button" size="icon" variant="outline" onClick={onStop} className="h-11 w-11 shrink-0 rounded-full" aria-label={t("stop")} title={t("stop")}>
              <Square aria-hidden="true" className="h-4 w-4 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={disabled || sending || uploading || !value.trim()} className="h-11 w-11 shrink-0 rounded-full" aria-label={t("send")} title={t("send")}>
              {sending ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin motion-reduce:animate-none" /> : <Send aria-hidden="true" className="h-4 w-4" />}
            </Button>
          )}
        </div>
      </form>
      {attachments ? <input ref={fileInputRef} type="file" multiple hidden tabIndex={-1} accept={ASSISTANT_ATTACHMENT_ACCEPT} data-assistant-attachment-input aria-label={t("attach")}
        onChange={(event) => { const files = Array.from(event.currentTarget.files || []); event.currentTarget.value = ""; if (files.length) attachments.onFiles(files); }} /> : null}
      {attachments ? <p id={attachmentStatusId} role="status" aria-live="polite" data-assistant-attachment-status className={cn("mx-auto max-w-[45rem] px-3 text-center text-caption text-dtsc-muted [overflow-wrap:anywhere]", attachments.message ? "mt-1" : "sr-only")}>{attachments.message || ""}</p> : null}
      {stopping ? <p id="assistant-composer-stop-hint" className="sr-only">{t("stopHint")}</p> : null}
      {sending && showSendingStatus ? <p className="mx-auto mt-1 max-w-[45rem] text-center text-caption text-dtsc-muted">{t("responding")}…</p> : null}
      {helper ? <p className={cn("mx-auto mt-1 max-w-[45rem] px-3 text-center text-caption text-dtsc-muted [overflow-wrap:anywhere]", compact && "mt-0.5")}>{helper}</p> : null}
    </div>
  );
}

const AUTOMATIC_MODEL = "__automatic__";

/** Response styles and lengths, in words; the same lists in the settings and in the « + » and « / » menus. */
export function assistantStyleOptions(locale?: string | null) {
  const t = (key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);
  return [
    { value: "PROFESSIONAL", label: t("styleProfessional") },
    { value: "DIRECT", label: t("styleDirect") },
    { value: "DETAILED", label: t("styleDetailed") },
    { value: "EXECUTIVE", label: t("styleExecutive") },
  ];
}

export function assistantLengthOptions(locale?: string | null) {
  const t = (key: string) => translate(locale === "en" ? "en" : "fr", "aiHarness." + key);
  return [
    { value: "SHORT", label: t("lengthShort") },
    { value: "BALANCED", label: t("lengthBalanced") },
    { value: "DETAILED", label: t("lengthDetailed") },
  ];
}

/** A setting chosen in the shared selector of the design system, never in a native list. */
function AssistantSettingSelect({ label, value, options, onChange, disabled, hint }: {
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-1.5">
      <span id={id} className="text-meta font-semibold text-dtsc-ink">{label}</span>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger data-assistant-setting-select aria-labelledby={id} className="min-h-11 w-full min-w-0 max-w-full"><SelectValue /></SelectTrigger>
        <SelectContent className="max-w-[var(--radix-select-trigger-width)]">
          {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {hint ? <span className="text-caption text-dtsc-muted">{hint}</span> : null}
    </div>
  );
}

export function AssistantConversationSettingsDialog({
  open,
  onClose,
  title,
  preference,
  onChange,
  onSave,
  models,
  sourceOptions,
  sourceHelp,
  saving,
  locale = "fr",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  preference: AssistantPreferenceState;
  onChange: (next: AssistantPreferenceState) => void;
  onSave: () => void;
  models: Array<{ id: string; label: string; reasoning?: boolean }>;
  sourceHelp?: ReactNode;
  saving?: boolean;
  sourceOptions: Array<{ key: "useAccountProfile" | "useProfessionalProfile" | "usePersonalActivities" | "usePersonalMemory" | "usePersonalAgenda" | "useHistory" | "useConnectedApps" | "useCompanyContext" | "useKnowledge" | "useTools"; label: string; description: string; disabled?: boolean }>;
  locale?: string | null;
}) {
  const en = locale === "en";
  const selectedModel = models.find((model) => model.id === preference.modelOverride);
  const reasoningAvailable = !preference.modelOverride || Boolean(selectedModel?.reasoning);
  return (
    <Dialog open={open} title={title} description={en ? "These settings apply only to this conversation." : "Ces réglages s’appliquent uniquement à cette conversation."} onClose={onClose} className="max-h-[92dvh] max-w-2xl overflow-y-auto">
      <div className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <AssistantSettingSelect label={en ? "Model" : "Modèle"} value={preference.modelOverride || AUTOMATIC_MODEL}
            options={[{ value: AUTOMATIC_MODEL, label: en ? "Automatic / account default" : "Automatique / défaut du compte" }, ...models.map((model) => ({ value: model.id, label: model.label }))]}
            onChange={(next) => { const modelOverride = next === AUTOMATIC_MODEL ? null : next; const nextModel = models.find((model) => model.id === modelOverride); onChange({ ...preference, modelOverride, reasoningEffort: modelOverride && !nextModel?.reasoning ? "AUTO" : preference.reasoningEffort }); }} />
          <AssistantSettingSelect label={en ? "Response style" : "Style de réponse"} value={preference.responseStyle || "PROFESSIONAL"} options={assistantStyleOptions(locale)} onChange={(responseStyle) => onChange({ ...preference, responseStyle })} />
          <AssistantSettingSelect label={en ? "Response length" : "Longueur"} value={preference.responseLength || "BALANCED"} options={assistantLengthOptions(locale)} onChange={(responseLength) => onChange({ ...preference, responseLength })} />
          <AssistantSettingSelect label={en ? "Reasoning level" : "Niveau de raisonnement"} value={reasoningAvailable ? preference.reasoningEffort : "AUTO"} disabled={!reasoningAvailable}
            options={[{ value: "AUTO", label: en ? "Automatic" : "Automatique" }, { value: "LOW", label: en ? "Low" : "Faible" }, { value: "MEDIUM", label: en ? "Medium" : "Moyen" }, { value: "HIGH", label: en ? "High" : "Élevé" }]}
            onChange={(reasoningEffort) => onChange({ ...preference, reasoningEffort })}
            hint={reasoningAvailable ? (en ? "Controls effort without exposing private reasoning." : "Ajuste l’effort sans exposer le raisonnement interne.") : (en ? "This model does not support configurable reasoning." : "Ce modèle ne permet pas de régler le raisonnement.")} />
        </div>
        <div className="grid gap-2">
          <p className="text-meta font-semibold text-dtsc-muted">{en ? "Context and sources" : "Contexte et sources"}</p>
          {sourceHelp}
          {sourceOptions.map((option) => {
            const active = Boolean(preference[option.key]);
            return <button key={option.key} type="button" aria-pressed={active} disabled={option.disabled || saving} onClick={() => onChange({ ...preference, [option.key]: !active })} className={cn("flex min-w-0 max-w-full items-start gap-3 rounded-2xl border p-3 text-left transition [overflow-wrap:anywhere]", active ? "border-dtsc-ink bg-dtsc-selected" : "border-dtsc-border bg-dtsc-page", option.disabled && "cursor-not-allowed opacity-50")}><span className={cn("mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", active ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-border")}>{active ? <Check className="h-3 w-3" /> : null}</span><span><strong className="block text-sm text-dtsc-ink">{option.label}</strong><span className="mt-0.5 block text-caption text-dtsc-muted">{option.description}</span></span></button>;
          })}
        </div>
        <button type="button" onClick={() => window.location.assign("/ai/apps")} className="flex items-start gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-left transition hover:bg-dtsc-soft">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-dtsc-soft text-dtsc-muted"><PlugZap className="h-4 w-4" /></span>
          <span><strong className="block text-sm text-dtsc-ink">{en ? "Connected applications" : "Applications connectées"}</strong><span className="mt-0.5 block text-caption text-dtsc-muted">{en ? "See which MCP applications are certified and available for DTSC AI." : "Voir quelles applications MCP sont certifiées et disponibles pour l’IA DTSC."}</span></span>
        </button>
        <label className="grid gap-1.5 text-meta font-semibold text-dtsc-ink">{en ? "Conversation instructions" : "Instructions de conversation"}
          <textarea value={preference.customInstructions || ""} onChange={(event) => onChange({ ...preference, customInstructions: event.target.value })} maxLength={4000} rows={5} placeholder={en ? "Example: Always start with an executive summary…" : "Ex. : commence toujours par une synthèse exécutive…"} className="resize-y rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-sm font-medium leading-6 outline-none focus:border-dtsc-focus" />
          <span className="text-caption text-dtsc-muted">{en ? "These instructions never bypass DTSC permissions or safety rules." : "Ces instructions ne contournent jamais les permissions ni les règles de sécurité DTSC."}</span>
        </label>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>{en ? "Cancel" : "Annuler"}</Button><Button type="button" disabled={saving} onClick={onSave}>{en ? "Save" : "Enregistrer"}</Button></div>
      </div>
    </Dialog>
  );
}

/** A local stop/transport error is not a server cancellation receipt. This
 * control only reads canonical history; never sends or replays a turn. */
export function AssistantHistoryRecovery({ state, locale, busy, onRead }: {
  state: "uncertain" | "stopped" | "saved"; locale: string; busy: boolean; onRead: () => void;
}) {
  const t = (key: string) => translate(locale, "assistantRich." + key);
  const key = state === "saved" ? "historySaved" : state === "stopped" ? "historyStopped" : "historyUncertain";
  return <div data-assistant-history-recovery role="status" className="mx-3 mb-1 flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-meta text-dtsc-ink sm:mx-5">
    <span className="min-w-0 flex-1">{t(key)}</span>
    <Button type="button" variant="outline" size="sm" className="min-h-10 shrink-0" disabled={busy} onClick={onRead}>{t("historyRefresh")}</Button>
  </div>;
}

export type AssistantMessageVersion = { index: number; total: number; previousId: string | null; nextId: string | null };

/** « ‹ 2/3 › » between the versions of a message; the thread follows the version shown. */
export function AssistantVersionSwitcher({ locale, version, disabled, onSelect }: {
  locale: string;
  version?: AssistantMessageVersion | null;
  disabled?: boolean;
  onSelect: (messageId: string) => void;
}) {
  if (!version || version.total < 2) return null;
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const position = t("versionOf").replace("{index}", String(version.index)).replace("{total}", String(version.total));
  return <span data-assistant-version-switcher role="group" aria-label={t("versions")} className="inline-flex items-center">
    <AssistantMessageAction label={t("versionPrevious")} disabled={disabled || !version.previousId} onClick={() => { if (version.previousId) onSelect(version.previousId); }}><ChevronLeft aria-hidden="true" /></AssistantMessageAction>
    <span data-assistant-version-position aria-label={position} className="min-w-10 text-center text-caption font-semibold tabular-nums text-dtsc-muted">{version.index}/{version.total}</span>
    <AssistantMessageAction label={t("versionNext")} disabled={disabled || !version.nextId} onClick={() => { if (version.nextId) onSelect(version.nextId); }}><ChevronRight aria-hidden="true" /></AssistantMessageAction>
  </span>;
}

/** Edit a sent question in place. Sending creates its next version and a new answer; what followed stays in the previous version. */
export function AssistantInlineEdit({ locale, initialValue, busy, onCancel, onSubmit }: {
  locale: string;
  initialValue: string;
  busy?: boolean;
  onCancel: () => void;
  onSubmit: (value: string) => void;
}) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = inputRef.current;
    if (!node) return;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
  }, []);
  const trimmed = value.trim();
  const unchanged = trimmed === initialValue.trim();
  return <form data-assistant-inline-edit className="flex w-[min(36rem,calc(100vw-5rem))] max-w-full flex-col gap-2" onSubmit={(event) => { event.preventDefault(); if (trimmed && !unchanged && !busy) onSubmit(trimmed); }}>
    <textarea
      ref={inputRef}
      data-assistant-inline-edit-input
      aria-label={t("editLabel")}
      value={value}
      maxLength={8_000}
      rows={3}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Escape") { event.preventDefault(); onCancel(); return; }
        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); }
      }}
      className="min-h-24 w-full resize-y rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"
    />
    <p className="text-caption text-dtsc-muted">{t("editHint")}</p>
    <div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onCancel}>{t("editCancel")}</Button>
      <Button type="submit" size="sm" className="min-h-11" disabled={!trimmed || unchanged || busy}>{t("send")}</Button>
    </div>
  </form>;
}

/** The questions waiting for the current answer to end (lot 9 3/5). */
function QueuedQuestions({ locale, queue, sending }: { locale: "fr" | "en"; queue: NonNullable<Parameters<typeof AssistantComposer>[0]["queue"]>; sending: boolean }) {
  const t = (key: string) => translate(locale, "aiHarness." + key);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const titleId = useId();
  return (
    <section data-assistant-queue aria-labelledby={titleId} className="mx-auto mb-2 w-full max-w-[45rem] rounded-group border border-dtsc-border bg-dtsc-surface p-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2 px-1">
        <h2 id={titleId} className="text-meta font-semibold text-dtsc-ink">{t("queueTitle")}</h2>
        <p role="status" className="min-w-0 flex-1 text-meta text-dtsc-muted">{t(queue.paused ? "queuePaused" : "queueHint")}</p>
        {queue.paused && !sending ? <Button type="button" size="sm" className="min-h-11" data-assistant-queue-send-now onClick={queue.onSendNow}>{t("queueSendNow")}</Button> : null}
      </div>
      <ol className="mt-1 grid min-w-0 gap-1">
        {queue.items.map((item) => (
          <li key={item.id} data-assistant-queued className="min-w-0 rounded-control bg-dtsc-soft px-3 py-2">
            {editing?.id === item.id ? (
              <form className="grid min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); if (editing.content.trim()) { queue.onEdit(item.id, editing.content); setEditing(null); } }}>
                <label className="sr-only" htmlFor={`${titleId}-${item.id}`}>{t("queueEdit")}</label>
                <textarea id={`${titleId}-${item.id}`} value={editing.content} onChange={(event) => setEditing({ id: item.id, content: event.target.value })} rows={2} maxLength={10000}
                  className="min-h-11 w-full min-w-0 resize-y rounded-control border border-dtsc-border bg-dtsc-surface px-3 py-2 text-body text-dtsc-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => setEditing(null)}>{t("agentNoteCancel")}</Button>
                  <Button type="submit" size="sm" className="min-h-11" disabled={!editing.content.trim()}>{t("queueSave")}</Button>
                </div>
              </form>
            ) : (
              <div className="flex min-w-0 items-start gap-2">
                <p className="min-w-0 flex-1 whitespace-pre-wrap text-body text-dtsc-ink [overflow-wrap:anywhere]">{item.content}</p>
                <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0" data-assistant-queued-edit onClick={() => setEditing({ id: item.id, content: item.content })}>{t("queueEdit")}</Button>
                <Button type="button" variant="ghost" size="sm" className="min-h-11 shrink-0" data-assistant-queued-remove onClick={() => queue.onRemove(item.id)}>{t("queueRemove")}</Button>
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
