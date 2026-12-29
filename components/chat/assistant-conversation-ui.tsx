"use client";

import { Bot, Check, ChevronDown, FileSearch, Loader2, Pencil, PlugZap, Send, Settings2, Sparkles, Square } from "lucide-react";
import { cloneElement, isValidElement, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AssistantResponseBody } from "@/components/chat/assistant-rich-content";
import { ASSISTANT_LINK_STYLES, resolveAssistantModuleDeeplinks } from "@/components/chat/assistant-markdown";
import { Button } from "@/components/ui/button";
import { ActionMenu } from "@/components/ui/action-menu";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/workspace/empty-state";
import { cn } from "@/lib/utils";
import { translate } from "@/lib/i18n";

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
}: {
  role: "user" | "assistant" | "system";
  author?: string;
  meta?: string;
  children: ReactNode;
  actions?: ReactNode;
  below?: ReactNode;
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

  if (role === "system") {
    return <div className="mx-auto max-w-3xl px-4 py-2 text-center text-xs font-semibold text-dtsc-muted">{children}</div>;
  }
  if (role === "user") {
    return (
      <div className="mx-auto flex w-full max-w-3xl justify-end px-3 sm:px-5">
        <div className="group max-w-[88%] sm:max-w-[78%]">
          <div className="rounded-[1.45rem] rounded-br-md bg-[#002b5b] px-4 py-3 text-sm leading-7 text-white shadow-sm">{children}</div>
          <div className="mt-1 flex items-center justify-end gap-2 px-1 text-[0.68rem] font-semibold text-dtsc-muted">
            {meta ? <span>{meta}</span> : null}
            {actions}
          </div>
        </div>
      </div>
    );
  }
  return (
    <article className="group mx-auto w-full max-w-3xl px-3 py-2 sm:px-5 sm:py-3">
      <div className="flex items-center gap-2 text-xs font-black text-dtsc-ink">
        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-dtsc-accent text-dtsc-accent-text"><Bot className="h-4 w-4" /></span>
        <span>{author || "Assistant"}</span>
        {meta ? <span className="font-semibold text-dtsc-muted">· {meta}</span> : null}
      </div>
      <div className={cn("dtsc-assistant-markdown mt-2 min-w-0 text-[0.96rem] leading-7 text-dtsc-ink", ASSISTANT_LINK_STYLES)}>{resolvedChildren}</div>
      {below ? <div className="mt-3">{below}</div> : null}
      {actions ? <div className="mt-2 flex min-h-8 flex-wrap items-center gap-1 opacity-80 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">{actions}</div> : null}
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

export function AssistantComposer({
  value,
  onChange,
  onSubmit,
  placeholder,
  disabled,
  sending,
  showSendingStatus = true,
  contextChips,
  modelLabel,
  onSettings,
  helper,
  onStop,
  locale = "fr",
  compact = false,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  placeholder: string;
  disabled?: boolean;
  sending?: boolean;
  showSendingStatus?: boolean;
  contextChips?: Array<{ key: string; label: string; active: boolean; disabled?: boolean; onClick: () => void }>;
  modelLabel?: string;
  onSettings?: () => void;
  helper?: string;
  onStop?: () => void;
  locale?: string | null;
  compact?: boolean;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = textareaRef.current;
    if (!node) return;
    const resize = () => {
      node.style.height = "auto";
      const height = node.scrollHeight;
      node.style.height = Math.min(height, 160) + "px";
      node.style.overflowY = height > 160 ? "auto" : "hidden";
    };
    resize();
    let width = node.clientWidth;
    const observer = new ResizeObserver(() => { if (width !== node.clientWidth) { width = node.clientWidth; resize(); } });
    observer.observe(node);
    return () => observer.disconnect();
  }, [value]);
  return (
    <div data-assistant-composer-root data-compact={compact ? "true" : undefined} className={cn("shrink-0 bg-gradient-to-t from-dtsc-surface via-dtsc-surface to-transparent px-2 pb-[calc(0.55rem+env(safe-area-inset-bottom))] pt-2 sm:px-4 sm:pb-4", compact && "border-t border-dtsc-border bg-dtsc-surface pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:pb-2")}>
      <form onSubmit={onSubmit} className="mx-auto w-full max-w-3xl rounded-[1.65rem] border border-dtsc-border bg-dtsc-surface p-2 shadow-[0_12px_42px_rgba(0,23,54,0.12)]">
        <textarea
          ref={textareaRef}
          data-assistant-composer-input
          aria-label={placeholder}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          rows={1}
          className={cn("block max-h-40 min-h-12 w-full resize-none bg-transparent px-3 py-2 text-[0.96rem] leading-6 text-dtsc-ink outline-none placeholder:text-dtsc-muted", compact && "min-h-10 py-1.5")}
        />
        <div className="flex min-w-0 items-center gap-1.5 px-1 pb-1">
          {compact ? <div className="flex min-w-0 flex-1 items-center gap-1.5 lg:hidden"><ActionMenu label={translate(locale === "en" ? "en" : "fr", "enterpriseAiShell.composerTools")} align="left" items={(contextChips || []).map(chip => ({ key: chip.key, label: chip.label + (chip.active ? " ✓" : ""), icon: chip.active ? Check : FileSearch, disabled: chip.disabled, onSelect: chip.onClick }))} /><span className="min-w-0 flex-1 truncate text-xs text-dtsc-muted">{modelLabel}</span></div> : null}
          <div data-horizontal-rail className={cn("flex min-w-0 flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", compact && "hidden lg:flex")}>
            {contextChips?.map((chip) => (
              <button key={chip.key} type="button" disabled={chip.disabled} onClick={chip.onClick} className={cn("inline-flex h-8 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[0.7rem] font-black transition", chip.active ? "border-transparent bg-dtsc-selected text-dtsc-ink" : "border-dtsc-border bg-dtsc-page text-dtsc-muted", chip.disabled && "cursor-not-allowed opacity-45")}>
                {chip.active ? <Check className="h-3 w-3" /> : <FileSearch className="h-3 w-3" />}{chip.label}
              </button>
            ))}
            {modelLabel ? <button type="button" onClick={onSettings} className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-dtsc-border bg-dtsc-page px-2.5 text-[0.7rem] font-black text-dtsc-muted"><span className="max-w-28 truncate">{modelLabel}</span><ChevronDown className="h-3 w-3" /></button> : null}
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={() => window.location.assign("/ai/apps")} className="h-9 w-9 shrink-0 rounded-full" aria-label="Applications connectées" title="Applications connectées"><PlugZap className="h-4 w-4" /></Button>
          {onSettings ? <Button type="button" variant="ghost" size="icon" onClick={onSettings} className="h-9 w-9 shrink-0 rounded-full" aria-label="Assistant settings"><Settings2 className="h-4 w-4" /></Button> : null}
          {sending && onStop ? (
            <Button type="button" size="icon" variant="outline" onClick={onStop} className="h-10 w-10 shrink-0 rounded-full" aria-label={locale === "en" ? "Stop response" : "Arrêter la réponse"} title={locale === "en" ? "Stop response" : "Arrêter la réponse"}>
              <Square className="h-4 w-4 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" disabled={disabled || sending || !value.trim()} className="h-10 w-10 shrink-0 rounded-full" aria-label={locale === "en" ? "Send" : "Envoyer"}>
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          )}
        </div>
      </form>
      {sending && showSendingStatus ? <p role="status" className="mx-auto mt-1 max-w-3xl text-center text-xs text-dtsc-muted">{locale === "en" ? "Receiving response…" : "Réponse en cours…"}</p> : null}
      {helper ? <p className={cn("mx-auto mt-1.5 max-w-3xl px-3 text-center text-[0.65rem] font-semibold text-dtsc-muted", compact && "mt-0.5 leading-tight break-words")}>{helper}</p> : null}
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
          <label className="grid gap-1.5 text-sm font-black text-dtsc-ink">{en ? "Model" : "Modèle"}
            <select value={preference.modelOverride || ""} onChange={(event) => { const modelOverride = event.target.value || null; const nextModel = models.find((model) => model.id === modelOverride); onChange({ ...preference, modelOverride, reasoningEffort: modelOverride && !nextModel?.reasoning ? "AUTO" : preference.reasoningEffort }); }} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold">
              <option value="">{en ? "Automatic / account default" : "Automatique / défaut du compte"}</option>
              {models.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-black text-dtsc-ink">{en ? "Response style" : "Style de réponse"}
            <select value={preference.responseStyle || "PROFESSIONAL"} onChange={(event) => onChange({ ...preference, responseStyle: event.target.value })} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold">
              <option value="PROFESSIONAL">{en ? "Professional" : "Professionnel"}</option><option value="DIRECT">{en ? "Direct" : "Direct"}</option><option value="DETAILED">{en ? "Pedagogical" : "Pédagogique"}</option><option value="EXECUTIVE">Executive</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-black text-dtsc-ink">{en ? "Response length" : "Longueur"}
            <select value={preference.responseLength || "BALANCED"} onChange={(event) => onChange({ ...preference, responseLength: event.target.value })} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold">
              <option value="SHORT">{en ? "Short" : "Courte"}</option><option value="BALANCED">{en ? "Balanced" : "Équilibrée"}</option><option value="DETAILED">{en ? "Detailed" : "Détaillée"}</option>
            </select>
          </label>
          <label className="grid gap-1.5 text-sm font-black text-dtsc-ink">{en ? "Reasoning level" : "Niveau de raisonnement"}
            <select value={reasoningAvailable ? preference.reasoningEffort : "AUTO"} disabled={!reasoningAvailable} onChange={(event) => onChange({ ...preference, reasoningEffort: event.target.value })} className="h-11 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-semibold disabled:opacity-50">
              <option value="AUTO">{en ? "Automatic" : "Automatique"}</option><option value="LOW">{en ? "Low" : "Faible"}</option><option value="MEDIUM">{en ? "Medium" : "Moyen"}</option><option value="HIGH">{en ? "High" : "Élevé"}</option>
            </select>
            <span className="text-xs font-semibold text-dtsc-muted">{reasoningAvailable ? (en ? "Controls effort without exposing private reasoning." : "Ajuste l’effort sans exposer le raisonnement interne.") : (en ? "This model does not support configurable reasoning." : "Ce modèle ne permet pas de régler le raisonnement.")}</span>
          </label>
        </div>
        <div className="grid gap-2">
          <p className="text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">{en ? "Context and sources" : "Contexte et sources"}</p>
          {sourceHelp}
          {sourceOptions.map((option) => {
            const active = Boolean(preference[option.key]);
            return <button key={option.key} type="button" aria-pressed={active} disabled={option.disabled || saving} onClick={() => onChange({ ...preference, [option.key]: !active })} className={cn("flex min-w-0 max-w-full items-start gap-3 rounded-2xl border p-3 text-left transition [overflow-wrap:anywhere]", active ? "border-dtsc-ink bg-dtsc-selected" : "border-dtsc-border bg-dtsc-page", option.disabled && "cursor-not-allowed opacity-50")}><span className={cn("mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border", active ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-border")}>{active ? <Check className="h-3 w-3" /> : null}</span><span><strong className="block text-sm text-dtsc-ink">{option.label}</strong><span className="mt-0.5 block text-xs leading-5 text-dtsc-muted">{option.description}</span></span></button>;
          })}
        </div>
        <button type="button" onClick={() => window.location.assign("/ai/apps")} className="flex items-start gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-left transition hover:bg-dtsc-soft">
          <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-dtsc-soft text-dtsc-muted"><PlugZap className="h-4 w-4" /></span>
          <span><strong className="block text-sm text-dtsc-ink">{en ? "Connected applications" : "Applications connectées"}</strong><span className="mt-0.5 block text-xs leading-5 text-dtsc-muted">{en ? "See which MCP applications are certified and available for DTSC AI." : "Voir quelles applications MCP sont certifiées et disponibles pour l’IA DTSC."}</span></span>
        </button>
        <label className="grid gap-1.5 text-sm font-black text-dtsc-ink">{en ? "Conversation instructions" : "Instructions de conversation"}
          <textarea value={preference.customInstructions || ""} onChange={(event) => onChange({ ...preference, customInstructions: event.target.value })} maxLength={4000} rows={5} placeholder={en ? "Example: Always start with an executive summary…" : "Ex. : commence toujours par une synthèse exécutive…"} className="resize-y rounded-2xl border border-dtsc-border bg-dtsc-page p-3 text-sm font-medium leading-6 outline-none focus:border-dtsc-focus" />
          <span className="text-xs font-semibold text-dtsc-muted">{en ? "These instructions never bypass DTSC permissions or safety rules." : "Ces instructions ne contournent jamais les permissions ni les règles de sécurité DTSC."}</span>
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
  return <div data-assistant-history-recovery role="status" className="mx-3 mb-1 flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-2 rounded-lg border border-dtsc-border bg-dtsc-surface px-3 py-2 text-xs text-dtsc-ink sm:mx-5">
    <span className="min-w-0 flex-1">{t(key)}</span>
    <Button type="button" variant="outline" size="sm" className="min-h-10 shrink-0" disabled={busy} onClick={onRead}>{t("historyRefresh")}</Button>
  </div>;
}

/** Reuse an existing question as a new editable draft. It never alters
 * historical messages, executes a turn or overwrites a different draft. */
export function AssistantReusePrompt({ locale, disabled, onReuse }: { locale: string; disabled: boolean; onReuse: () => void }) {
  const label = translate(locale, "assistantRich.reusePrompt");
  return <button data-assistant-reuse-prompt type="button" aria-label={label} title={label} disabled={disabled} onClick={onReuse} className="inline-flex min-h-9 items-center gap-1 rounded-md px-2 text-xs font-semibold text-dtsc-muted hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2 disabled:opacity-50"><Pencil aria-hidden="true" className="h-3.5 w-3.5" /><span>{label}</span></button>;
}
