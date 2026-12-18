"use client";

import { ArrowLeft, ChevronRight, MoreHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ContextualBackButton } from "@/components/workspace/contextual-back-button";
import { ModuleRefreshButton } from "@/components/workspace/module-refresh-button";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export type ModuleWorkspaceDensity = "comfortable" | "compact";

export function ModuleWorkspace({
  children,
  className,
  density = "comfortable",
}: {
  children: ReactNode;
  className?: string;
  density?: ModuleWorkspaceDensity;
}) {
  return (
    <div
      data-module-workspace
      data-workspace-density={density}
      data-responsive-scope
      className={cn(
        "w-full min-w-0 max-w-full overflow-x-clip pb-[calc(1rem+env(safe-area-inset-bottom))]",
        density === "compact" ? "space-y-3 sm:space-y-4" : "space-y-6 sm:space-y-7",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ModuleHeader({
  eyebrow,
  title,
  description,
  count,
  primaryAction,
  secondaryActions,
  className,
  hideBack = false,
  compact = false,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  count?: ReactNode;
  primaryAction?: ReactNode;
  secondaryActions?: ReactNode;
  className?: string;
  hideBack?: boolean;
  compact?: boolean;
}) {
  const locale = useAppLocale();
  const copy = getExperienceCopy(locale).workspace;

  const moreRef = useRef<HTMLDetailsElement>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const disclosure = moreRef.current;
    if (!moreOpen || !disclosure) return;
    const details: HTMLDetailsElement = disclosure;
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !details.contains(event.target)) {
        details.open = false;
      }
    }
    function dismissWithEscape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || !details.open) return;
      event.preventDefault();
      details.open = false;
      details.querySelector("summary")?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("keydown", dismissWithEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("keydown", dismissWithEscape);
    };
  }, [moreOpen]);

  return (
    <header
      data-workspace-module-header
      data-dtsc-module-entry
      className={cn(
        compact ? "relative w-full min-w-0 max-w-full border-b border-dtsc-border py-2" : "relative w-full min-w-0 max-w-full rounded-2xl border border-dtsc-border bg-dtsc-surface px-3.5 py-3 shadow-[0_5px_20px_rgba(0,23,54,0.045)] sm:px-5 sm:py-4",
        className,
      )}
    >
      <div className={cn("flex min-w-0 max-w-full", compact ? "flex-row items-center justify-between gap-2" : "flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between lg:gap-4")}>
        <div className={cn("min-w-0 max-w-4xl", compact ? "flex-1" : "border-l-[3px] border-cyan-500 pl-3 lg:flex-[1_1_16rem]")}>
          {eyebrow ? (
            <div className="mb-0.5 text-[0.65rem] font-bold uppercase tracking-[0.09em] text-dtsc-muted sm:text-[0.7rem]">
              {eyebrow}
            </div>
          ) : null}
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
            <h1 className="min-w-0 break-words text-xl font-extrabold leading-tight tracking-[-0.02em] text-dtsc-ink sm:text-[1.45rem] lg:text-[1.55rem]">
              {title}
            </h1>
            {count !== undefined ? (
              <span className="max-w-full break-words rounded-lg border border-dtsc-border bg-dtsc-page px-2 py-0.5 text-xs font-semibold text-dtsc-muted">
                {count}
              </span>
            ) : null}
          </div>
          {description ? (
            <div className="mt-1 max-w-3xl break-words text-xs leading-5 text-dtsc-muted sm:text-sm sm:leading-5">
              {description}
            </div>
          ) : null}
        </div>
        <div data-responsive-actions={compact ? undefined : true} data-compact-header-actions={compact ? true : undefined} className={cn("items-center sm:relative lg:shrink-0 lg:justify-end", compact && "flex min-w-0 shrink-0 flex-nowrap gap-1 [&>*]:shrink-0")}>
          <div data-workspace-refresh-action className="min-w-0"><ModuleRefreshButton compact /></div>
          {secondaryActions ? (
            <>
              <div className="hidden min-w-0 sm:contents">{secondaryActions}</div>
              <details className="group w-11 min-w-0 sm:hidden" ref={moreRef} onToggle={(event) => setMoreOpen(event.currentTarget.open)} data-module-overflow>
                <summary
                  aria-label={copy.moreActions}
                  title={copy.moreActions}
                  className="dtsc-overflow-trigger w-11"
                >
                  <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                </summary>
                <div
                  data-module-overflow-panel
                  onClick={(event) => {
                    if (event.target instanceof Element && event.target.closest("a[href]") && moreRef.current) {
                      moreRef.current.open = false;
                    }
                  }}
                  className="absolute end-0 top-full z-40 mt-1 w-full min-w-0 max-w-72 rounded-2xl border border-dtsc-border bg-dtsc-surface p-2 shadow-[0_14px_40px_rgba(0,23,54,0.14)]"
                >
                  <div className="grid min-w-0 gap-2 [&>*]:w-full">{secondaryActions}</div>
                </div>
              </details>
            </>
          ) : null}
          {primaryAction ? <div data-workspace-primary-action className={cn("min-w-0", compact && "!w-auto")}>{primaryAction}</div> : null}
        </div>
      </div>
      {!hideBack ? <div data-workspace-back-action className="min-w-0"><ContextualBackButton /></div> : null}
    </header>
  );
}

