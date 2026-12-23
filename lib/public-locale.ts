import { cookies, headers } from "next/headers";

export type PublicLocale = "fr" | "en";

/** Language of the public website: saved choice first, then the browser's. */
export async function getPublicLocale(): Promise<PublicLocale> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const saved = cookieStore.get("dtsc_locale")?.value || cookieStore.get("NEXT_LOCALE")?.value;
  if (saved === "fr" || saved === "en") return saved;
  return headerStore.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "fr";
}
