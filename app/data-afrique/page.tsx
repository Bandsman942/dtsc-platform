import type { Metadata } from "next";
import { InfoPage } from "@/components/public/info-page";
import { getPublicPage } from "@/lib/public-content-en";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...publicPagesMetadata[locale].data, alternates: { canonical: "/data-afrique" } };
}

export default async function DataAfriquePage() {
  const locale = await getPublicLocale();
  return <InfoPage {...getPublicPage("data", locale)} contentLocale={locale} />;
}