export function ModuleToolbar({
  search,
  controls,
  activeFilters,
  summary,
  ariaLabel,
  className,
  density = "comfortable",
}: {
  search?: ReactNode;
  controls?: ReactNode;
  activeFilters?: ReactNode;
  summary?: ReactNode;
  ariaLabel?: string;
  className?: string;
  density?: ModuleWorkspaceDensity;
}) {
  const locale = useAppLocale();
  const resolvedAriaLabel = ariaLabel || translate(locale, "common.actions");

  return (
    <section
      data-workspace-toolbar
      data-workspace-density={density}
      className={cn(
        "w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-page/70",
        density === "compact" ? "p-2.5 sm:p-3" : "p-3.5 sm:p-4",
        className,
      )}
      aria-label={resolvedAriaLabel}
    >
      <div className="grid min-w-0 max-w-full grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(16rem,1fr)_minmax(0,auto)] lg:items-end">
        {search ? <div className="min-w-0 max-w-full">{search}</div> : null}
        {controls ? <div data-workspace-toolbar-controls className="min-w-0 max-w-full">{controls}</div> : null}
      </div>
      {activeFilters || summary ? (
        <div className="mt-3 flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2 border-t border-dtsc-border/80 pt-3 text-xs text-dtsc-muted">
          <div className="min-w-0 max-w-full">{activeFilters}</div>
          <div className="max-w-full break-words font-black text-dtsc-ink/80">{summary}</div>
        </div>
      ) : null}
    </section>
  );
}

