import type { Metadata } from "next";
import { InfoPage } from "@/components/public/info-page";
import { legalPages, legalSources } from "@/lib/public-content";
import { legalPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { publicPageMetadata } from "@/lib/public-page-metadata";

// The text only exists in French: the title too, whatever the menus' language.
export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/politique-cookies", { fr: legalPagesMetadata.cookies, en: legalPagesMetadata.cookies });

export default function CookiePolicyPage() {
  return <InfoPage {...legalPages.cookies} sourceList={legalSources} />;
}
