import type { Metadata } from "next";
import { PublicLink } from "@/components/public/public-link";
import { publicColumn, PublicPageHeader, PublicSection, RuledList } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { servicesCopy } from "@/lib/public-i18n/services";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { servicePath, type ServiceId } from "@/lib/public-urls";

/** Sections of the former single page. Links already shared, such as /services#formations, still land on the right line. */
const sectionIds: Record<ServiceId, string> = {
  data: "data-bi", ai: "intelligence-artificielle", applications: "solutions-digitales", audit: "audit-optimisation",
  training: "formations", marketing: "marketing-digital", printing: "imprimerie-numerique",
};

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/services", { fr: servicesCopy.fr.metadata, en: servicesCopy.en.metadata });

export default async function ServicesPage() {
  const locale = await getPublicLocale();
  const copy = servicesCopy[locale];
  return (
    <main lang={locale} className="min-h-screen overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
      <PublicHeader />
      <div>
        <PublicPageHeader title={copy.title} lead={copy.lead} overlap />
        <div className="bg-dtsc-mist">
          <ul aria-label={copy.page.choose} className={publicColumn}>
            {copy.items.map(({ id, quote, name, answer }) => (
              <li key={id} id={sectionIds[id]} className="relative -top-9 scroll-mt-28 border-b border-dtsc-ledger bg-dtsc-surface first:rounded-t-label">
                <PublicLink locale={locale} href={servicePath(id)} className="group grid items-center gap-x-10 gap-y-2 px-5 py-6 transition-colors hover:bg-dtsc-soft focus-visible:relative focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-dtsc-focus sm:px-8 lg:grid-cols-[1fr_1.25fr] lg:px-10">
                  <p className="dtsc-hand text-balance text-base leading-8 sm:text-lg sm:leading-9">{quote}</p>
                  <div className="min-w-0">
                    <h2 className="text-2xl font-semibold leading-8 tracking-tight group-hover:underline group-hover:decoration-dtsc-gold group-hover:underline-offset-4 lg:text-3xl lg:leading-9">{name}</h2>
                    <p className="mt-1.5 text-pretty text-dtsc-muted">{answer}</p>
                  </div>
                </PublicLink>
              </li>
            ))}
          </ul>
        </div>
        <PublicSection ground="paper" titleId="services-rules" className="grid gap-x-20 gap-y-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h2 id="services-rules" className="dtsc-h2 max-w-[12em]">{copy.rules.title}</h2>
            <p className="mt-6 max-w-[32rem] text-xl leading-8">{copy.rules.text}</p>
          </div>
          <RuledList items={copy.rules.items} />
        </PublicSection>
      </div>
      <PublicFooter />
    </main>
  );
}
