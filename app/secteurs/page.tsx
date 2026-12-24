import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { getPublicLongPage } from "@/lib/public-site-en";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/secteurs", { fr: publicPagesMetadata.fr.secteurs, en: publicPagesMetadata.en.secteurs });

export default async function SecteursPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getPublicLongPage("secteurs", locale)} contentLocale={locale} />;
}
