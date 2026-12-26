"use client";

import { EmptyState } from "@/components/workspace/empty-state";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUpRight, Layers3, SlidersHorizontal } from "lucide-react";
import { InternalFullScreenSurface } from "@/components/admin/internal-full-screen-surface";
import { ListControls } from "@/components/ui/list-controls";
import { useSmartList } from "@/lib/hooks/use-smart-list";
import { isTopmostModal } from "@/lib/client-focus-management";
import { translateInternalAdmin, type InternalAdminKey } from "@/lib/i18n";

type Section = { id: string; title: string; content: ReactNode };
type SectionGroup = "approval" | "finance" | "overview" | "operations";

function groupOf(id: string): SectionGroup {
  if (id.includes("approvals")) return "approval";
  if (["payroll", "invoices", "treasury"].includes(id)) return "finance";
  if (id.includes("executive") || id.includes("overview")) return "overview";
  return "operations";
}

const groups: Array<{ value: SectionGroup; translationKey: InternalAdminKey }> = [
  { value: "approval", translationKey: "approvals" },
  { value: "finance", translationKey: "financeHr" },
  { value: "overview", translationKey: "overviews" },
  { value: "operations", translationKey: "operations" },
];

export function InternalDepartmentWorkspaceClient({ sections, navigationLabel, locale }: { sections: Section[]; navigationLabel: string; locale?: string | null }) {
  const t = (key: InternalAdminKey) => translateInternalAdmin(locale, key);
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [group, setGroup] = useState<SectionGroup | "all">("all");
  const visible = useMemo(() => group === "all" ? sections : sections.filter((item) => groupOf(item.id) === group), [group, sections]);
  const getSearchText = useCallback((item: Section) => `${item.title} ${item.id} ${groupOf(item.id)}`, []);
  const list = useSmartList({ items: visible, pageSize: 8, getSearchText });
  const availableGroups = groups.filter((item) => sections.some((section) => groupOf(section.id) === item.value));
  /** Address of the open panel, kept only when this workspace added it to the history. */
  const pushedPanel = useRef<string | null>(null);
  useEffect(() => {
    function readPanel() {
      const current = new URLSearchParams(window.location.search).get("panel");
      const next = sections.find(item => item.id === current)?.id ?? null;
      const surface = document.querySelector<HTMLElement>('[data-dtsc-internal-fullscreen][data-dtsc-fullscreen-level="1"]');
      if (!next && pushedPanel.current && surface && !isTopmostModal(surface)) {
        // Back was pressed under an open dialog: keep the panel and the input in progress.
        window.history.pushState(null, "", pushedPanel.current);
        return;
      }
      pushedPanel.current = null;
      setActiveSection(next);
    }
    const onPopState = () => {
      if (pushedPanel.current === window.location.href) return;
      readPanel();
    };
    if (!pushedPanel.current) readPanel();
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [sections]);
  const open = useCallback((id: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("panel", id);
    window.history.pushState(null, "", url);
    pushedPanel.current = url.href;
    setActiveSection(id);
  }, []);
  const close = useCallback(() => {
    if (pushedPanel.current === window.location.href) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("panel");
    url.searchParams.delete("decision");
    window.history.replaceState(null, "", url);
    pushedPanel.current = null;
    setActiveSection(null);
  }, []);
  if (sections.length === 1) return <div data-console-internal-workspace>{sections[0].content}</div>;

  return (
    <div data-console-internal-workspace className="min-w-0 max-w-full space-y-3">
      {sections.length > 6 ? <>
      <div className="flex min-w-0 items-center justify-between gap-2 border-b border-dtsc-border pb-2">
        <h2 className="flex min-w-0 items-center gap-2 truncate text-sm font-black text-dtsc-ink"><SlidersHorizontal className="h-4 w-4 shrink-0 text-cyan-500" />{navigationLabel}</h2>
        <span className="shrink-0 text-xs font-bold tabular-nums text-dtsc-muted">{sections.length} {t("sectionCount")}</span>
      </div>
      <nav aria-label={navigationLabel} className="flex max-w-full gap-1.5 overflow-x-auto pb-2 [scrollbar-width:thin]">
        <button type="button" onClick={() => setGroup("all")} aria-pressed={group === "all"} className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-black ${group === "all" ? "border-cyan-400 bg-cyan-400/15 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>{t("allSections")} · {sections.length}</button>
        {availableGroups.map((item) => <button key={item.value} type="button" onClick={() => setGroup(item.value)} aria-pressed={group === item.value} className={`min-h-11 shrink-0 rounded-full border px-3 text-xs font-black ${group === item.value ? "border-cyan-400 bg-cyan-400/15 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>{t(item.translationKey)} · {sections.filter((section) => groupOf(section.id) === item.value).length}</button>)}
      </nav>
      <ListControls query={list.query} onQueryChange={list.setQuery} page={list.page} pageCount={list.pageCount} totalCount={list.totalCount} filteredCount={list.filteredCount} onPageChange={list.setPage} placeholder={t("searchSection")} />
      </> : null}
      {list.paginatedItems.length ? (
        <div className="divide-y divide-dtsc-border border-y border-dtsc-border">
          {list.paginatedItems.map((item) => (
            <button key={item.id} type="button" onClick={() => open(item.id)} aria-label={`${t("openFullScreen")}: ${item.title}`} className="group flex min-h-14 w-full min-w-0 items-center gap-3 px-2 py-2 text-left transition hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-400/10 text-cyan-700 dark:text-cyan-300"><Layers3 className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-black text-dtsc-ink">{item.title}</span><span className="block text-[0.7rem] text-dtsc-muted">{t(groups.find((entry) => entry.value === groupOf(item.id))?.translationKey || "operations")}</span></span>
              <span className="shrink-0 text-xs font-bold text-dtsc-blue">{t("openSection")}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-dtsc-blue" />
            </button>
          ))}
        </div>
      ) : <EmptyState compact title={t("noSection")} />}
      {sections.map((item) => (
        <InternalFullScreenSurface key={item.id} open={activeSection === item.id} onClose={close} title={item.title} subtitle={navigationLabel} level={1} ownsHistory={false}>
          <section id={`department-${item.id}`} data-console-department-section aria-labelledby={`department-${item.id}-title`} className="min-w-0 max-w-full">
            <h3 id={`department-${item.id}-title`} className="sr-only">{item.title}</h3>
            {item.content}
          </section>
        </InternalFullScreenSurface>
      ))}
    </div>
  );
}
