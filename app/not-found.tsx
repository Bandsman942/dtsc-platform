import { cookies, headers } from "next/headers";
import Link from "next/link";
import { DtscFooter } from "@/components/layout/dtsc-footer";
import { PublicLink } from "@/components/public/public-link";
import { publicAction, PublicPageHeader } from "@/components/public/public-section";
import { PublicFooter, PublicHeader } from "@/components/public/public-shell";
import { Button } from "@/components/ui/button";
import { getCurrentHostType, getDashboardUrl } from "@/lib/domains";
import { publicSharedCopy } from "@/lib/public-i18n/shared";
import { getPublicLocale } from "@/lib/public-locale";
import { SESSION_COOKIE } from "@/lib/session";

const destinations = [["home", "/"], ["services", "/services"], ["resources", "/ressources"], ["contact", "/contact"]] as const;

/** A visitor of the public site has no dashboard: the page leads back to the site. The products keep theirs. */
export default async function NotFound() {
  const [requestHeaders, cookieStore, locale] = await Promise.all([headers(), cookies(), getPublicLocale()]);
  const host = getCurrentHostType(requestHeaders.get("host"));
  if (host === "public" || (host === "local" && !cookieStore.has(SESSION_COOKIE))) {
    const copy = publicSharedCopy[locale].notFound;
    return (
      <main lang={locale} className="flex min-h-screen flex-col overflow-x-clip bg-dtsc-page text-lg leading-7 text-dtsc-ink">
        <PublicHeader />
        <div className="dtsc-cloth flex-1">
          <PublicPageHeader title={copy.title} lead={copy.text}>
            {destinations.map(([key, href], index) => <PublicLink key={key} locale={locale} href={href} className={index ? publicAction.clothLink : publicAction.gold}>{copy.links[key]}</PublicLink>)}
          </PublicPageHeader>
        </div>
        <PublicFooter call={false} />
      </main>
    );
  }
  // French unless the person chose English: the products never follow the browser.
  const product = publicSharedCopy[cookieStore.get("dtsc_locale")?.value === "en" ? "en" : "fr"].productNotFound;
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-dtsc-page px-4 text-dtsc-ink">
      <div className="dtsc-panel max-w-md p-8 text-center">
        <p className="text-sm font-semibold text-dtsc-muted">404</p>
        <h1 className="mt-3 text-3xl font-semibold text-dtsc-ink">{product.title}</h1>
        <p className="mt-4 text-dtsc-muted">{product.text}</p>
        <Button asChild className="mt-6"><Link href={getDashboardUrl()}>{product.back}</Link></Button>
      </div>
      <div className="mt-8"><DtscFooter compact /></div>
    </main>
  );
}
