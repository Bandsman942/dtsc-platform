import { cookies, headers } from "next/headers";

/** Language of the public header and footer: saved choice first, then the browser's. */
export async function getPublicLocale(): Promise<"fr" | "en"> {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const saved = cookieStore.get("dtsc_locale")?.value || cookieStore.get("NEXT_LOCALE")?.value;
  if (saved === "fr" || saved === "en") return saved;
  return headerStore.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "fr";
}
