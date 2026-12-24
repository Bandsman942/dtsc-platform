import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { identityStructuredData, jsonLd, withIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { getPublicLongPage } from "@/lib/public-site-en";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/a-propos", { fr: publicPagesMetadata.fr.about, en: publicPagesMetadata.en.about });

export default async function AProposPage() {
  const [locale, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  return (
    <>
      <CorporatePage page={withIdentity(getPublicLongPage("about", locale), identity)} contentLocale={locale} />
      <script
        type="application/ld+json"
        suppressHydrationWarning
        dangerouslySetInnerHTML={jsonLd({ "@context": "https://schema.org", "@type": "Organization", ...identityStructuredData(identity, locale), url: `https://${identity.website}` })}
      />
    </>
  );
}
