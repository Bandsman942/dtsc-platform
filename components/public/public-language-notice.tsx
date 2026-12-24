import { englishVersionNotice, frenchOnlyNotice } from "@/lib/public-i18n/shared";
import { getPreferredPublicLocale, getPublicLocale, getPublicPath, type PublicLocale } from "@/lib/public-locale";
import { isTranslatedPublicPath, publicHref } from "@/lib/public-urls";

const noticeClass = "border-b border-dtsc-border bg-dtsc-soft px-4 text-center text-sm font-medium text-dtsc-ink sm:px-6";

/** Tells a reader of the English website that the page below still only exists in French (legal pages). */
export async function PublicLanguageNotice({ contentLocale }: { contentLocale: PublicLocale }) {
  if (contentLocale !== "fr" || (await getPublicLocale()) !== "en") return null;
  return <p lang="en" className={`${noticeClass} py-3`}>{frenchOnlyNotice}</p>;
}

/** Offers the English address to a visitor who prefers English and landed on a French page. Never redirects. */
export async function EnglishVersionNotice() {
  const [locale, preferred, path] = await Promise.all([getPublicLocale(), getPreferredPublicLocale(), getPublicPath()]);
  if (locale !== "fr" || preferred !== "en" || !path || !isTranslatedPublicPath(path)) return null;
  return (
    <p lang="en" className={`${noticeClass} pt-2 sm:pt-0`}>
      {englishVersionNotice.text}{" "}
      {/* A full load, like the language button: the document declares its language in the root layout. */}
      <a href={publicHref(path, "en")} hrefLang="en" className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4">{englishVersionNotice.link}</a>
    </p>
  );
}
