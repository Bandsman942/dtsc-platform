import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { getPublicLongPage } from "@/lib/public-site-en";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...publicPagesMetadata[locale].secteurs, alternates: { canonical: "/secteurs" } };
}

export default async function SecteursPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getPublicLongPage("secteurs", locale)} contentLocale={locale} />;
}
