import Link from "next/link";
import { translate } from "@/lib/i18n";
import { ChevronRight, Home } from "lucide-react";
import {
  CONSOLE_SECTION_GROUP, CONSOLE_SECTION_GROUPS, getConsoleSectionHref,
  type ConsoleSectionId,
} from "@/lib/console/console-routes";

type Section = { id: string; label: string; description: string; href: string };
const FOCUS_LABEL_KEYS: Record<string, string> = {
  "platform-indicators": "platformIndicators",
  "ai-models": "aiModels",
  "ai-connectors": "aiConnectors",
  "ai-safety": "aiSafety",
  "platform-identity": "platformIdentity",
  "platform-preferences": "platformPreferences",
  "platform-flags": "platformFlags",
  "site-registers": "siteRegisters",
  "site-logos": "siteLogos",
  "site-testimonials": "siteTestimonials",
  "site-questions": "siteQuestions",
  "site-services": "siteServices",
  "site-projects": "siteProjects",
  "site-ideas": "siteIdeas",
  "site-team": "siteTeam",
  "site-photos": "sitePhotos",
  "users-create": "createUser",
  "users-newsletter": "newsletter",
  "users-list": "userList",
  "billing-plans": "billingPlans",
  "billing-manual": "billingManual",
  "billing-subscriptions": "billingSubscriptions",
  "security-incidents": "incidents",
  "security-traces": "auditLogs",
};

export function ConsoleWorkspaceBreadcrumb({
  section, sections, locale, group, focus, params,
}: {
  section: string; sections: Section[]; locale: "fr" | "en";
  group?: string | null; focus?: string | null;
  params?: Record<string, string | undefined>;
}) {
  const selected = sections.find(item => item.id === section);
  const groupId = section === "overview" ? group : CONSOLE_SECTION_GROUP[section as ConsoleSectionId];
  const sector = CONSOLE_SECTION_GROUPS.find(item => item.id === groupId);
  const overviewHref = getConsoleSectionHref("overview");
  const groupHref = sector ? getConsoleSectionHref("overview", { group: sector.id }) : overviewHref;
  const current = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value && key !== "section" && key !== "focus") current.set(key, value);
  }
  const currentHref = getConsoleSectionHref(section as ConsoleSectionId, current);
  const groupLabel = sector && (locale === "en" ? sector.labelEn : sector.labelFr);
  return (
    <nav data-console-breadcrumb aria-label={locale === "en" ? "Breadcrumb" : "Fil d’Ariane"}
      className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-xs font-semibold text-dtsc-muted">
      <Link href={overviewHref} data-console-depth-back={section === "overview" && group ? "" : undefined} className="inline-flex min-h-11 items-center gap-1 text-dtsc-blue hover:underline focus-visible:ring-2" title={locale === "en" ? "Console home" : "Accueil Console"}>
        <Home size={15} aria-hidden="true"/>{locale === "en" ? "Administration" : "Administration DTSC"}
      </Link>
      {sector && groupLabel ? (
        <>
          <ChevronRight size={13} aria-hidden="true"/>
          {section === "overview"
            ? <span aria-current="page" className="break-words text-dtsc-ink">{groupLabel}</span>
            : <Link href={groupHref} data-console-depth-back={!focus ? "" : undefined} className="break-words text-dtsc-blue hover:underline focus-visible:ring-2">{groupLabel}</Link>}
        </>
      ) : null}
      {section !== "overview" && selected ? (
        <>
          <ChevronRight size={13} aria-hidden="true"/>
          {focus
            ? <Link href={currentHref} data-console-depth-back className="break-words text-dtsc-blue hover:underline focus-visible:ring-2">{selected.label}</Link>
            : <span aria-current="page" className="break-words text-dtsc-ink">{selected.label}</span>}
        </>
      ) : null}
      {focus ? <><ChevronRight size={13} aria-hidden="true"/><span aria-current="page" className="break-words text-dtsc-ink">{FOCUS_LABEL_KEYS[focus] ? translate(locale, `console.detailSections.${FOCUS_LABEL_KEYS[focus]}`) : focus.replaceAll("-", " ")}</span></> : null}
    </nav>
  );
}
