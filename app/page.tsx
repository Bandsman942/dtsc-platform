import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { LedgerCarousel } from "@/components/public/home/ledger-carousel";
import { NeedFinder } from "@/components/public/home/need-finder";
import { LazyPublicAgent } from "@/components/public/lazy-public-agent";
import { PublicLink } from "@/components/public/public-link";
import { PublicSection, publicAction, publicColumn } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { LogoStrip } from "@/components/public/site/logo-strip";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { Testimonials } from "@/components/public/site/testimonials";
import { PublicPWAInstallCard } from "@/components/pwa/public-pwa-install-card";
import { getAppBaseUrl, getDashboardUrl } from "@/lib/domains";
import { publicDocumentationHomeCopy } from "@/lib/public-documentation-home-i18n";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { publicHomeCopy } from "@/lib/public-i18n/home";
import { siteSectionsCopy } from "@/lib/public-i18n/site-sections";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/", { fr: publicHomeCopy.fr.metadata, en: publicHomeCopy.en.metadata });

const covers = { sante: "bg-dtsc-navy", commerce: "bg-dtsc-gold", assurances: "bg-dtsc-bordeaux-cover" } as const;

export default async function HomePage() {
  const lang = await getPublicLocale();
  const copy = publicHomeCopy[lang];
  const site = await getSiteContent(lang);
  const siteCopy = siteSectionsCopy[lang];
  const docCopy = publicDocumentationHomeCopy[lang];

  return (
    <main lang={lang} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />

      {/* Sections of this page appear at once: the wrapper keeps them out of the scroll animation of the older pages. */}
      <div>
        <div className="dtsc-cloth">
          <div className={cn(publicColumn, "pt-10 sm:pt-14 lg:pt-16")}>
            <h1 className="dtsc-hero-title">
              <span className="block">{copy.hero.title[0]}</span> <span className="block">{copy.hero.title[1]}</span>
            </h1>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-x-12 gap-y-6 lg:mt-9">
              <p className="max-w-[42rem] text-pretty leading-7 sm:text-xl sm:leading-8">{copy.hero.lead}</p>
              <PublicLink locale={lang} href="/contact" className={cn(publicAction.gold, "min-h-14")}>{copy.hero.action}</PublicLink>
            </div>
            <div className="mt-9 lg:mt-12"><LedgerCarousel copy={{ ...copy.ledger, pages: site.registers }} /></div>
          </div>
        </div>

        <LogoStrip title={siteCopy.clients} titleId="site-clients" logos={site.clients} copy={siteCopy} />
        <LogoStrip title={siteCopy.partners} titleId="site-partners" logos={site.partners} copy={siteCopy} />

        <PublicSection ground="mist" titleId="home-needs">
          <h2 id="home-needs" className="dtsc-h2 max-w-[15em]">{copy.needs.title}</h2>
          <div className="mt-9 lg:mt-12"><NeedFinder items={copy.needs.items} receive={copy.needs.receive} locale={lang} /></div>
        </PublicSection>

        <PublicSection ground="cloth" id="dtsc-platform" titleId="home-platform">
          <h2 id="home-platform" className="dtsc-h2 max-w-[14em]">{copy.platform.title}</h2>
          <div className="mt-9 grid items-start gap-x-16 gap-y-12 lg:mt-12 lg:grid-cols-2">
            <ul>
              {copy.platform.items.map((item) => (
                <li key={item.after} className="grid min-h-20 grid-cols-2 lg:min-h-28 items-center gap-x-5 border-b border-dtsc-cloth-rule py-3">
                  <s className="dtsc-hand text-base leading-8 text-dtsc-cloth-muted decoration-dtsc-gold decoration-2">{item.before}</s>
                  <div>
                    <h3 className="text-xl font-semibold leading-7 sm:text-2xl">{item.after}</h3>
                    <p className="text-base leading-6 text-dtsc-cloth-muted">{item.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div>
              <figure>
                <Image src={`/brand/dtsc-platform-stock-${lang}.webp`} alt={copy.platform.screen} width={1280} height={960} sizes="(min-width: 1024px) 45vw, 100vw" className="h-auto w-full rounded-label border border-dtsc-gold" />
                <figcaption className="mt-3 text-sm leading-6 text-dtsc-cloth-muted">{copy.platform.caption}</figcaption>
              </figure>
              <PublicPWAInstallCard locale={lang} />
              <p className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
                <PublicLink locale={lang} href="/dtsc-platform" className={publicAction.gold}>{copy.platform.discover}</PublicLink>
                <PublicLink locale={lang} href="/tarifs" className={publicAction.clothLink}>{copy.platform.prices}</PublicLink>
                <Link href={getDashboardUrl()} className={publicAction.clothLink}>{copy.platform.open}</Link>
              </p>
            </div>
          </div>
          <div className="mt-12 border-t border-dtsc-cloth-rule pt-5 text-base">
            <p><strong className="font-semibold">{copy.platform.help}</strong> <span className="text-dtsc-cloth-muted">{docCopy.title}</span></p>
            <p className="mt-1 flex flex-wrap gap-x-7">
              <PublicLink locale={lang} href="/documentation" className={publicAction.clothLink}>{docCopy.hero}</PublicLink>
              <PublicLink locale={lang} href="/documentation?audience=users" className={publicAction.clothLink}>{docCopy.userGuides}</PublicLink>
              <PublicLink locale={lang} href="/documentation?audience=developers" className={publicAction.clothLink}>{docCopy.developers}</PublicLink>
              <Link href={`${getAppBaseUrl()}/install`} className={publicAction.clothLink}>{copy.platform.install}</Link>
            </p>
          </div>
        </PublicSection>

        <PublicSection ground="paper" titleId="home-industries">
          <h2 id="home-industries" className="dtsc-h2 max-w-[14em]">{copy.industries.title}</h2>
          <div className="mt-9 grid gap-x-8 gap-y-10 md:grid-cols-3 lg:mt-12">
            {copy.industries.items.map((item) => (
              <article key={item.id} className="min-w-0">
                <div className={cn("dtsc-notebook min-h-64 py-8 pl-12 pr-6 md:min-h-80 lg:pl-14 lg:pr-9", covers[item.id as keyof typeof covers])}>
                  <p className="dtsc-hand rounded-label border-[3px] border-double border-dtsc-gold bg-dtsc-surface px-5 py-4 text-base leading-9">{item.quote}</p>
                </div>
                <h3 className="dtsc-h3 mt-5"><PublicLink locale={lang} href={item.href} className="hover:underline hover:decoration-dtsc-gold hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-dtsc-focus">{item.name}</PublicLink></h3>
                <p className="mt-2 text-dtsc-muted">{item.text}</p>
              </article>
            ))}
          </div>
          <PublicLink locale={lang} href="/secteurs" className={cn(publicAction.link, "mt-7")}>{copy.industries.all}</PublicLink>
        </PublicSection>

        <PublicSection ground="soft" titleId="home-method" className="grid gap-x-20 gap-y-12 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <h2 id="home-method" className="dtsc-h2">{copy.method.title}</h2>
            <p className="mt-6 max-w-[34rem] text-xl leading-8">{copy.method.text}</p>
            <PublicLink locale={lang} href="/projets" className={cn(publicAction.link, "mt-4")}>{copy.method.projects}</PublicLink>
          </div>
          <div>
            <h3 className="dtsc-h3">{copy.method.stepsTitle}</h3>
            <ol className="mt-4">
              {copy.method.steps.map((step, index) => (
                <li key={step.title} className="flex gap-5 border-t border-dtsc-ink py-4">
                  <span className="dtsc-hand w-8 shrink-0 text-2xl leading-10" aria-hidden="true">{index + 1}</span>
                  <div><h4 className="text-xl font-semibold leading-7">{step.title}</h4><p className="text-dtsc-muted">{step.text}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </PublicSection>

        <PublicQuestions title={siteCopy.questions.home} items={site.questions.home} />
        <Testimonials items={site.testimonials} copy={siteCopy} locale={lang} />
      </div>

      <LazyPublicAgent locale={lang} />
      <PublicFooter />
    </main>
  );
}
