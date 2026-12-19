import Link from "next/link";
import { IdentityLinkHistory } from "@/components/enterprise/identity-links/identity-link-history";
import { RelationshipBenefitsUserPanel } from "@/components/enterprise/relationship-benefits/relationship-benefits-user-panel";
import { getEnterpriseIdentityRelationLabel, getEnterpriseIdentityStatusLabel, isEnterpriseIdentityRelationType, RELATIONSHIP_ACCOUNT_STATUSES } from "@/lib/enterprise/identity-links/contracts";
import { roleNames, type AccountRelation, type DirectoryEntry } from "@/lib/account/company-directory";
import { OpenSpace } from "./company-actions";

const button = "inline-flex min-h-11 items-center rounded-xl px-2 text-sm font-semibold text-dtsc-blue hover:bg-dtsc-soft aria-[current=page]:bg-dtsc-soft aria-[current=page]:underline aria-[current=page]:underline-offset-4";

export function CompanyRecord({ item, links, active, tab, relation, locale, timezone }: {
  item: DirectoryEntry; links: AccountRelation[]; active: boolean; tab: string; relation: string; locale: "en" | "fr"; timezone: string;
}) {
  const t = (fr: string, en: string) => locale === "en" ? en : fr;
  const date = (d: Date) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: timezone }).format(d);
  const label = (link: AccountRelation) => getEnterpriseIdentityRelationLabel(isEnterpriseIdentityRelationType(link.kind) ? link.kind : "OTHER", locale);
  const focused = links.find(link => link.id === relation);
  const current = focused ?? (relation ? undefined : links.find(link => link.status === "ACTIVE") ?? links[0]);
  const tabs = [
    ["overview", t("Aperçu", "Overview")], ...(item.access ? [["access", t("Mes accès", "Workspace access")]] : []),
    ...(links.length ? [["links", t("Relations", "Relationships")], ["history", t("Historique", "History")], ["privacy", t("Confidentialité", "Privacy")]] : []),
    ...(current?.status === "ACTIVE" ? [["benefits", t("Avantages", "Benefits")], ["usage", t("Consommations", "Usage")]] : []),
  ];
  const section = tabs.some(([key]) => key === tab) ? tab : "overview";
  const path = (target: string, id = target === "overview" || target === "links" ? relation : current?.id ?? relation) => "/company?" + new URLSearchParams({ org: item.id, relation: id, tab: target }).toString();
  const decision = (link: AccountRelation) => {
    const view = Object.entries(RELATIONSHIP_ACCOUNT_STATUSES).find(([, statuses]) => statuses.includes(link.status))?.[0].toLowerCase() ?? "history";
    return <Link className={button} href={`/enterprise-links?view=${view}&link=${encodeURIComponent(link.id)}`}>
      {view === "action" ? t("Prendre une décision", "Review decision") : t("Gérer la relation", "Manage relationship")}
    </Link>;
  };
  return <section data-company-record className="min-w-0 space-y-3 text-sm text-dtsc-ink">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <h2 className="min-w-0 text-lg font-bold">{item.name}</h2>
      <Link className={button} href="/company">{t("Toutes les entreprises", "All companies")}</Link>
    </div>
    <nav aria-label={t("Fiche entreprise", "Company details")} className="flex flex-wrap border-y border-dtsc-border">
      {tabs.map(([id, title]) => <Link key={id} className={button} href={path(id)} prefetch={false} aria-current={section === id ? "page" : undefined}>{title}</Link>)}
    </nav>
    {relation && !focused && <p role="status">{t("Relation indisponible dans cette sélection.", "Relationship unavailable in this selection.")}</p>}
    {section === "overview" && <p className="text-dtsc-muted">{[item.sector?.replaceAll("_", " "), t("Relations actives", "Active relationships") + " · " + item.active, t("À examiner", "To review") + " · " + item.decisions].filter(Boolean).join("  /  ")}</p>}
    {(section === "access" || section === "overview") && <div className="flex flex-wrap items-center gap-2">
      {item.access === "ACTIVE" ? <>
        <span>{[item.position, roleNames[item.role ?? ""]?.[locale === "en" ? 1 : 0] ?? t("Membre", "Member"), item.joined && date(item.joined)].filter(Boolean).join(" · ")}</span>
        <OpenSpace id={item.id} current={active} />
      </> : item.access === "INVITED" ? <Link href={`/enterprise-invitations?organizationId=${encodeURIComponent(item.id)}`} className={button}>{t("Examiner l’invitation", "Review invitation")}</Link> : <span>{t("Aucun accès à l’espace de travail.", "No workspace access.")}</span>}
    </div>}
    {(section === "links" || section === "overview") && <div className="divide-y divide-dtsc-border">
      {links.map(link => <article key={link.id} data-company-relation className="grid min-w-0 gap-1 py-3">
        <p className="font-semibold">{label(link)} · {getEnterpriseIdentityStatusLabel(link.status, locale)}</p>
        <p className="text-dtsc-muted">{link.purpose} · {date(link.changed)}</p>
        <div data-responsive-actions className="flex flex-wrap gap-1">
          {decision(link)}
          {link.status === "ACTIVE" && <Link className={button} href={path("benefits", link.id)}>{t("Avantages", "Benefits")}</Link>}
          <Link className={button} href={path("history", link.id)}>{t("Historique", "History")}</Link>
          <Link className={button} href={path("privacy", link.id)}>{t("Consentement", "Consent")}</Link>
        </div>
      </article>)}
    </div>}
    {current && !["links", "overview", "access"].includes(section) && (!relation || focused) && <>
      <h3 className="font-semibold">{label(current)} · {getEnterpriseIdentityStatusLabel(current.status, locale)}</h3>
      {section === "history" && <IdentityLinkHistory key={current.id} standalone linkId={current.id} revision={current.revision} timezone={timezone} />}
      {section === "privacy" && <>
        <p>{current.purpose}</p>
        <p>{t("Votre décision concerne cette relation uniquement. Vos accès professionnels sont gérés séparément.", "Your decision affects only this relationship. Workspace access is managed separately.")}</p>
        {decision(current)}
      </>}
      {current.status === "ACTIVE" && (section === "benefits" || section === "usage") && <RelationshipBenefitsUserPanel
        key={current.id} timezone={timezone} usageOnly={section === "usage"} organizationId={item.id} identityLinkId={current.id} />}
    </>}
  </section>;
}
