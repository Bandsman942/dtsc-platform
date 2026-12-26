import Link from "next/link";
import type { ReactNode } from "react";
import { BookOpen, LifeBuoy } from "lucide-react";
import { ConsoleSectionHeader } from "@/components/admin/console-section-header";
import { ModuleContent, ModuleWorkspace } from "@/components/workspace/module-workspace";
import type { ConsoleNavigation } from "@/lib/console/console-navigation";
import type { ConsoleSectionId } from "@/lib/console/console-routes";
import { buildUrlForHostType, getSupportUrl } from "@/lib/domains";
import { translate } from "@/lib/i18n";

/** Header, sections of the space and content. Navigation holds only what the person can open. */
export function ConsoleWorkspaceShell({ activeSection, locale, navigation, focus, insideSection = false, children }: {
  activeSection: ConsoleSectionId;
  locale: "fr" | "en";
  navigation: ConsoleNavigation;
  focus?: string | null;
  insideSection?: boolean;
  children: ReactNode;
}) {
  const footerLinkClass = "inline-flex min-h-11 min-w-0 items-center gap-2 rounded-control px-2 text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
  return (
    <ModuleWorkspace density="compact" className="min-w-0 max-w-full">
      <ConsoleSectionHeader navigation={navigation} activeSection={activeSection} locale={locale} insideSection={insideSection} />
      <ModuleContent className="min-w-0 max-w-full">
        <div data-console-focused-workspace={focus || undefined} className="min-h-[calc(100dvh-20rem)] min-w-0 max-w-full">{children}</div>
      </ModuleContent>
      <footer aria-label={translate(locale, "console.workspace.resources")} className="flex min-w-0 flex-wrap items-center gap-3 border-t border-dtsc-border pt-2">
        <Link href={buildUrlForHostType("app", "/help/standard")} className={footerLinkClass}><BookOpen className="size-4 shrink-0" aria-hidden="true" />{translate(locale, "console.workspace.guide")}</Link>
        <Link href={getSupportUrl()} className={footerLinkClass}><LifeBuoy className="size-4 shrink-0" aria-hidden="true" />{translate(locale, "console.workspace.support")}</Link>
      </footer>
    </ModuleWorkspace>
  );
}
