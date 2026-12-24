import Image from "next/image";
import Link from "next/link";
import { VisitTracker } from "@/components/analytics/visit-tracker";
import { publicFontStyles } from "@/components/public/public-fonts";
import { PublicLink } from "@/components/public/public-link";
import { publicFooterLinks, publicNavigationLinks } from "@/components/public/public-links";
import { EnglishVersionNotice } from "@/components/public/public-language-notice";
import { PublicNav } from "@/components/public/public-nav";
import { PublicScrollAnimator } from "@/components/public/public-scroll-animator";
import { publicAction, publicColumn } from "@/components/public/public-section";
import { PublicSectionTarget } from "@/components/public/public-section-target";
import { identityCopyright, identityLocation, identitySlogan, identityWhatsappHref } from "@/lib/identity/dtsc-identity";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { getPublicLocale } from "@/lib/public-locale";
import { publicNavigationCopy } from "@/lib/public-navigation-i18n";
import { publicHref } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

/** The logo on its paper label: its colours need a white ground, in both themes. */
function LogoLabel({ name, priority = false }: { name: string; priority?: boolean }) {
  return (
    <span className="dtsc-logo-label">
      <span className="block border border-dtsc-gold px-2.5 py-1">
        <Image src="/brand/dtsc-logo-label.webp" alt={name} width={380} height={120} sizes="111px" priority={priority} className="h-[2.1875rem] w-auto" />
      </span>
    </span>
  );
}

export async function PublicHeader() {
  const [locale, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: publicFontStyles }} />
      <header lang={locale} className="dtsc-public-header dtsc-cloth sticky top-0 z-[90] border-b border-dtsc-gold">
        <PublicScrollAnimator />
        <PublicSectionTarget />
        <VisitTracker />
        <div className={cn(publicColumn, "flex items-center justify-between gap-4 py-2.5")}>
          <Link href={publicHref("/", locale)} className="shrink-0 rounded-label focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus">
            <LogoLabel name={identity.name} priority />
          </Link>
          <PublicNav locale={locale} />
        </div>
      </header>
      <EnglishVersionNotice />
    </>
  );
}

/** `call` ends the page with an invitation to talk. The contact page, which is that conversation, turns it off. */
export async function PublicFooter({ call = true }: { call?: boolean }) {
  const [locale, identity] = await Promise.all([getPublicLocale(), getDtscIdentity()]);
  const copy = publicNavigationCopy[locale];
  const contact = "inline-flex min-h-11 items-center break-all text-dtsc-cloth-muted transition-colors hover:text-white";
  return (
    <footer lang={locale}>
      {call ? (
        <div className="border-t border-dtsc-border bg-dtsc-surface">
          <div className={cn(publicColumn, "flex flex-wrap items-center justify-between gap-x-12 gap-y-7 py-14 sm:py-16")}>
            <div className="min-w-0 basis-full lg:basis-[44rem]">
              <p className="dtsc-hand dtsc-ruled text-xl sm:text-3xl">{copy.footer.call}</p>
              <p className="mt-4 text-lg leading-7 text-dtsc-muted">{copy.footer.callText}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <PublicLink locale={locale} href="/contact" className={publicAction.navy}>{copy.footer.expert}</PublicLink>
              <a href={identityWhatsappHref(identity)} className={publicAction.link}>{copy.footer.whatsapp}</a>
            </div>
          </div>
        </div>
      ) : null}
      <div className="dtsc-cloth border-t-[3px] border-double border-dtsc-gold">
        <div className={cn(publicColumn, "grid gap-x-16 gap-y-10 py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]")}>
          <div className="min-w-0">
            <span className="inline-block"><LogoLabel name={identity.name} /></span>
            <p className="mt-4 text-lg leading-7">{identitySlogan(identity, locale)}</p>
            <ul className="mt-3">
              <li><a href={identityWhatsappHref(identity)} className={contact}>{identity.whatsapp}</a></li>
              <li><a href={`mailto:${identity.email}`} className={contact}>{identity.email}</a></li>
              <li className="py-2.5 text-dtsc-cloth-muted">{identityLocation(identity, locale)}</li>
            </ul>
          </div>
          <nav aria-label={copy.footer.navigation}>
            <ul className="grid gap-x-8 min-[22rem]:grid-cols-2 sm:grid-cols-3">
              {[...publicNavigationLinks, ...publicFooterLinks].map((link) => (
                <li key={link.key} className="border-b border-dtsc-cloth-rule">
                  <PublicLink locale={locale} href={link.href} className="flex min-h-12 items-center py-2 transition-colors hover:text-dtsc-gold-action">{copy.links[link.key]}</PublicLink>
                </li>
              ))}
            </ul>
          </nav>
          <p className="text-sm leading-6 text-dtsc-cloth-muted lg:col-span-2">{identityCopyright(identity, locale)}</p>
        </div>
      </div>
    </footer>
  );
}
