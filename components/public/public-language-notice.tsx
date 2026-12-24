import { englishVersionNotice, legalTranslationNotice } from "@/lib/public-i18n/shared";
import { getPreferredPublicLocale, getPublicLocale, getPublicPath } from "@/lib/public-locale";
import { isTranslatedPublicPath, publicHref } from "@/lib/public-urls";

const noticeClass = "pt-2 sm:pt-0 border-b border-dtsc-border bg-dtsc-soft px-4 text-center text-sm font-medium text-dtsc-ink sm:px-6";
const linkClass = "inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4";

/** Offers the English address to a visitor who prefers English and landed on a French page. Never redirects. */
export async function EnglishVersionNotice() {
  const [locale, preferred, path] = await Promise.all([getPublicLocale(), getPreferredPublicLocale(), getPublicPath()]);
  if (locale !== "fr" || preferred !== "en" || !path || !isTranslatedPublicPath(path)) return null;
  return (
    <p lang="en" className={noticeClass}>
      {englishVersionNotice.text}{" "}
      {/* A full load, like the language button: the document declares its language in the root layout. */}
      <a href={publicHref(path, "en")} hrefLang="en" className={linkClass}>{englishVersionNotice.link}</a>
    </p>
  );
}

/** On an English legal page: it is a translation, with a link to the French text that applies. */
export async function LegalTranslationNotice() {
  const [locale, path] = await Promise.all([getPublicLocale(), getPublicPath()]);
  if (locale !== "en" || !path) return null;
  return (
    <p lang="en" className={noticeClass}>
      {legalTranslationNotice.text}{" "}
      <a href={publicHref(path, "fr")} hrefLang="fr" className={linkClass}>{legalTranslationNotice.link}</a>
    </p>
  );
}
