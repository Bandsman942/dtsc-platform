import type { Metadata } from "next";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, publicColumn, PublicPageHeader, PublicSection } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { SectorFinder } from "@/components/public/site/sector-finder";
import { getSiteContent } from "@/lib/public-content/get-site-content";
import { sectorsCopy } from "@/lib/public-i18n/sectors";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { cn } from "@/lib/utils";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/secteurs", { fr: sectorsCopy.fr.metadata, en: sectorsCopy.en.metadata });

export default async function SecteursPage() {
  const locale = await getPublicLocale();
  const copy = sectorsCopy[locale];
  const { photos } = await getSiteContent(locale);
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} overlap />
        <div className="flow-root bg-dtsc-mist">
          <div className={cn(publicColumn, "pb-14 sm:pb-20")}><SectorFinder copy={copy} photos={photos} locale={locale} /></div>
        </div>
        <PublicSection ground="paper" titleId="sectors-other">
          <h2 id="sectors-other" className="dtsc-h2 max-w-[16em]">{copy.other.title}</h2>
          <p className="mt-5 max-w-[38rem] text-xl leading-8">{copy.other.text}</p>
          <PublicLink locale={locale} href="/services" className={cn(publicAction.link, "mt-4")}>{copy.other.services}</PublicLink>
        </PublicSection>
      </div>
      <PublicFooter />
    </main>
  );
}
