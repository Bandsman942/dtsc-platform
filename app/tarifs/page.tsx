import type { Metadata } from "next";
import Link from "next/link";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, publicColumn, PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { OfferTabs } from "@/components/public/site/offer-tabs";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { getPublishedBillingCatalog, type PublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { buildUrlForHostType, getSignInUrl } from "@/lib/domains";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { formatPublicNumber, formatStorage, pricingCopy } from "@/lib/public-i18n/pricing";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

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

/** The limits really applied to the account, in the words of the client. */
function offerLimits(offer: Offer, locale: PublicLocale): Array<[label: string, value: string]> {
  const { limits: copy, support } = pricingCopy[locale];
  const number = (value: number) => formatPublicNumber(value, locale);
  const { organizationLimits: limits } = offer;
  if (!limits) return [
    [copy.messages, `${number(offer.dailyMessageLimit)} ${copy.perDay}`],
    [copy.text, `${number(offer.dailyTokenLimit)} ${copy.tokens}`],
    [copy.sources, number(offer.maxKnowledgeSources)],
  ];
  return [
    [copy.users, number(limits.maxUsers)],
    [copy.storage, formatStorage(limits.maxStorageMb, locale)],
    [copy.calls, `${number(limits.maxMonthlyCallMinutes)} ${copy.minutes}`],
    [copy.documents, number(limits.maxDocuments)],
    [copy.sources, number(offer.maxKnowledgeSources)],
    [copy.support, support[limits.supportLevel]],
  ];
}

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/tarifs", { fr: pricingCopy.fr.metadata, en: pricingCopy.en.metadata });

/** Side by side on a wide screen, with their lines level; one under the other on a phone. */
function OfferSheet({ offers, locale }: { offers: Offer[]; locale: PublicLocale }) {
  const copy = pricingCopy[locale];
  return (
    <div className={cn("grid gap-4 lg:gap-0 lg:divide-x lg:divide-dtsc-ledger lg:rounded-label lg:bg-dtsc-surface lg:shadow-floating", offers.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
      {offers.map((offer) => {
        const wording = offerWording(offer, locale);
        const limits = offerLimits(offer, locale);
        return (
          <article key={offer.id} className="grid content-start gap-y-0 border-t-2 border-t-dtsc-bordeaux bg-dtsc-surface px-5 py-7 max-lg:rounded-label max-lg:shadow-control sm:px-7 lg:row-span-6 lg:grid-rows-subgrid">
            <h2 className="text-xl font-semibold leading-7" lang={wording.nameLang}>{wording.name}</h2>
            <p className="mt-2 text-dtsc-muted">
              <span className="block text-5xl font-semibold leading-tight tracking-tight text-dtsc-ink lg:text-6xl lg:leading-tight">{offer.priceUsd === 0 ? copy.free : `${formatPublicNumber(offer.priceUsd, locale)} USD`}</span>
              <span className={cn("text-base", offer.priceUsd === 0 && "invisible")} aria-hidden={offer.priceUsd === 0 || undefined}>{copy.perMonth}</span>
            </p>
            <p className="mt-3 leading-7" lang={wording.descriptionLang}>{wording.description}</p>
            <dl className="mt-6">
              {limits.map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-5 border-t border-dtsc-ledger py-2.5 text-base leading-6">
                  <dt className="text-dtsc-muted">{label}</dt>
                  <dd className="text-right font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <div className="border-t border-dtsc-ledger pt-4 text-base leading-6">
              <h3 className="font-semibold">{copy.includes}</h3>
              <ul className="mt-2 space-y-2 text-dtsc-muted">{wording.highlights.map((highlight) => <li key={highlight}>{highlight}</li>)}</ul>
              <h3 className="mt-4 font-semibold">{copy.assistant}</h3>
              <p className="mt-1 text-dtsc-muted">{wording.aiMode}</p>
            </div>
            <Link href={offer.priceUsd === 0 ? buildUrlForHostType("account", "/auth/sign-up") : getSignInUrl("/billing")} className={cn(publicAction.navy, "mt-7 self-end")}>
              {offer.priceUsd === 0 ? copy.createAccount : copy.choosePlan}<span className="sr-only">{` : ${wording.name}`}</span>
            </Link>
          </article>
        );
      })}
    </div>
  );
}

export default async function PricingPage() {
  const [catalog, locale] = await Promise.all([getPublishedBillingCatalog(), getPublicLocale()]);
  const copy = pricingCopy[locale];
  const { questions } = await getSiteContent(locale);
  const own = copy.questions.items.map(({ question, answer }, index) => ({ id: `pricing-${index}`, question, answer: [answer] }));
  const tabs = (["ORGANIZATION", "PERSONAL"] as const).map((audience) => ({
    id: audience, label: copy.audiences[audience], content: <>
      <OfferSheet offers={catalog.offers.filter((offer) => offer.audience === audience)} locale={locale} />
      <p className="mt-6 max-w-[52rem] text-base leading-6 text-dtsc-muted">{copy.notes[audience]}</p>
    </>,
  }));

  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} overlap />
        <div className="flow-root bg-dtsc-mist">
          <div className={cn(publicColumn, "pb-14 sm:pb-20")}>
            <OfferTabs label={copy.choose} tabs={tabs} />
          </div>
        </div>

        <PublicSection ground="paper" titleId="pricing-project" className="flex flex-wrap items-center justify-between gap-x-16 gap-y-7">
          <div className="min-w-0 basis-full lg:basis-[40rem]">
            <h2 id="pricing-project" className="dtsc-h2 max-w-[14em]">{copy.project.title}</h2>
            <p className="mt-5 max-w-[34rem] text-xl leading-8">{copy.project.text}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <PublicLink locale={locale} href="/contact#contact" className={publicAction.navy}>{copy.project.action}</PublicLink>
            <Link href={getSignInUrl("/billing")} className={publicAction.link}>{copy.project.subscription}</Link>
          </div>
        </PublicSection>

        <PublicQuestions title={copy.questions.title} items={[...own, ...questions.pricing]}>
          <PublicLink locale={locale} href="/conditions-utilisation" className={cn(publicAction.link, "mt-4")}>{copy.questions.terms}</PublicLink>
        </PublicQuestions>
      </div>
      <PublicFooter />
    </main>
  );
}
