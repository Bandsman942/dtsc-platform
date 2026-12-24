import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { dtsc } from "@/lib/dtsc";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { getPublicLongPage } from "@/lib/public-site-en";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/a-propos", { fr: publicPagesMetadata.fr.about, en: publicPagesMetadata.en.about });

export default async function AProposPage() {
  const locale = await getPublicLocale();
  return (
    <>
      <CorporatePage page={getPublicLongPage("about", locale)} contentLocale={locale} />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "Organization",
            name: dtsc.fullName,
            alternateName: dtsc.name,
            url: `https://${dtsc.website}`,
            email: dtsc.email,
            slogan: { fr: dtsc.slogan, en: dtsc.sloganEn }[locale],
            address: dtsc.location,
          }),
        }}
      />
    </>
  );
}
