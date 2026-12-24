"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProductPreferencesControls } from "@/components/layout/product-preferences-controls";
import { currentPage, publicFooterLinks, publicNavigationLinks } from "@/components/public/public-links";
import { PublicSearchDialog } from "@/components/public/public-search-dialog";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { getAppBaseUrl, getSignInUrl } from "@/lib/domains";
import { publicNavigationCopy } from "@/lib/public-navigation-i18n";
import { publicHref, splitPublicPath } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
const goldAction = `inline-flex min-h-11 items-center justify-center rounded-label bg-dtsc-gold-action px-4 font-semibold text-dtsc-on-accent transition-colors hover:bg-dtsc-gold-action-hover ${focusRing}`;
const quietAction = `inline-flex min-h-12 items-center justify-center gap-2 rounded-label border border-dtsc-cloth-rule px-3 text-center font-semibold text-white transition-colors hover:bg-white/10 ${focusRing}`;

export function PublicNav({ locale }: { locale: "fr" | "en" }) {
  const copy = publicNavigationCopy[locale];
  // The same page has a French and an English address: menus compare the part they share.
  const { path: pathname } = splitPublicPath(usePathname());
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const mobileLinks = [{ key: "home", href: "/" } as const, ...publicNavigationLinks, ...publicFooterLinks.slice(0, 2)];

  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;

    const triggerElement = triggerRef.current;
    const previousOverflow = document.body.style.overflow;
    const previousOverscroll = document.body.style.overscrollBehavior;
    document.body.style.overflow = "hidden";
    document.body.style.overscrollBehavior = "none";
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      // The search dialog opens above this menu and handles its own keys.
      if (!isTopmostModal(dialogRef.current)) return;
      if (event.key === "Escape") {
        setOpen(false);
        return;
      }

      if (dialogRef.current) containModalTab(event, dialogRef.current);
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.overscrollBehavior = previousOverscroll;
      document.removeEventListener("keydown", onKeyDown);
      triggerElement?.focus({ preventScroll: true });
    };
  }, [open]);

  const mobileNavigation = open && mounted
    ? createPortal(
        <div
          id="public-mobile-navigation"
          ref={dialogRef}
          className="dtsc-cloth fixed inset-0 z-[999] isolate flex h-[100dvh] min-h-[100dvh] w-screen flex-col overflow-hidden"
          role="dialog"
          aria-modal="true"
          aria-label={copy.mobileNavigation}
        >
          <div className="dtsc-safe-top flex shrink-0 items-center justify-between gap-4 border-b border-dtsc-gold px-4 pb-3 sm:px-6">
            <p className="text-xl font-semibold">{copy.menu}</p>
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              className={cn("inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-label border border-dtsc-gold transition-colors hover:bg-white/10", focusRing)}
              aria-label={copy.closeMenu}
            >
              <X className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-4 sm:px-6">
            <div className="mx-auto w-full max-w-3xl">
              <Link href={publicHref("/contact", locale)} onClick={() => setOpen(false)} className={cn(goldAction, "min-h-12 w-full")}>{copy.contact}</Link>
              <nav className="mt-3" aria-label={copy.sitePages}>
                <ul>
                  {mobileLinks.map((link) => {
                    const current = currentPage(link, pathname);
                    return (
                      <li key={link.key} className="border-b border-dtsc-cloth-rule">
                        <Link href={publicHref(link.href, locale)} onClick={() => setOpen(false)} aria-current={current} className={cn("flex min-h-12 items-center text-lg transition-colors hover:text-dtsc-gold-action", focusRing, current && "font-semibold text-dtsc-gold-action")}>
                          {link.key === "home" ? copy.home : copy.links[link.key]}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
              <div className="mt-5 grid grid-cols-2 gap-3">
                <Link href={getSignInUrl("/dashboard")} onClick={() => setOpen(false)} className={quietAction}>{copy.clientAccess}</Link>
                <Link href={`${getAppBaseUrl()}/install`} onClick={() => setOpen(false)} className={quietAction}>
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />{copy.install}
                </Link>
                <div className="col-span-2"><PublicSearchDialog locale={locale} /></div>
                <ProductPreferencesControls initialLocale={locale} publicSite />
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="flex min-w-0 items-center gap-3">
      <nav className="hidden xl:block" aria-label={copy.mainNavigation}>
        <ul className="flex items-center gap-x-4 whitespace-nowrap 2xl:gap-x-6">
          {publicNavigationLinks.map((link) => {
            const current = currentPage(link, pathname);
            return (
              <li key={link.key}>
                <Link href={publicHref(link.href, locale)} aria-current={current} className={cn("inline-flex min-h-11 items-center border-y-2 border-transparent text-body font-medium transition-colors hover:text-dtsc-gold-action 2xl:text-lead", focusRing, current && "border-b-dtsc-gold-action text-dtsc-gold-action")}>
                  {copy.links[link.key]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="hidden items-center gap-1 whitespace-nowrap border-l border-dtsc-cloth-rule pl-2 text-body xl:flex 2xl:gap-2 2xl:pl-4 2xl:text-lead">
        <PublicSearchDialog locale={locale} compact />
        <ProductPreferencesControls initialLocale={locale} publicSite />
        <Link href={getSignInUrl("/dashboard")} className={cn("inline-flex min-h-11 items-center px-2 text-dtsc-cloth-muted transition-colors hover:text-white", focusRing)}>{copy.clientAccess}</Link>
        <Link href={publicHref("/contact", locale)} className={goldAction}>{copy.contact}</Link>
      </div>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        className={cn("inline-flex min-h-11 items-center rounded-label border border-dtsc-gold px-4 font-semibold transition-colors hover:bg-white/10 xl:hidden", focusRing)}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        {copy.menu}
      </button>
      {mobileNavigation}
    </div>
  );
}
