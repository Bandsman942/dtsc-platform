import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { servicePagesMetadata } from "@/lib/public-i18n/service-pages";
import { getPublicLocale } from "@/lib/public-locale";
import { getServicePage } from "@/lib/public-site-en";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...servicePagesMetadata[locale].solutions, alternates: { canonical: "/solutions" } };
}

export default async function SolutionsPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getServicePage("solutions", locale)} contentLocale={locale} />;
}
