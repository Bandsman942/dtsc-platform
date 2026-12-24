import { Mail, MapPin, MessageCircleMore, Sparkles } from "lucide-react";
import { VisitTracker } from "@/components/analytics/visit-tracker";
import { DtscLogo } from "@/components/brand/dtsc-logo";
import { EnglishVersionNotice } from "@/components/public/public-language-notice";
import { PublicNav } from "@/components/public/public-nav";
import { PublicLink } from "@/components/public/public-link";
import { PublicScrollAnimator } from "@/components/public/public-scroll-animator";
import { PublicSectionTarget } from "@/components/public/public-section-target";
import { publicLegalGroup, publicNavigationGroups } from "@/components/public/public-links";
import { dtsc } from "@/lib/dtsc";
import { identityCopyright, identityLocation, identitySlogan, identityWhatsappHref, withIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getPublicLocale } from "@/lib/public-locale";
import { publicHref } from "@/lib/public-urls";
import { publicNavigationCopy } from "@/lib/public-navigation-i18n";

export async function PublicHeader() {
  const locale = await getPublicLocale();
  return (
    <>
      <header lang={locale} className="dtsc-public-header sticky top-0 z-[90] border-b border-dtsc-border/80 backdrop-blur-2xl">
        <PublicScrollAnimator />
        <PublicSectionTarget />
        <VisitTracker />
        <div className="mx-auto flex min-h-[4.125rem] max-w-[92rem] items-center justify-between gap-3 px-4 py-2 sm:gap-4 sm:px-6 lg:px-8">
          <div className="min-w-0 max-w-[min(68vw,19rem)] sm:max-w-sm">
            <DtscLogo href={publicHref("/", locale)} compactOnDesktop />
          </div>
          <PublicNav locale={locale} />
        </div>
      </header>
      <EnglishVersionNotice />
    </>
  );
}

export async function PublicFooter() {
  const [locale, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  const copy = publicNavigationCopy[locale];
  return (
    <footer lang={locale} className="relative overflow-hidden border-t border-dtsc-border bg-dtsc-surface">
      <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-sky-400 via-cyan-400 via-violet-500 to-amber-400" aria-hidden="true" />
      <div className="pointer-events-none absolute -left-28 top-16 h-72 w-72 rounded-full bg-cyan-400/10 blur-3xl" aria-hidden="true" />
      <div className="pointer-events-none absolute -right-28 bottom-8 h-80 w-80 rounded-full bg-violet-500/10 blur-3xl" aria-hidden="true" />

      <div className="relative mx-auto grid max-w-[92rem] gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:px-8 lg:py-16">
        <div>
          <DtscLogo href={publicHref("/", locale)} />
          <p className="mt-5 max-w-md text-sm leading-7 text-dtsc-muted">{withIdentity(locale === "en" ? dtsc.summaryEn : dtsc.summary, identity)}</p>
          <p className="mt-3 max-w-md text-sm leading-7 text-dtsc-muted">{copy.footer.platform}</p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-dtsc-border bg-dtsc-page px-3 py-2 text-xs font-black uppercase tracking-[0.14em] text-dtsc-blue">
            <Sparkles className="h-4 w-4 text-cyan-500" />
            {identitySlogan(identity, locale)}
          </div>
          <div className="mt-6 grid gap-3 text-sm text-dtsc-muted">
            <a href={`mailto:${identity.email}`} className="group flex min-h-11 items-center gap-3 transition hover:text-dtsc-blue">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-700 dark:text-cyan-300"><Mail className="h-4 w-4" /></span>
              <span className="min-w-0 break-all font-semibold">{identity.email}</span>
            </a>
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-300"><MapPin className="h-4 w-4" /></span>
              <span className="font-semibold">{identityLocation(identity, locale)}</span>
            </div>
            <a href={identityWhatsappHref(identity)} className="flex min-h-11 items-center gap-3 transition hover:text-dtsc-blue">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"><MessageCircleMore className="h-4 w-4" /></span>
              <span className="font-semibold">{identity.whatsapp}</span>
            </a>
          </div>
        </div>

        <nav aria-label={copy.footer.navigation} className="grid grid-cols-2 content-start gap-x-6 gap-y-8 sm:grid-cols-3">
          {[...publicNavigationGroups, publicLegalGroup].map((group) => (
            <div key={group.key} className="min-w-0">
              <p className="dtsc-label text-dtsc-ink">{copy.groups[group.key]}</p>
              <ul className="mt-2">
                {group.links.map((link) => (
                  <li key={link.href}>
                    <PublicLink locale={locale} href={link.href} className="inline-flex min-h-11 items-center py-1 text-sm font-semibold text-dtsc-muted transition-colors hover:text-dtsc-blue">
                      {copy.links[link.key]}
                    </PublicLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      <div className="relative border-t border-dtsc-border px-4 py-5">
        <div className="mx-auto flex max-w-[92rem] flex-col justify-between gap-3 text-xs font-semibold text-dtsc-muted sm:flex-row">
          <span>{identityCopyright(identity, locale)}</span>
          <span>{copy.footer.design}</span>
        </div>
      </div>
    </footer>
  );
}
