import { cookies, headers } from "next/headers";
import { preferredPublicLocale, PUBLIC_LOCALE_HEADER, PUBLIC_PATH_HEADER } from "@/lib/public-urls";

export type PublicLocale = "fr" | "en";

/** Language the visitor prefers, whatever the address: saved choice first, then the browser's. */
export async function getPreferredPublicLocale(): Promise<PublicLocale> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return preferredPublicLocale(cookieStore.get("dtsc_locale")?.value || cookieStore.get("NEXT_LOCALE")?.value, headerStore.get("accept-language"));
}

/** Language of the page: its address on the public website (/en/…), the visitor's preference elsewhere. */
export async function getPublicLocale(): Promise<PublicLocale> {
  const fromAddress = (await headers()).get(PUBLIC_LOCALE_HEADER);
  return fromAddress === "fr" || fromAddress === "en" ? fromAddress : getPreferredPublicLocale();
}

/** French address of the current public page, without the language prefix. */
export async function getPublicPath() {
  return (await headers()).get(PUBLIC_PATH_HEADER);
}
