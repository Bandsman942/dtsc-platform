import { frenchOnlyNotice } from "@/lib/public-i18n/shared";
import { getPublicLocale, type PublicLocale } from "@/lib/public-locale";

/** Tells an English-speaking visitor that the page below still only exists in French (legal pages). */
export async function PublicLanguageNotice({ contentLocale }: { contentLocale: PublicLocale }) {
  if (contentLocale !== "fr" || (await getPublicLocale()) !== "en") return null;
  return (
    <p lang="en" className="border-b border-dtsc-border bg-dtsc-soft px-4 py-3 text-center text-sm font-medium text-dtsc-ink sm:px-6">
      {frenchOnlyNotice}
    </p>
  );
}
