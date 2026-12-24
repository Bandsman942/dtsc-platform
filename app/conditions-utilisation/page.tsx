import type { Metadata } from "next";
import { LegalPage } from "@/components/public/legal-page";
import { legalPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/conditions-utilisation", { fr: legalPagesMetadata.fr.terms, en: legalPagesMetadata.en.terms });

export default async function TermsPage() {
  return <LegalPage page="terms" locale={await getPublicLocale()} />;
}
