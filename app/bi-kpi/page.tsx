import type { Metadata } from "next";
import { InfoPage } from "@/components/public/info-page";
import { getPublicPage } from "@/lib/public-content-en";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/bi-kpi", { fr: publicPagesMetadata.fr.bi, en: publicPagesMetadata.en.bi });

export default async function BiKpiPage() {
  const locale = await getPublicLocale();
  return <InfoPage {...getPublicPage("bi", locale)} contentLocale={locale} />;
}
