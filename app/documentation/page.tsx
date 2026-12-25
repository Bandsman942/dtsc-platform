import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies, headers } from "next/headers";
import { ChevronDown } from "lucide-react";
import { publicFontStyles } from "@/components/public/public-fonts";
import { publicAction, publicColumn, PublicPageHeader } from "@/components/public/public-section";
import { LogoLabel } from "@/components/public/public-shell";
import { getAppBaseUrl, getCurrentHostType, getDocsBaseUrl, getPublicBaseUrl, getPublicUrl, getSupportBaseUrl } from "@/lib/domains";
import { identityCopyright } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { publicHref } from "@/lib/public-urls";
import { getPublicDocumentation, PUBLIC_DOCUMENTATION, type DocumentationLanguage } from "@/lib/public-documentation";
import { cn } from "@/lib/utils";

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const [requestHeaders, params] = await Promise.all([
    headers(),
    searchParams || Promise.resolve({} as IncomingFilters),
  ]);
  const docsHost = getCurrentHostType(requestHeaders.get("host")) === "docs";
  const entry = getPublicDocumentation(first(params.guide));
  const lang = first(params.lang) === "en" ? "en" : "fr";
  const base = docsHost ? getDocsBaseUrl() : getPublicBaseUrl();
  const path = docsHost ? "/" : "/documentation";
  const suffix = entry ? "?guide=" + encodeURIComponent(entry.slug) + "&lang=" + lang : "";
  return {
    title: entry ? entry[lang].title + " | DTSC Documentation" : "Documentation officielle | DTSC Platform",
    description: entry?.[lang].summary || "Guides pour les utilisateurs et informations pour les futurs intégrateurs de DTSC Platform.",
    alternates: { canonical: base + path + suffix },
  };
}

type Filters = { guide?: string; audience?: string; q?: string; lang?: string };
type IncomingFilters = { [K in keyof Filters]?: string | string[] };
type PageProps = { searchParams?: Promise<IncomingFilters> };

const translations = {
  fr: {
    label: "Documentation DTSC",
    headline: "Apprendre DTSC Platform, à votre rythme.",
    subtitle: "Des guides courts. Choisissez un sujet, suivez les étapes.",
    users: "Guides utilisateurs",
    developers: "Développeurs",
    all: "Tout",
    search: "Chercher",
    searchLabel: "Chercher un guide",
    intro: "Choisissez un sujet",
    steps: "Étapes",
    notice: "À savoir.",
    back: "Tous les guides",
    openHelp: "Ouvrir l’aide dans l’application",
    app: "Ouvrir l’application",
    support: "Contacter le support",
    website: "Site DTSC",
    empty: "Aucun guide sur ce sujet. Essayez un mot plus court.",
    reset: "Tout afficher",
    count: ["guide", "guides"],
    developerWarning: "DTSC Platform n’a pas encore d’accès public pour les développeurs : il est en préparation.",
    verify: "Ce que vous voyez dépend de votre offre, de votre rôle et des modules activés par votre entreprise.",
    groups: { bases: "Premiers pas", compte: "Compte et assistance", collaboration: "Travailler à plusieurs", erp: "Gérer l’entreprise", dev: "Développeurs" },
    otherLanguage: "EN, English version",
    guides: "Tous les guides",
    home: "Accueil documentation",
  },
  en: {
    label: "DTSC Documentation",
    headline: "Learn DTSC Platform at your own pace.",
    subtitle: "Short guides. Choose a topic, follow the steps.",
    users: "User guides",
    developers: "Developers",
    all: "All",
    search: "Search",
    searchLabel: "Search for a guide",
    intro: "Choose a topic",
    steps: "Steps",
    notice: "Please note.",
    back: "All guides",
    openHelp: "Open help inside the app",
    app: "Open the application",
    support: "Contact support",
    website: "DTSC website",
    empty: "No guide on this topic. Try a shorter word.",
    reset: "Show everything",
    count: ["guide", "guides"],
    developerWarning: "DTSC Platform has no public access for developers yet: it is being prepared.",
    verify: "What you see depends on your plan, your role and the modules your company has enabled.",
    groups: { bases: "Get started", compte: "Account and help", collaboration: "Working together", erp: "Running the company", dev: "Developers" },
    otherLanguage: "FR, version française",
    guides: "All guides",
    home: "Documentation home",
  },
} as const;

