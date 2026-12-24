import { publicCompanyPagesEn } from "@/lib/public-site-company-en";
import { publicLongPages, type PublicLongPage } from "@/lib/public-site";

export type PublicLongPageKey = "secteurs" | "projets" | "about";

export const publicLongPagesEn: Record<PublicLongPageKey, PublicLongPage> = {
  ...publicCompanyPagesEn,
};

export function getPublicLongPage(key: PublicLongPageKey, locale: "fr" | "en"): PublicLongPage {
  return locale === "en" ? publicLongPagesEn[key] : publicLongPages[key];
}
