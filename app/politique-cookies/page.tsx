import type { Metadata } from "next";
import { LegalPage } from "@/components/public/legal-page";
import { legalPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/politique-cookies", { fr: legalPagesMetadata.fr.cookies, en: legalPagesMetadata.en.cookies });

export default async function CookiePolicyPage() {
  return <LegalPage page="cookies" locale={await getPublicLocale()} />;
}
