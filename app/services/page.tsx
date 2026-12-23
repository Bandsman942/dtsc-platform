import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { servicePagesMetadata } from "@/lib/public-i18n/service-pages";
import { getPublicLocale } from "@/lib/public-locale";
import { getServicePage } from "@/lib/public-site-en";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getPublicLocale();
  return { ...servicePagesMetadata[locale].services, alternates: { canonical: "/services" } };
}

export default async function ServicesPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getServicePage("services", locale)} contentLocale={locale} />;
}
