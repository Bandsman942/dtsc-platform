import type { Metadata } from "next";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { PagePhoto } from "@/components/public/site/page-photo";
import { Team } from "@/components/public/site/team";
import { identityStructuredData, jsonLd, withIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { aboutCopy } from "@/lib/public-i18n/about";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/a-propos", { fr: aboutCopy.fr.metadata, en: aboutCopy.en.metadata });

export default async function AProposPage() {
  const [locale, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  const copy = withIdentity(aboutCopy[locale], identity);
  const { photos, team } = await getSiteContent(locale);
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title.replace("{city}", identity.city)} lead={copy.lead} />
        <PublicSection ground="paper" titleId="about-why" className={cn("grid items-center gap-x-20 gap-y-10", photos.about ? "lg:grid-cols-[1.2fr_1fr]" : "lg:grid-cols-[1fr_1.3fr] lg:items-start")}>
          {photos.about ? <PagePhoto photo={photos.about} sizes="(min-width: 1024px) 55vw, 100vw" className="aspect-[4/3]" /> : <h2 id="about-why" className="dtsc-h2">{copy.why.title}</h2>}
          <div>
            {photos.about ? <h2 id="about-why" className="dtsc-h2 mb-6">{copy.why.title}</h2> : null}
            <div className="max-w-[40rem] space-y-4 text-xl leading-8">{copy.why.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
            <PublicLink locale={locale} href="/services" className={cn(publicAction.link, "mt-4")}>{copy.why.services}</PublicLink>
          </div>
        </PublicSection>
        <PublicSection ground="cloth" titleId="about-rules">
          <p className="max-w-[24em] text-balance text-2xl font-semibold leading-9 !text-dtsc-gold-action sm:text-3xl sm:leading-10">{copy.ambition}</p>
          <h2 id="about-rules" className="dtsc-h2 mt-14 lg:mt-20">{copy.rules.title}</h2>
          <ul className="mt-9 grid gap-x-11 gap-y-8 sm:grid-cols-2 lg:mt-11 lg:grid-cols-4">
            {copy.rules.items.map((rule) => (
              <li key={rule.title} className="border-t border-dtsc-gold pt-4">
                <h3 className="text-xl font-semibold leading-7">{rule.title}</h3>
                <p className="mt-1.5 text-dtsc-cloth-muted">{rule.text}</p>
              </li>
            ))}
          </ul>
        </PublicSection>
        <PublicSection ground="mist" id="team" titleId="about-team">
          <h2 id="about-team" className="dtsc-h2">{copy.team.title}</h2>
          <Team members={team} copy={copy.team} locale={locale} />
        </PublicSection>
      </div>
      <PublicFooter />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "Organization", ...identityStructuredData(identity, locale), url: `https://${identity.website}` })}
      />
    </main>
  );
}
