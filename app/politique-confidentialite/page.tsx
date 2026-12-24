import type { Metadata } from "next";
import { LegalPage } from "@/components/public/legal-page";
import { legalPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/politique-confidentialite", { fr: legalPagesMetadata.fr.privacy, en: legalPagesMetadata.en.privacy });

export default async function PrivacyPage() {
  return <LegalPage page="privacy" locale={await getPublicLocale()} />;
}
