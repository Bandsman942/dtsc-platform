"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ConsolePrimaryActionSlot } from "@/components/admin/console-primary-action";
import { ConsoleSectionTabs } from "@/components/admin/console-section-tabs";
import { DockedFloatingActions } from "@/components/floating-actions/floating-action-hub";
import { ContextualUserGuide } from "@/components/user-guides/contextual-user-guide";
import { ModuleHeader } from "@/components/workspace/module-workspace";
import type { ConsoleNavigation } from "@/lib/console/console-navigation";
import { CONSOLE_SECTION_GROUP, getConsoleSectionHref, type ConsoleSectionId } from "@/lib/console/console-routes";
import { getIteration07UserGuide, type Iteration07GuideCode } from "@/lib/user-guides/iteration07-guides";
import { translate } from "@/lib/i18n";

const guideMap: Record<ConsoleSectionId, Iteration07GuideCode> = {
  overview: "CONSOLE_OVERVIEW",
  "module-maturity": "DTSC_INTERNAL_ADMIN",
  access: "CONSOLE_RBAC",
  "platform-settings": "CONSOLE_PLATFORM_SETTINGS",
  "ai-control-center": "CONSOLE_AI_CONTROL",
  promotions: "CONSOLE_CONTENT",
  content: "CONSOLE_CONTENT",
  "public-site": "CONSOLE_CONTENT",
  users: "CONSOLE_USERS",
  organizations: "CONSOLE_CLIENT_ENTERPRISES",
  subscriptions: "CONSOLE_SUBSCRIPTIONS",
  "site-messages": "CONSOLE_CONTENT",
  mailings: "CONSOLE_CONTENT",
  support: "CONSOLE_SUPPORT",
  visits: "CONSOLE_VISITS",
  "security-audit": "CONSOLE_SECURITY_AUDIT",
  "hr-cfo": "DTSC_HR_CFO",
  sco: "DTSC_SCO",
  coo: "DTSC_COO",
  ceo: "DTSC_CEO",
  mpo: "DTSC_MPO",
  cto: "DTSC_CTO",
  legal: "DTSC_LEGAL",
};

/** Title of the open section, where it is, its guide, then the sections next to it. */
export function ConsoleSectionHeader({ navigation, activeSection, locale, insideSection = false }: {
  navigation: ConsoleNavigation;
  activeSection: ConsoleSectionId;
  locale: "fr" | "en";
  /** One element of the section is open: the path leads back to the list. */
  insideSection?: boolean;
}) {
  const space = navigation.spaces.find((item) => item.id === navigation.activeSpace);
  const section = navigation.sections.find((item) => item.id === activeSection);
  const activeLabel = section?.label || translate(locale, "console.title");
  const activeDescription = section?.description || translate(locale, "console.description");
  const siblings = navigation.sections.filter((item) => CONSOLE_SECTION_GROUP[item.id] === navigation.activeSpace);
  const step = "relative -my-3 inline-flex min-h-11 items-center rounded-control text-dtsc-muted hover:text-dtsc-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
  return (
    <>
      <div data-admin-modern-module-header className="min-w-0 max-w-full">
        <ModuleHeader
          compact
          eyebrow={(
            <nav data-console-breadcrumb aria-label={translate(locale, "console.workspace.location")} className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
              {space && siblings.length > 1
                ? <Link href={space.href} className={step}>{space.label}</Link>
                : <span>{translate(locale, "console.eyebrow")}</span>}
              {insideSection && section ? <><ChevronRight className="size-3.5 shrink-0" aria-hidden="true" /><Link href={getConsoleSectionHref(activeSection)} data-console-depth-back className={step}>{activeLabel}</Link></> : null}
            </nav>
          )}
          title={activeLabel}
          description={<span className="hidden sm:inline">{activeDescription}</span>}
          secondaryActions={<><ContextualUserGuide guide={getIteration07UserGuide(guideMap[activeSection], locale)} compact /><DockedFloatingActions /></>}
          primaryAction={<ConsolePrimaryActionSlot />}
        />
      </div>
      <ConsoleSectionTabs tabs={siblings} active={activeSection} label={translate(locale, "console.workspace.tabs").replace("{space}", space?.label || "")} />
    </>
  );
}
