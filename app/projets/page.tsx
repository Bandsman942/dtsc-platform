import type { Metadata } from "next";
import { CorporatePage } from "@/components/public/corporate-page";
import { publicPagesMetadata } from "@/lib/public-i18n/pages-metadata";
import { getPublicLocale } from "@/lib/public-locale";
import { publicPageMetadata } from "@/lib/public-page-metadata";
import { getPublicLongPage } from "@/lib/public-site-en";

export const generateMetadata = (): Promise<Metadata> => publicPageMetadata("/projets", { fr: publicPagesMetadata.fr.projets, en: publicPagesMetadata.en.projets });

export default async function ProjetsPage() {
  const locale = await getPublicLocale();
  return <CorporatePage page={getPublicLongPage("projets", locale)} contentLocale={locale} />;
}
