import Link from "next/link";
import { LayoutDashboard, LifeBuoy } from "lucide-react";
import type { ReactNode } from "react";
import { DtscLogo } from "@/components/brand/dtsc-logo";
import { ProductNavigation } from "@/components/layout/product-navigation";
import { ProductPreferencesControls } from "@/components/layout/product-preferences-controls";
import { LocaleProvider } from "@/components/i18n/locale-provider";
import { ContextualBackButton, ContextualNavigationHistory } from "@/components/workspace/contextual-back-button";
import { getDashboardUrl, getPublicUrl, getSignInUrl } from "@/lib/domains";
import { publicHref } from "@/lib/public-urls";

type SupportProductShellProps = {
  children: ReactNode;
  authenticated?: boolean;
  isDtscInternal?: boolean;
  locale?: "fr" | "en";
};

export function SupportProductShell({
  children,
  authenticated = false,
  isDtscInternal = false,
  locale = "fr",
}: SupportProductShellProps) {
  return (
    <div className="min-h-screen bg-dtsc-page text-dtsc-ink">
      <header data-support-header className="sticky top-0 z-[85] border-b border-dtsc-border bg-dtsc-surface">
        <div className="mx-auto flex max-w-[92rem] items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-1 sm:gap-4">
            {authenticated ? (
              <div data-app-header-back className="shrink-0">
                <LocaleProvider locale={locale}>
                  <ContextualNavigationHistory />
                  <ContextualBackButton compact />
                </LocaleProvider>
              </div>
            ) : null}
            <div className="min-w-0">
              <DtscLogo href={getPublicUrl(publicHref("/", locale))} />
            </div>
            <span className="hidden h-8 w-px bg-dtsc-border sm:block" aria-hidden="true" />
            <div className="hidden sm:block">
              <p className="text-sm font-semibold text-dtsc-ink">Support DTSC</p>
              <p className="text-xs text-dtsc-muted">
                {locale === "en" ? "Help and resolution" : "Assistance et résolution"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {authenticated ? (
              <Link
                href={getDashboardUrl()}
                className="hidden min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-dtsc-muted transition hover:bg-dtsc-soft hover:text-dtsc-blue md:inline-flex"
              >
                <LayoutDashboard className="h-4 w-4" /> {locale === "en" ? "Dashboard" : "Tableau de bord"}
              </Link>
            ) : (
              <Link
                href={getSignInUrl("/support")}
                className="rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover px-4 py-2 text-sm font-semibold text-dtsc-action-text transition"
              >
                {locale === "en" ? "Sign in" : "Se connecter"}
              </Link>
            )}
            <div className="shrink-0 [&_button]:min-w-11"><ProductPreferencesControls /></div>
          </div>
        </div>
      </header>

      <div className="dtsc-support-main mx-auto max-w-[92rem] px-4 py-6 sm:px-6 lg:px-8">
        {children}
        {authenticated ? (
          <ProductNavigation
            currentHostType="support"
            authenticated
            isDtscInternal={isDtscInternal}
            locale={locale}
            className="mt-8 border-t border-dtsc-border pt-6"
          />
        ) : null}
      </div>

      <footer className="mt-10 border-t border-dtsc-border bg-dtsc-surface px-4 py-6 text-center text-xs text-dtsc-muted">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-4">
          <LifeBuoy className="h-4 w-4" />
          <span>Support DTSC</span>
          <Link href={getPublicUrl(publicHref("/ressources", locale))} className="hover:text-dtsc-blue">
            {locale === "en" ? "Public resources" : "Ressources publiques"}
          </Link>
          <Link href={getPublicUrl(publicHref("/contact", locale))} className="hover:text-dtsc-blue">
            {locale === "en" ? "Contact us" : "Contact général"}
          </Link>
          <Link href={getPublicUrl(publicHref("/politique-confidentialite", locale))} className="hover:text-dtsc-blue">
            {locale === "en" ? "Privacy" : "Confidentialité"}
          </Link>
        </div>
      </footer>
    </div>
  );
}