function buildLink(filters: Filters = {}, basePath = "/") {
  const query = new URLSearchParams();
  if (filters.lang) query.set("lang", filters.lang);
  if (filters.guide) query.set("guide", filters.guide);
  if (filters.audience && filters.audience !== "all") query.set("audience", filters.audience);
  if (filters.q) query.set("q", filters.q);
  const suffix = query.toString();
  return basePath + (suffix ? "?" + suffix : "");
}

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function normalizeQuery(value: string | string[] | undefined) {
  return first(value).trim().slice(0, 80);
}

export default async function DocumentationPage({ searchParams }: PageProps) {
  const [params, cookieStore, requestHeaders] = await Promise.all([
    searchParams || Promise.resolve({} as IncomingFilters),
    cookies(),
    headers(),
  ]);
  const basePath = getCurrentHostType(requestHeaders.get("host")) === "docs" ? "/" : "/documentation";
  const link = (filters: Filters = {}) => buildLink(filters, basePath);
  const localeHint = first(params.lang) || cookieStore.get("dtsc_locale")?.value || requestHeaders.get("accept-language")?.toLowerCase().slice(0, 2);
  const identity = await getDtscIdentity();
  const lang: DocumentationLanguage = localeHint === "en" ? "en" : "fr";
  const t = translations[lang];
  const requestedAudience = first(params.audience);
  const audience = requestedAudience === "users" || requestedAudience === "developers" ? requestedAudience : "all";
  const q = normalizeQuery(params.q);
  const requestedGuide = first(params.guide);
  const article = getPublicDocumentation(requestedGuide);
  if (requestedGuide && !article) notFound();
  const filtered = PUBLIC_DOCUMENTATION.filter((item) => {
    if (audience !== "all" && item.audience !== audience) return false;
    const haystack = [item[lang].title, item[lang].summary, item[lang].steps.join(" "), t.groups[item.group]].join(" ").toLocaleLowerCase();
    return !q || haystack.includes(q.toLocaleLowerCase());
  });
  const categories = ["bases", "compte", "collaboration", "erp", "dev"] as const;

  const headerLink = "inline-flex min-h-11 items-center rounded-label px-3 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
  const chip = (active: boolean) => cn("inline-flex min-h-11 items-center rounded-label border px-4 text-base font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus", active ? "border-dtsc-action bg-dtsc-action text-dtsc-action-text" : "border-dtsc-muted bg-dtsc-surface text-dtsc-ink hover:bg-dtsc-soft");

  const guideList = article ? (
    <ul className="grid gap-5">
      {categories.map((category) => (
        <li key={category}>
          <p className="text-base font-semibold text-dtsc-gold-text">{t.groups[category]}</p>
          <ul>
            {PUBLIC_DOCUMENTATION.filter((item) => item.group === category).map((item) => (
              <li key={item.slug} className="border-b border-dtsc-ledger">
                <Link href={link({ lang, guide: item.slug })} aria-current={item.slug === article.slug ? "page" : undefined} className={cn("flex min-h-12 items-center px-3 py-2 text-base leading-6 transition-colors focus-visible:outline-2 focus-visible:outline-dtsc-focus", item.slug === article.slug ? "bg-dtsc-action font-semibold text-dtsc-action-text" : "text-dtsc-ink hover:bg-dtsc-soft")}>
                  {item[lang].title}
                </Link>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  ) : null;

  return (
    <main className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink" lang={lang}>
      <style dangerouslySetInnerHTML={{ __html: publicFontStyles }} />
      <header className="dtsc-public-header dtsc-cloth border-b border-dtsc-gold">
        <div className={cn(publicColumn, "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2.5")}>
          <Link href={link({ lang })} className="flex min-w-0 items-center gap-4 rounded-label font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus" aria-label={t.home}>
            <LogoLabel name={identity.name} priority />
            <span className="min-w-0 max-sm:sr-only">{t.label}</span>
          </Link>
          <nav aria-label={t.label} className="flex min-w-0 flex-wrap items-center gap-1">
            <Link href={getPublicUrl(publicHref("/", lang))} className={cn(headerLink, "text-white hover:text-dtsc-gold-action")}>{t.website}</Link>
            <Link href={link({ lang: lang === "fr" ? "en" : "fr", ...(article ? { guide: article.slug } : { audience, q }) })} className={cn(headerLink, "text-white hover:text-dtsc-gold-action")} lang={lang === "fr" ? "en" : "fr"} aria-label={t.otherLanguage}>
              {lang === "fr" ? "EN" : "FR"}
            </Link>
            <Link href={getAppBaseUrl() || "https://app.dtsc-platform.com"} className={cn(headerLink, "bg-dtsc-gold-action font-semibold text-dtsc-on-accent hover:bg-dtsc-gold-action-hover max-sm:hidden")}>{t.app}</Link>
          </nav>
        </div>
      </header>

      {article ? (
        <div className={cn(publicColumn, "grid gap-x-14 gap-y-6 py-8 sm:py-12 lg:grid-cols-[19rem_minmax(0,1fr)] lg:items-start")}>
          <nav aria-label={t.guides} className="hidden lg:sticky lg:top-6 lg:block lg:max-h-[calc(100dvh-3rem)] lg:overflow-y-auto">{guideList}</nav>
          <details key={article.slug} className="group min-w-0 rounded-label border border-dtsc-muted bg-dtsc-surface lg:hidden">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-dtsc-focus [&::-webkit-details-marker]:hidden">
              {t.guides}<ChevronDown className="h-5 w-5 transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
            </summary>
            <nav aria-label={t.guides} className="border-t border-dtsc-ledger p-4">{guideList}</nav>
          </details>
          <section aria-labelledby="article-title" className="min-w-0 border-t-2 border-dtsc-bordeaux bg-dtsc-surface px-5 py-7 sm:p-10 xl:p-14">
            <Link href={link({ lang, audience: article.audience })} className={cn(publicAction.link, "text-base max-lg:hidden")}>{t.back}</Link>
            <p className="mt-3 font-semibold text-dtsc-gold-text max-lg:mt-0">{t.groups[article.group]}</p>
            <h1 id="article-title" className="dtsc-h2 mt-1.5 break-words">{article[lang].title}</h1>
            <p className="mt-4 max-w-[44rem] text-xl leading-8 text-dtsc-muted">{article[lang].summary}</p>
            <h2 className="sr-only">{t.steps}</h2>
            <ol className="mt-8 max-w-[46rem]">
              {article[lang].steps.map((step, index) => (
                <li key={index} className="flex min-w-0 items-baseline gap-5 border-t border-dtsc-ledger py-5 sm:gap-7">
                  <span aria-hidden="true" className="dtsc-hand w-8 shrink-0 text-2xl leading-8">{index + 1}</span>
                  <span className="min-w-0 break-words">{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-2 max-w-[46rem] bg-dtsc-warning-soft px-5 py-4"><strong className="font-semibold">{t.notice}</strong> {article[lang].notice}</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
              {article.audience === "users" ? (
                <Link href={getAppBaseUrl() + (article.group === "erp" ? "/help/enterprise" : "/help/standard")} className={publicAction.navy}>{t.openHelp}</Link>
              ) : null}
              <Link href={getSupportBaseUrl() + "/support"} className={publicAction.link}>{t.support}</Link>
            </div>
          </section>
        </div>
      ) : (
        <>
          <PublicPageHeader title={t.headline} lead={t.subtitle} />
          <div className={cn(publicColumn, "py-10 sm:py-14 lg:py-16")}>
            <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-12 gap-y-6">
              <div className="flex min-w-0 flex-wrap gap-2" role="navigation" aria-label={t.intro}>
                {([["all", t.all], ["users", t.users], ["developers", t.developers]] as const).map(([value, label]) => (
                  <Link key={value} href={link({ lang, audience: value, q })} aria-current={audience === value ? "page" : undefined} className={chip(audience === value)}>{label}</Link>
                ))}
              </div>
              <form action={basePath} method="get" role="search" className="flex w-full min-w-0 max-w-[30rem] items-end gap-2.5">
                <input type="hidden" name="lang" value={lang} />
                {audience !== "all" ? <input type="hidden" name="audience" value={audience} /> : null}
                <label className="min-w-0 flex-1 font-semibold">{t.searchLabel}
                  <input type="search" name="q" defaultValue={q} maxLength={80} className="mt-1.5 block h-12 w-full min-w-0 rounded-label border border-dtsc-muted bg-dtsc-surface px-3 font-normal text-dtsc-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus" />
                </label>
                <button type="submit" className={cn(publicAction.navy, "shrink-0 px-4 sm:px-6")}>{t.search}</button>
              </form>
            </div>

            <section aria-labelledby="catalog-title" className="mt-12 min-w-0">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h2 id="catalog-title" className="dtsc-h2">{t.intro}</h2>
                <span className="text-dtsc-muted" role="status">{filtered.length} {t.count[filtered.length > 1 ? 1 : 0]}</span>
              </div>
              {filtered.length ? categories.map((category) => {
                const entries = filtered.filter((item) => item.group === category);
                if (!entries.length) return null;
                return (
                  <div key={category} className="mt-9 grid min-w-0 gap-x-12 gap-y-3 border-t-2 border-dtsc-bordeaux pt-5 lg:grid-cols-[16rem_minmax(0,1fr)]">
                    <h3 className="text-xl font-semibold text-dtsc-gold-text">{t.groups[category]}</h3>
                    <ul className="min-w-0">
                      {entries.map((entry) => (
                        <li key={entry.slug} className="border-b border-dtsc-ledger">
                          <Link href={link({ lang, guide: entry.slug })} className="group block min-w-0 py-4 focus-visible:outline-2 focus-visible:outline-dtsc-focus">
                            <strong className="block break-words text-xl font-semibold leading-7 group-hover:underline group-hover:underline-offset-4">{entry[lang].title}</strong>
                            <span className="mt-1 block text-dtsc-muted">{entry[lang].summary}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                );
              }) : <p className="mt-8 border-t-2 border-dtsc-bordeaux py-7 text-xl">{t.empty} <Link className={publicAction.link} href={link({ lang })}>{t.reset}</Link></p>}
            </section>
            <p className="mt-10 bg-dtsc-warning-soft px-5 py-4 text-base leading-7">{t.verify} {t.developerWarning}</p>
          </div>
        </>
      )}

      <footer className="dtsc-cloth border-t-[3px] border-double border-dtsc-gold">
        <div className={cn(publicColumn, "flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-7 text-base")}>
          <p className="text-dtsc-cloth-muted">{identityCopyright(identity, lang)}</p>
          <div className="flex flex-wrap gap-x-6">
            <Link href={link({ lang })} className={cn(headerLink, "px-0 text-white hover:text-dtsc-gold-action")}>{t.home}</Link>
            <Link href={getSupportBaseUrl() + "/support"} className={cn(headerLink, "px-0 text-white hover:text-dtsc-gold-action")}>{t.support}</Link>
            <Link href={getAppBaseUrl() || "https://app.dtsc-platform.com"} className={cn(headerLink, "px-0 text-white hover:text-dtsc-gold-action sm:hidden")}>{t.app}</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