export function ModuleContent({
  children,
  className,
  density = "comfortable",
}: {
  children: ReactNode;
  className?: string;
  density?: ModuleWorkspaceDensity;
}) {
  return (
    <div
      data-module-content
      data-workspace-density={density}
      className={cn(
        "w-full min-w-0 max-w-full overflow-x-clip",
        density === "compact" ? "space-y-4 sm:space-y-5" : "space-y-6 sm:space-y-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ModuleSection({
  id,
  title,
  description,
  count,
  action,
  children,
  className,
  defaultOpen = false,
  density = "comfortable",
  presentation = "workspace",
  hideHeading = false,
}: {
  id?: string;
  title: ReactNode;
  description?: ReactNode;
  count?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  defaultOpen?: boolean;
  density?: ModuleWorkspaceDensity;
  presentation?: "workspace" | "inline";
  hideHeading?: boolean;
}) {
  const locale = useAppLocale();
  const copy = getExperienceCopy(locale).workspace;
  const titleId = useId();
  const [open, setOpen] = useState(defaultOpen);
  const sectionRef = useRef<HTMLElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!id || presentation !== "workspace") return;
    const syncFromHash = () => {
      const target = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (target === id) setOpen(true);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, [id, presentation]);

  useEffect(() => {
    if (!open || presentation !== "workspace") return;
    const openerHandle = openerRef;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const frame = window.requestAnimationFrame(() => {
      const section = sectionRef.current;
      const active = document.activeElement;
      // Do not steal focus from an already engaged control or its portalled menu.
      if (section && isTopmostModal(section) && !section.contains(active) && !active?.closest('[role="menu"]')) {
        section.querySelector<HTMLButtonElement>("[data-workspace-section-back]")?.focus({ preventScroll: true });
      }
    });
    const handleKeyDown = (event: KeyboardEvent) => {
      const section = sectionRef.current;
      if (!section || !isTopmostModal(section)) return;
      if (document.activeElement?.closest('[role="menu"]')) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        if (id && decodeURIComponent(window.location.hash.replace(/^#/, "")) === id) {
          window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
        }
      } else if (event.key === "Tab") {
        containModalTab(event, section);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      window.cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
      window.requestAnimationFrame(() => {
        const target = openerHandle.current?.isConnected ? openerHandle.current : previouslyFocused;
        if (target?.isConnected) target.focus({ preventScroll: true });
      });
    };
  }, [id, open, presentation]);

  function openWorkspace() {
    setOpen(true);
    if (id) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${encodeURIComponent(id)}`);
  }

  function closeWorkspace() {
    setOpen(false);
    if (id && decodeURIComponent(window.location.hash.replace(/^#/, "")) === id) {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}`);
    }
  }

  if (presentation === "inline") {
    return (
      <section
        id={id}
        data-workspace-section
        data-workspace-density={density}
        data-workspace-section-inline
        aria-labelledby={titleId}
        className={cn("w-full min-w-0 max-w-full scroll-mt-24 rounded-2xl border border-dtsc-border bg-dtsc-surface/72 p-3 sm:p-4", className)}
      >
        <div data-workspace-section-header className={cn("mb-3 flex min-w-0 flex-wrap items-start justify-between gap-2 border-l-[3px] border-cyan-500 pl-3.5", hideHeading && "sr-only")}>
          <div className="min-w-0">
            <h2 id={titleId} className="min-w-0 break-words text-lg font-black tracking-[-0.015em] text-dtsc-ink">{title}</h2>
            {description ? <div className="mt-1 break-words text-sm text-dtsc-muted">{description}</div> : null}
          </div>
          {count !== undefined ? <span className="shrink-0 rounded-full bg-dtsc-soft px-2 py-0.5 text-xs font-black text-dtsc-blue">{count}</span> : null}
          {action ? <div data-responsive-actions>{action}</div> : null}
        </div>
        <div data-workspace-section-body className="w-full min-w-0 max-w-full">{children}</div>
      </section>
    );
  }

  if (open) {
    return (
      <section
        ref={sectionRef}
        id={id}
        data-workspace-section
        data-workspace-density={density}
        data-workspace-section-open="true"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn("fixed inset-0 z-[80] flex min-w-0 max-w-full flex-col overflow-y-auto bg-dtsc-page", className)}
      >
        <div data-workspace-section-return-dock className="sticky bottom-0 z-20 order-last shrink-0 border-t border-dtsc-border bg-dtsc-surface px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))] shadow-sm sm:px-6 lg:top-0 lg:bottom-auto lg:order-first lg:border-t-0 lg:border-b lg:px-8 lg:py-2.5">
          <div className="mx-auto flex w-full min-w-0 max-w-[1600px] flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
            <button type="button" data-workspace-section-back onClick={closeWorkspace} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-page px-3 text-sm font-black text-dtsc-blue transition hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 active:translate-y-px">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              {copy.backToModule}
            </button>
            {action ? <div data-responsive-actions>{action}</div> : null}
          </div>
        </div>
        <div className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 pb-8 pt-[calc(1rem+env(safe-area-inset-top,0px))] sm:px-6 lg:px-8 lg:pt-5">
          <div data-workspace-section-header className="mb-6 min-w-0 border-l-[3px] border-cyan-500 pl-4">
            <div className="flex min-w-0 flex-wrap items-baseline gap-2.5 sm:flex-nowrap">
              <h2 id={titleId} className="min-w-0 break-words text-xl font-black tracking-[-0.02em] text-dtsc-ink sm:text-2xl">{title}</h2>
              {count !== undefined ? <span className="shrink-0 rounded-full bg-dtsc-soft px-2.5 py-1 text-xs font-black text-dtsc-blue">{count}</span> : null}
            </div>
            {description ? <div className="mt-2 max-w-4xl break-words text-sm leading-6 text-dtsc-muted sm:text-[0.95rem] sm:leading-7">{description}</div> : null}
          </div>
          <div data-workspace-section-body className="w-full min-w-0 max-w-full overflow-x-clip">{children}</div>
        </div>
      </section>
    );
  }

  return (
    <section
      id={id}
      data-workspace-section
      data-workspace-density={density}
      data-workspace-section-open="false"
      aria-labelledby={titleId}
      className={cn("w-full min-w-0 max-w-full scroll-mt-24 overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-surface/72", className)}
    >
      <button
        ref={openerRef}
        type="button"
        onClick={openWorkspace}
        aria-expanded="false"
        data-workspace-section-header
        className={cn(
          "group flex min-h-11 w-full min-w-0 max-w-full flex-wrap items-center justify-between text-left transition hover:bg-dtsc-soft/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 sm:flex-nowrap",
          density === "compact" ? "gap-2 px-3 py-3 sm:px-4 sm:py-3" : "gap-4 px-4 py-4 sm:px-5 sm:py-5",
        )}
      >
        <span className="min-w-0 flex-1 border-l-[3px] border-cyan-500 pl-3.5 sm:pl-4">
          <span className="flex min-w-0 max-w-full flex-wrap items-baseline gap-2.5 sm:flex-nowrap">
            <span id={titleId} className="min-w-0 break-words text-lg font-black tracking-[-0.015em] text-dtsc-ink sm:text-xl">{title}</span>
            {count !== undefined ? <span className="shrink-0 rounded-full bg-dtsc-soft px-2 py-0.5 text-[0.68rem] font-black leading-5 text-dtsc-blue sm:text-xs">{count}</span> : null}
          </span>
          {description ? <span className="mt-1.5 block max-w-4xl break-words text-sm leading-6 text-dtsc-muted">{description}</span> : null}
        </span>
        <span className="flex shrink-0 items-center gap-2 text-xs font-black text-dtsc-blue">
          <span className="hidden sm:inline">{copy.openSection}</span>
          <ChevronRight className="h-5 w-5 transition group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
      </button>
    </section>
  );
}
