import type { Metadata } from "next";
import { InfoPage } from "@/components/public/info-page";
import { getPublicPage } from "@/lib/public-content-en";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...publicPagesMetadata[locale].ai, alternates: { canonical: "/ia-entreprise" } };
}

export default async function IaEntreprisePage() {
  const locale = await getPublicLocale();
  return <InfoPage {...getPublicPage("ai", locale)} contentLocale={locale} />;
}
