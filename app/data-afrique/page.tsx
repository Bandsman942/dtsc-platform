import type { Metadata } from "next";
import { InfoPage } from "@/components/public/info-page";
import { getPublicPage } from "@/lib/public-content-en";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/data-afrique", { fr: publicPagesMetadata.fr.data, en: publicPagesMetadata.en.data });

export default async function DataAfriquePage() {
  const locale = await getPublicLocale();
  return <InfoPage {...getPublicPage("data", locale)} contentLocale={locale} />;
}
