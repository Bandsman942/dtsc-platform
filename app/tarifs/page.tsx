import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Bot, Building2, CheckCircle2, Database, HardDrive, MessageSquareText, PhoneCall, Users } from "lucide-react";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { getPublishedBillingCatalog, type PublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { getSignInUrl } from "@/lib/domains";
import { formatPublicNumber, formatStorage, pricingCopy } from "@/lib/public-i18n/pricing";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { siteSectionsCopy } from "@/lib/public-i18n/site-sections";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { PublicLink } from "@/components/public/public-link";

export const dynamic = "force-dynamic";

type Offer = PublishedBillingCatalog["offers"][number];

/** An offer renamed in the Console keeps its French text, declared as French, instead of an outdated translation. */
function offerWording(offer: Offer, locale: PublicLocale) {
  if (locale === "fr") return { name: offer.name, description: offer.positioningFr, highlights: offer.highlightsFr, aiMode: offer.aiModeFr };
  return {
    name: offer.nameEn ?? offer.name,
    nameLang: offer.nameEn ? undefined : "fr",
    description: offer.descriptionEn ?? offer.positioningFr,
    descriptionLang: offer.descriptionEn ? undefined : "fr",
    highlights: offer.highlightsEn,
    aiMode: offer.aiModeEn,
  };
}

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/tarifs", { fr: pricingCopy.fr.metadata, en: pricingCopy.en.metadata });

export default async function PricingPage() {
  const [catalog, locale] = await Promise.all([getPublishedBillingCatalog(), getPublicLocale()]);
  const copy = pricingCopy[locale];
  const { questions } = await getSiteContent(locale);
  const number = (value: number) => formatPublicNumber(value, locale);
  const priceLabel = (priceUsd: number) => (priceUsd === 0 ? copy.free : `${priceUsd.toFixed(0)} USD`);
  const sourcesLabel = (count: number) => `${number(count)} ${count === 1 ? copy.knowledgeSource : copy.knowledgeSources}`;
  const offers = catalog.offers.map((offer) => ({ ...offer, wording: offerWording(offer, locale) }));
  const personal = offers.filter((offer) => offer.audience === "PERSONAL");
  const organizations = offers.filter((offer) => offer.audience === "ORGANIZATION");

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-dtsc-ink">
      <PublicHeader />

      <section className="border-b border-dtsc-border bg-dtsc-surface">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <p className="dtsc-label text-dtsc-blue">{copy.hero.label}</p>
          <h1 className="dtsc-display mt-5 max-w-5xl">{copy.hero.title}</h1>
          <p className="dtsc-body-lg mt-6 max-w-3xl text-dtsc-muted">
            {copy.hero.text}
          </p>
          <div className="mt-7 flex flex-wrap gap-3 text-sm font-bold text-dtsc-muted">
            <span className="rounded-full border border-dtsc-border bg-dtsc-page px-3 py-2">{copy.hero.catalogue} {catalog.release}</span>
            <span className="rounded-full border border-dtsc-border bg-dtsc-page px-3 py-2">{copy.hero.billing}</span>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <div className="max-w-3xl">
          <p className="dtsc-label text-cyan-700 dark:text-cyan-300">{copy.personal.label}</p>
          <h2 className="dtsc-h2 mt-4">{copy.personal.title}</h2>
          <p className="mt-4 leading-7 text-dtsc-muted">{copy.personal.text}</p>
        </div>
        <div className="mt-9 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {personal.map((offer) => (
            <article key={offer.id} className="dtsc-card flex min-h-full flex-col p-5 sm:p-6">
              <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300" lang={offer.wording.nameLang}>{offer.wording.name}</p>
              <div className="mt-4 flex items-end gap-2">
                <span className="text-4xl font-black tracking-[-0.04em]">{priceLabel(offer.priceUsd)}</span>
                {offer.priceUsd > 0 ? <span className="pb-1 text-sm font-bold text-dtsc-muted">{copy.perMonth}</span> : null}
              </div>
              <p className="mt-4 text-sm leading-6 text-dtsc-muted" lang={offer.wording.descriptionLang}>{offer.wording.description}</p>
              <div className="mt-5 grid gap-2 text-sm font-semibold text-dtsc-ink">
                <span className="flex gap-2"><MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />{number(offer.dailyMessageLimit)} {copy.personal.messages}</span>
                <span className="flex gap-2"><Bot className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />{number(offer.dailyTokenLimit)} {copy.personal.tokens}</span>
                <span className="flex gap-2"><Database className="mt-0.5 h-4 w-4 shrink-0 text-cyan-600" />{sourcesLabel(offer.maxKnowledgeSources)}</span>
              </div>
              <div className="mt-5 border-t border-dtsc-border pt-4">
                {offer.wording.highlights.map((highlight) => <p key={highlight} className="mt-2 flex gap-2 text-sm text-dtsc-muted"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{highlight}</p>)}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="border-y border-dtsc-border bg-dtsc-surface">
        <div className="mx-auto max-w-[92rem] px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
          <div className="max-w-4xl">
            <p className="dtsc-label text-violet-600 dark:text-violet-300">{copy.organizations.label}</p>
            <h2 className="dtsc-h2 mt-4">{copy.organizations.title}</h2>
            <p className="mt-4 leading-7 text-dtsc-muted">{copy.organizations.text}</p>
          </div>
          <div className="mt-9 grid gap-5 xl:grid-cols-3">
            {organizations.map((offer) => {
              const limits = offer.organizationLimits;
              if (!limits) return null;
              return (
                <article key={offer.id} className="dtsc-product-surface flex min-h-full flex-col p-6">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.14em] text-violet-600 dark:text-violet-300" lang={offer.wording.nameLang}>{offer.wording.name}</p>
                      <div className="mt-3 flex items-end gap-2"><span className="text-4xl font-black tracking-[-0.04em]">{priceLabel(offer.priceUsd)}</span><span className="pb-1 text-sm font-bold text-dtsc-muted">{copy.perMonth}</span></div>
                    </div>
                    <Building2 className="h-6 w-6 text-violet-600" />
                  </div>
                  <p className="mt-4 text-sm leading-6 text-dtsc-muted" lang={offer.wording.descriptionLang}>{offer.wording.description}</p>
                  <div className="mt-5 grid gap-2 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 text-sm font-semibold text-dtsc-ink">
                    <span className="flex gap-2"><Users className="h-4 w-4 text-violet-600" />{number(limits.maxUsers)} {copy.organizations.users}</span>
                    <span className="flex gap-2"><HardDrive className="h-4 w-4 text-violet-600" />{formatStorage(limits.maxStorageMb, locale)} {copy.organizations.storage}</span>
                    <span className="flex gap-2"><PhoneCall className="h-4 w-4 text-violet-600" />{number(limits.maxMonthlyCallMinutes)} {copy.organizations.calls}</span>
                    <span className="flex gap-2"><Database className="h-4 w-4 text-violet-600" />{number(limits.maxDocuments)} {copy.organizations.documents}</span>
                    <span className="flex gap-2"><Bot className="h-4 w-4 text-violet-600" />{sourcesLabel(offer.maxKnowledgeSources)}</span>
                  </div>
                  <div className="mt-5 flex-1 border-t border-dtsc-border pt-4">
                    {offer.wording.highlights.map((highlight) => <p key={highlight} className="mt-2 flex gap-2 text-sm leading-6 text-dtsc-muted"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-emerald-600" />{highlight}</p>)}
                  </div>
                  <p className="mt-5 rounded-xl bg-dtsc-soft p-3 text-xs font-bold leading-5 text-dtsc-blue">{copy.organizations.ai} {offer.wording.aiMode}</p>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <PublicQuestions title={siteSectionsCopy[locale].questions.pricing} items={questions.pricing} />

      <section className="mx-auto grid max-w-[92rem] gap-6 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_auto] lg:items-center lg:px-8 lg:py-20">
        <div>
          <h2 className="dtsc-h2">{copy.action.title}</h2>
          <p className="mt-3 max-w-2xl leading-7 text-dtsc-muted">{copy.action.text}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href={getSignInUrl("/billing")} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-5 py-3 font-black text-dtsc-action-text">{copy.action.subscription} <ArrowRight className="h-4 w-4" /></Link>
          <PublicLink locale={locale} href="/contact" className="inline-flex min-h-11 items-center rounded-xl border border-dtsc-border bg-dtsc-surface px-5 py-3 font-black text-dtsc-blue">{copy.action.contact}</PublicLink>
        </div>
      </section>

      <PublicFooter />
    </main>
  );
}
