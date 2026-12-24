import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, publicColumn, PublicPageHeader, PublicSection, RuledList } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PublicQuestions } from "@/components/public/site/public-questions";
import { buildUrlForHostType } from "@/lib/domains";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { platformCopy } from "@/lib/public-i18n/platform";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/dtsc-platform", { fr: platformCopy.fr.metadata, en: platformCopy.en.metadata });

export default async function PlatformPage() {
  const locale = await getPublicLocale();
  const copy = platformCopy[locale];
  const { questions } = await getSiteContent(locale);
  const own = copy.questions.items.map(({ question, answer }, index) => ({ id: `platform-${index}`, question, answer: [answer] }));
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} overlap>
          <Link href={buildUrlForHostType("account", "/auth/sign-up")} className={publicAction.gold}>{copy.start}</Link>
          <PublicLink locale={locale} href="/contact?service=dtsc-platform#contact" className={publicAction.clothLink}>{copy.demo}</PublicLink>
        </PublicPageHeader>

        <section aria-labelledby="platform-screens" className="flow-root bg-dtsc-mist">
          <div className={cn(publicColumn, "pb-14 sm:pb-20")}>
            <h2 id="platform-screens" className="sr-only">{copy.screens.title}</h2>
            <div className="relative -mt-10 grid items-start gap-6 lg:grid-cols-[1.55fr_1fr]">
              {(["dashboard", "stock"] as const).map((screen) => (
                <figure key={screen} className={cn("min-w-0", screen === "stock" && "lg:mt-24")}>
                  <Image src={`/brand/dtsc-platform-${screen}-${locale}.webp`} alt={copy.screens[screen].alt} width={1280} height={screen === "stock" ? 960 : 768} priority={screen === "dashboard"} sizes={screen === "stock" ? "(min-width: 1024px) 38vw, 100vw" : "(min-width: 1024px) 60vw, 100vw"} className="h-auto w-full rounded-label border border-dtsc-gold shadow-floating" />
                  <figcaption className="mt-3 text-base font-semibold">{copy.screens[screen].title}</figcaption>
                </figure>
              ))}
            </div>
            <p className="mt-4 text-base text-dtsc-muted">{copy.screens.caption}</p>
          </div>
        </section>

        <PublicSection ground="paper" titleId="platform-day">
          <h2 id="platform-day" className="dtsc-h2 max-w-[18em]">{copy.day.title}</h2>
          <ol className="mt-8 border-b border-dtsc-ledger lg:mt-10">
            {copy.day.items.map((item) => (
              <li key={item.hour} className="grid gap-x-10 gap-y-1 border-t border-dtsc-ledger py-6 sm:items-baseline sm:grid-cols-[7rem_1fr] lg:grid-cols-[8rem_1fr_1.4fr]">
                <span className="dtsc-hand text-2xl leading-8">{item.hour}</span>
                <h3 className="text-xl font-semibold leading-8 sm:text-2xl">{item.title}</h3>
                <p className="text-dtsc-muted sm:col-start-2 lg:col-start-3 lg:text-xl lg:leading-8">{item.text}</p>
              </li>
            ))}
          </ol>
        </PublicSection>

        <PublicSection ground="cloth" titleId="platform-modules">
          <h2 id="platform-modules" className="dtsc-h2 max-w-[18em]">{copy.modules.title}</h2>
          <ul className="mt-9 grid gap-x-11 gap-y-8 sm:grid-cols-2 lg:mt-11 lg:grid-cols-3">
            {copy.modules.items.map((item) => (
              <li key={item.title} className="border-t border-dtsc-gold pt-4">
                <h3 className="text-xl font-semibold leading-7">{item.title}</h3>
                <p className="mt-1.5 text-dtsc-cloth-muted">{item.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2">
            <span className="text-dtsc-cloth-muted">{copy.modules.note}</span>
            <PublicLink locale={locale} href="/tarifs" className={publicAction.clothLink}>{copy.modules.prices}</PublicLink>
          </p>
        </PublicSection>

        <PublicSection ground="mist" titleId="platform-data" className="grid gap-x-20 gap-y-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 id="platform-data" className="dtsc-h2 max-w-[11em]">{copy.data.title}</h2>
            <p className="mt-6 max-w-[30rem] text-xl leading-8">{copy.data.text}</p>
            <PublicLink locale={locale} href="/conditions-utilisation" className={cn(publicAction.link, "mt-3")}>{copy.data.terms}</PublicLink>
          </div>
          <RuledList items={copy.data.items} />
        </PublicSection>

        <PublicSection ground="paper" titleId="platform-begin">
          <h2 id="platform-begin" className="dtsc-h2">{copy.begin.title}</h2>
          <ol className="mt-8 grid gap-x-11 gap-y-8 md:grid-cols-3 lg:mt-10">
            {copy.begin.items.map((item, index) => (
              <li key={item.title}>
                <span aria-hidden="true" className="dtsc-hand block text-5xl leading-[1.6]">{index + 1}</span>
                <h3 className="mt-1 text-xl font-semibold leading-7">{item.title}</h3>
                <p className="mt-1.5 text-dtsc-muted">{item.text}</p>
              </li>
            ))}
          </ol>
          <PublicLink locale={locale} href="/documentation?audience=users" className={cn(publicAction.link, "mt-7")}>{copy.begin.guides}</PublicLink>
        </PublicSection>

        <PublicQuestions title={copy.questions.title} items={[...own, ...questions.platform]} />
      </div>
      <PublicFooter />
    </main>
  );
}
