import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { getPublicLongPage } from "@/lib/public-site-en";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...publicPagesMetadata[locale].solutions, alternates: { canonical: "/solutions" } };
}

export default async function SolutionsPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getPublicLongPage("solutions", locale)} contentLocale={locale} />;
}
