import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen, LifeBuoy, ShieldCheck } from "lucide-react";
import { AdminFloatingNav } from "@/components/admin/admin-floating-nav";
import { ConsoleSectionDirectory } from "@/components/admin/console-section-directory";
import { ConsoleWorkspaceBreadcrumb } from "@/components/admin/console-workspace-breadcrumb";
import { resolveConsoleFocus } from "@/lib/console/console-depth-registry";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { ModuleContent, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { buildUrlForHostType, getSupportUrl } from "@/lib/domains";
import { translate } from "@/lib/i18n";

type ConsoleWorkspaceSection = {
  id: string;
  label: string;
  description: string;
  href: string;
};

export function ConsoleWorkspaceShell({
  activeSection,
  locale,
  sections,
  selectedGroup,
  focus,
  searchParams,
  children,
}: {
  activeSection: string;
  locale: "fr" | "en";
  sections: ConsoleWorkspaceSection[];
  children: ReactNode;
  selectedGroup?: string | null;
  focus?: string | null;
  searchParams?: Record<string, string | undefined>;
}) {
  const canViewAccess = sections.some((section) => section.id === "access");
  const resolvedFocus = resolveConsoleFocus(activeSection as ConsoleSectionId, focus);
  const domainSelected = activeSection === "overview" && Boolean(selectedGroup);
  const footerLinkClass =
    "inline-flex min-h-11 min-w-0 items-center gap-2 rounded-xl px-2 py-2 text-xs font-bold text-dtsc-blue transition hover:bg-dtsc-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60";

  return (
    <ModuleWorkspace density="compact" className="min-w-0 max-w-full space-y-2">
      <ConsoleWorkspaceBreadcrumb
        section={activeSection} sections={sections} locale={locale}
        group={selectedGroup} focus={resolvedFocus} params={searchParams}
      />
      <AdminFloatingNav activeSection={activeSection} locale={locale} sections={sections} />
      <ModuleContent className="min-w-0 max-w-full space-y-2">
        {!domainSelected ? (
          <div data-console-focused-workspace={resolvedFocus || undefined}
            className={activeSection === "overview" ? "min-w-0" : "min-h-[calc(100dvh-18rem)] min-w-0 max-w-full"}>
            {children}
          </div>
        ) : null}
        {activeSection === "overview" ? (
          <ConsoleSectionDirectory sections={sections} locale={locale} selectedGroup={selectedGroup} />
        ) : null}
      </ModuleContent>
      <footer
        aria-label={translate(locale, "console.workspace.resources")}
        className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-dtsc-border pt-4"
      >
        <Link href={buildUrlForHostType("app", "/help/standard")} className={footerLinkClass}>
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          {translate(locale, "console.workspace.guide")}
        </Link>
        <Link href={getSupportUrl()} className={footerLinkClass}>
          <LifeBuoy className="h-4 w-4 shrink-0" aria-hidden="true" />
          {translate(locale, "console.workspace.support")}
        </Link>
        {canViewAccess ? (
          <Link href={getConsoleSectionHref("access")} className={footerLinkClass}>
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            {translate(locale, "console.workspace.access")}
          </Link>
        ) : null}
      </footer>
    </ModuleWorkspace>
  );
}
