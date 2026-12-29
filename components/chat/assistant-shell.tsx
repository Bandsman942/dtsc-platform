"use client";

import { FolderKanban, Pin, Plus, Search, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AssistantThreadBackButton } from "@/components/chat/assistant-thread-back-button";
import { Button } from "@/components/ui/button";
import { FilterChip, FilterRail, ViewSwitch } from "@/components/workspace/view-switch";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Design 3.0, AI harness 1/3 (#1463): one shell for the general and the enterprise assistant.
 * Rail on the left (a sheet on a phone), thread in the centre. The enterprise assistant only adds
 * its sections and its company mark; neither harness draws its own frame.
 */

export type AssistantRailFilter = "ALL" | "PINNED" | "ARCHIVED";

const subscribeToHydration = () => () => {};
const t = (locale: string, key: string) => translate(locale, `aiHarness.${key}`);

export function AssistantShell({
  locale,
  rail,
  railOpen,
  onRailClose,
  railLabel,
  railHidden = false,
  className,
  children,
}: {
  locale: string;
  rail: ReactNode;
  /** The phone sheet. On a computer the rail is always beside the thread. */
  railOpen: boolean;
  onRailClose: () => void;
  railLabel?: string;
  /** The person folded the rail away on a computer. */
  railHidden?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const label = railLabel || t(locale, "conversations");

  useEffect(() => {
    if (!railOpen || !hydrated) return;
    const mobile = window.matchMedia("(max-width: 1023px)");
    let opener: HTMLElement | null = null;
    function focusSheet() {
      const sheet = sheetRef.current;
      if (!mobile.matches || !sheet || sheet.contains(document.activeElement)) return;
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      closeRef.current?.focus({ preventScroll: true });
    }
    function onKey(event: KeyboardEvent) {
      const sheet = sheetRef.current;
      if (!mobile.matches || !sheet || !isTopmostModal(sheet) || event.defaultPrevented || document.activeElement?.closest('[role="menu"]')) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onRailClose();
      } else if (event.key === "Tab") containModalTab(event, sheet);
    }
    focusSheet();
    mobile.addEventListener("change", focusSheet);
    document.addEventListener("keydown", onKey);
    return () => {
      mobile.removeEventListener("change", focusSheet);
      document.removeEventListener("keydown", onKey);
      if (opener?.isConnected && document.activeElement === document.body) opener.focus({ preventScroll: true });
    };
  }, [railOpen, hydrated, onRailClose]);

  return (
    <div
      data-ai-conversation-design2
      data-assistant-shell
      className={cn(
        "relative grid h-full min-h-0 min-w-0 max-w-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] overflow-hidden bg-dtsc-page",
        !railHidden && "lg:grid-cols-[17.5rem_minmax(0,1fr)]",
        className,
      )}
    >
      {!railHidden ? <aside data-assistant-history-pane aria-label={label} className="hidden min-h-0 min-w-0 overflow-hidden border-r border-dtsc-border bg-dtsc-surface lg:flex lg:flex-col">{rail}</aside> : null}
      {/* Same layer as Dialog: above the floating action hub, which the enterprise page moves to the top right. */}
      {railOpen && hydrated ? createPortal(
        <div ref={sheetRef} role="dialog" aria-modal="true" aria-label={label} data-chat-mobile-history data-assistant-rail-sheet
          className="fixed inset-0 z-[1000] flex h-dvh min-h-0 flex-col bg-dtsc-surface pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] lg:hidden">
          <div className="flex min-h-14 shrink-0 items-center justify-between gap-2 border-b border-dtsc-border px-3">
            <h2 className="min-w-0 truncate text-heading text-dtsc-ink">{label}</h2>
            <Button ref={closeRef} type="button" size="icon" variant="ghost" className="min-h-11 min-w-11 rounded-control" onClick={onRailClose} aria-label={t(locale, "closeConversations")}><X className="h-5 w-5" aria-hidden="true" /></Button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{rail}</div>
        </div>,
        document.body,
      ) : null}
      {children}
    </div>
  );
}

/** New conversation, search, filters, then the grouped list. `identity` and `sections` belong to the enterprise assistant. */
export function ConversationRail({
  locale,
  identity,
  sections,
  onNew,
  newDisabled,
  query,
  onQuery,
  filter,
  onFilter,
  status,
  footer,
  children,
}: {
  locale: string;
  identity?: ReactNode;
  sections?: ReactNode;
  onNew: () => void;
  newDisabled?: boolean;
  query: string;
  onQuery: (value: string) => void;
  filter: AssistantRailFilter;
  onFilter: (value: AssistantRailFilter) => void;
  /** Loading, error or empty list, under the groups. */
  status?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const filters: Array<[AssistantRailFilter, string]> = [["ALL", t(locale, "all")], ["PINNED", t(locale, "pinned")], ["ARCHIVED", t(locale, "archived")]];
  return (
    <div data-assistant-rail className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-dtsc-surface">
      <div data-assistant-rail-scroll className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y">
        <div className="space-y-3 px-3 pb-2 pt-3">
          {identity}
          <Button type="button" className="min-h-11 w-full justify-start gap-2" onClick={onNew} disabled={newDisabled}><Plus className="h-4 w-4" aria-hidden="true" />{t(locale, "newConversation")}</Button>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dtsc-muted" aria-hidden="true" />
            <input value={query} onChange={(event) => onQuery(event.target.value)} maxLength={160} aria-label={t(locale, "searchLabel")} placeholder={t(locale, "searchPlaceholder")}
              className="h-11 w-full rounded-control border border-input bg-dtsc-surface pl-9 pr-3 text-body text-dtsc-ink outline-none placeholder:text-dtsc-muted focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
          </div>
          {sections ? <nav aria-label={t(locale, "sections")} className="grid gap-0.5">{sections}</nav> : null}
          <FilterRail label={t(locale, "filters")} inPage>
            {filters.map(([key, label]) => <FilterChip key={key} active={filter === key} onSelect={() => onFilter(key)}>{label}</FilterChip>)}
          </FilterRail>
        </div>
        <div data-assistant-rail-list className="min-w-0 px-2 pb-3">
          {children}
          {status}
        </div>
      </div>
      {footer ? <div data-assistant-rail-footer className="shrink-0 border-t border-dtsc-border bg-dtsc-surface px-2 py-1.5">{footer}</div> : null}
    </div>
  );
}

/** A project or a day. The title is a label, not a heading shouted in capitals. */
export function ConversationRailGroup({ label, project = false, actions, children }: { label: string; project?: boolean; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="mb-3 min-w-0">
      <div className="flex min-h-11 min-w-0 items-center justify-between gap-1 px-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-meta font-semibold text-dtsc-muted">{project ? <FolderKanban className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}<span className="truncate">{label}</span></h3>
        {actions}
      </div>
      <div className="grid gap-0.5">{children}</div>
    </section>
  );
}

/** One conversation. The open one is marked with the selection role, never with an accent. */
export function ConversationRailRow({ locale, id, title, meta, active, pinned, onOpen, actions }: { locale: string; id: string; title: string; meta?: ReactNode; active: boolean; pinned?: boolean; onOpen: () => void; actions?: ReactNode }) {
  return (
    <div data-conversation-id={id} className={cn("group flex min-w-0 items-center gap-1 rounded-control transition-colors", active ? "bg-dtsc-selected" : "hover:bg-dtsc-soft")}>
      <button type="button" aria-current={active ? "page" : undefined} onClick={onOpen}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-control px-2.5 py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className={cn("min-w-0 truncate text-body text-dtsc-ink", active ? "font-semibold" : "font-medium")}>{title.trim() || t(locale, "untitled")}</span>
            {pinned ? <Pin className="h-3.5 w-3.5 shrink-0 text-dtsc-muted" aria-label={t(locale, "pinnedOne")} /> : null}
          </span>
          {meta ? <span className="mt-0.5 block truncate text-caption text-dtsc-muted">{meta}</span> : null}
        </span>
      </button>
      {actions}
    </div>
  );
}

/** A section of the enterprise assistant (Chat, Sources, History, Usage, Settings), drawn like a rail row. */
export function AssistantRailSection({ label, icon: Icon, active, onSelect }: { label: string; icon: LucideIcon; active: boolean; onSelect: () => void }) {
  return (
    <button type="button" aria-current={active ? "page" : undefined} onClick={onSelect}
      className={cn("flex min-h-11 w-full min-w-0 items-center gap-2 rounded-control px-3 text-left text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus",
        active ? "bg-dtsc-selected font-semibold text-dtsc-ink" : "font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink")}>
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{label}</span>
    </button>
  );
}

/** Title of the open conversation, its return on a phone, its actions, and the mode switch under it. */
export function ThreadHeader({
  locale,
  onBack,
  title,
  subtitle,
  onTitle,
  actions,
  toolbar,
  className,
  ...attributes
}: {
  locale: string;
  onBack?: () => void;
  title: string;
  subtitle?: ReactNode;
  onTitle?: () => void;
  actions?: ReactNode;
  toolbar?: ReactNode;
  className?: string;
} & { [key: `data-${string}`]: string | boolean | undefined }) {
  const heading = <><span className="block truncate text-heading text-dtsc-ink">{title}</span>{subtitle ? <span className="block truncate text-meta text-dtsc-muted">{subtitle}</span> : null}</>;
  return (
    <header {...attributes} data-assistant-thread-header className={cn("shrink-0 border-b border-dtsc-border bg-dtsc-surface", className)}>
      <div className="flex min-h-14 min-w-0 items-center gap-2 px-2.5 sm:px-4">
        {onBack ? <AssistantThreadBackButton onBack={onBack} locale={locale} /> : null}
        {onTitle
          ? <button type="button" onClick={onTitle} className="min-h-11 min-w-0 flex-1 rounded-control px-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{heading}</button>
          : <div className="min-w-0 flex-1 px-1">{heading}</div>}
        {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
      </div>
      {toolbar}
    </header>
  );
}

/** Discussion or Agent: two panes of one conversation. */
export function AssistantModeSwitch({ locale, mode, onMode, disabled, agentDisabled, agentActive }: { locale: string; mode: "chat" | "agent"; onMode: (mode: "chat" | "agent") => void; disabled?: boolean; agentDisabled?: boolean; agentActive?: boolean }) {
  return (
    <ViewSwitch label={t(locale, "mode")} className="w-auto shrink-0 sm:w-fit" items={[
      { label: t(locale, "chat"), active: mode === "chat", disabled, onSelect: () => onMode("chat") },
      { label: agentActive ? `${t(locale, "agent")} · ${t(locale, "agentActive")}` : t(locale, "agent"), active: mode === "agent", disabled: disabled || agentDisabled, onSelect: () => onMode("agent") },
    ]} />
  );
}

/** Today's personal message counter, as a line of the rail rather than a tiny caption. */
export function AssistantDailyCount({ locale, count, limit }: { locale: string; count: number; limit: number }) {
  return <p className="px-2 pt-1 text-caption text-dtsc-muted">{t(locale, "messagesToday").replace("{count}", String(count)).replace("{limit}", String(limit))}</p>;
}
