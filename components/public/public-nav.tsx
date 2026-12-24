"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createPortal } from "react-dom";
import { BookOpenText, Building2, ChevronDown, Download, Home, Layers3, LayoutDashboard, Menu, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProductPreferencesControls } from "@/components/layout/product-preferences-controls";
import { PublicSearchDialog } from "@/components/public/public-search-dialog";
import { useNavigationDisclosure } from "@/components/public/use-navigation-disclosure";
import { publicNavigationGroups } from "@/components/public/public-links";
import { containModalTab, isTopmostModal } from "@/lib/client-focus-management";
import { getAppBaseUrl, getSignInUrl } from "@/lib/domains";
import { cn } from "@/lib/utils";
import { publicHref, splitPublicPath } from "@/lib/public-urls";
import { publicNavigationCopy } from "@/lib/public-navigation-i18n";

const groupIcons = { solutions: Layers3, platform: LayoutDashboard, industries: Building2, resources: BookOpenText, company: Users } as const;
type GroupKey = keyof typeof groupIcons;

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const mobileRowClass = (current: boolean) => cn(
  "flex min-h-14 w-full items-center gap-3 border-b border-white/15 px-2 text-left text-base font-medium transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-dtsc-focus",
  current ? "text-cyan-200" : "text-white",
);

export function PublicNav({ locale }: { locale: "fr" | "en" }) {
  const copy = publicNavigationCopy[locale];
  // The same page has a French and an English address: menus compare the part they share.
  const { path: pathname } = splitPublicPath(usePathname());
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mobileGroup, setMobileGroup] = useState<GroupKey | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const { rootRef, openKey, dismiss, press, enterItem, leaveItem, blurItem, keyDownItem } = useNavigationDisclosure();

  useEffect(() => setMounted(true), []);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => dismiss(), [dismiss, pathname]);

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
      triggerElement?.focus();
    };
  }, [open]);

  const mobileNavigation = open && mounted
    ? createPortal(
        <div
          id="public-mobile-navigation"
          ref={dialogRef}
          className="fixed inset-0 z-[999] isolate flex h-[100dvh] min-h-[100dvh] w-screen flex-col overflow-hidden bg-[#001736] text-white"
          role="dialog"
          aria-modal="true"
          aria-label={copy.mobileNavigation}
        >

          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            <div className="dtsc-safe-top flex shrink-0 items-center justify-between gap-4 border-b border-white/15 px-4 pb-3 sm:px-6">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-cyan-300">{copy.navigation}</p>
                <p className="mt-1 text-lg font-semibold tracking-tight text-white">{copy.exploreEcosystem}</p>
              </div>
              <button
                ref={closeRef}
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/20 text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-dtsc-focus"
                aria-label={copy.closeMenu}
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
              <div className="mx-auto w-full max-w-3xl">
                <PublicSearchDialog locale={locale} />
                <nav className="mt-3" aria-label={copy.sitePages}>
                  <ul>
                    <li>
                      <Link href={publicHref("/", locale)} onClick={() => setOpen(false)} aria-current={pathname === "/" ? "page" : undefined} className={mobileRowClass(pathname === "/")}>
                        <Home className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />{copy.home}
                      </Link>
                    </li>
                    {publicNavigationGroups.map((group) => {
                      const Icon = groupIcons[group.key];
                      const expanded = mobileGroup === group.key;
                      const panelId = "public-mobile-group-" + group.key;
                      return (
                        <li key={group.key}>
                          <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setMobileGroup(expanded ? null : group.key)} className={mobileRowClass(expanded)}>
                            <Icon className="h-5 w-5 shrink-0 text-cyan-300" aria-hidden="true" />
                            <span className="min-w-0 flex-1">{copy.groups[group.key]}</span>
                            <ChevronDown className={cn("h-5 w-5 shrink-0 text-slate-300 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden="true" />
                          </button>
                          <ul id={panelId} hidden={!expanded} className="border-b border-white/15 pb-2">
                            {group.links.map((link) => {
                              const active = isActive(pathname, link.href);
                              return (
                                <li key={link.href}>
                                  <Link href={publicHref(link.href, locale)} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex min-h-12 items-center rounded-lg pl-10 pr-2 text-base transition-colors hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-dtsc-focus", active ? "bg-white/10 font-semibold text-cyan-200" : "text-slate-100")}>
                                    {copy.links[link.key]}
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                </nav>

                <div className="mt-5 grid gap-4">
                  <ProductPreferencesControls initialLocale={locale} publicSite />
                  <div className="grid grid-cols-2 gap-3">
                    <Link href={publicHref("/contact", locale)} onClick={() => setOpen(false)} className="col-span-2 inline-flex min-h-12 items-center justify-center rounded-lg bg-cyan-300 px-4 py-3 text-center font-semibold text-dtsc-on-accent transition-colors hover:bg-cyan-200">
                      {copy.requestConsultation}
                    </Link>
                    <Link href={getSignInUrl("/dashboard")} onClick={() => setOpen(false)} className="inline-flex min-h-12 items-center justify-center rounded-lg border border-white/20 bg-white/5 px-3 py-3 text-center font-semibold text-white transition-colors hover:bg-white/10">
                      {copy.clientAccess}
                    </Link>
                    <Link href={`${getAppBaseUrl()}/install`} onClick={() => setOpen(false)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-cyan-300/60 bg-cyan-300/10 px-3 py-3 text-center font-semibold text-cyan-100 transition-colors hover:bg-cyan-300/20">
                      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />{copy.install}
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div className="flex shrink-0 items-center gap-2">
      <nav ref={rootRef} className="hidden xl:block" aria-label={copy.mainNavigation}>
        <ul className="flex items-center gap-0.5">
          {publicNavigationGroups.map((group, index) => {
            const expanded = openKey === group.key;
            const active = group.links.some((link) => isActive(pathname, link.href));
            const popupId = "public-navigation-group-" + index;
            return (
              <li
                key={group.key}
                className="relative"
                onPointerEnter={(event) => enterItem(event, group.key)}
                onPointerLeave={leaveItem}
                onBlur={(event) => blurItem(event, group.key)}
                onKeyDown={(event) => keyDownItem(event, group.key)}
              >
                <button
                  type="button"
                  data-navigation-trigger
                  aria-expanded={expanded}
                  aria-controls={popupId}
                  onClick={() => press(group.key)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus",
                    active || expanded ? "bg-dtsc-soft text-dtsc-blue" : "text-dtsc-ink hover:bg-dtsc-soft hover:text-dtsc-blue",
                  )}
                >
                  {copy.groups[group.key]}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform motion-reduce:transition-none", expanded && "rotate-180")} aria-hidden="true" />
                </button>
                <nav
                  id={popupId}
                  hidden={!expanded}
                  aria-label={copy.explore + " " + copy.groups[group.key]}
                  className={cn(
                    "absolute top-full z-[110] w-72 rounded-2xl border border-dtsc-border bg-dtsc-surface p-2 shadow-[var(--dtsc-shadow-lg)]",
                    index >= 3 ? "right-0" : "left-0",
                  )}
                >
                  <ul>
                    {group.links.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={publicHref(link.href, locale)}
                          onClick={dismiss}
                          aria-current={isActive(pathname, link.href) ? "page" : undefined}
                          className={cn(
                            "flex min-h-11 items-center rounded-xl px-3 py-3 text-sm font-medium transition-colors hover:bg-dtsc-soft hover:text-dtsc-blue focus-visible:outline-2 focus-visible:outline-dtsc-focus",
                            isActive(pathname, link.href) ? "bg-dtsc-soft text-dtsc-blue" : "text-dtsc-ink",
                          )}
                        >
                          {copy.links[link.key]}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="hidden items-center gap-2 whitespace-nowrap xl:flex">
        <PublicSearchDialog locale={locale} compact />
        <ProductPreferencesControls initialLocale={locale} publicSite />
        <Link href={getSignInUrl("/dashboard")} className="inline-flex min-h-11 items-center rounded-lg border border-dtsc-border px-3 py-2 text-sm font-medium text-dtsc-blue transition-colors hover:bg-dtsc-soft">
          {copy.clientAccess}
        </Link>
        <Link href={`${getAppBaseUrl()}/install`} title={copy.install} className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg border border-cyan-500/40 px-3 py-2 text-sm font-semibold text-dtsc-blue transition-colors hover:bg-dtsc-soft">
          <Download className="h-4 w-4" aria-hidden="true" />
          <span className="sr-only 2xl:not-sr-only">{copy.install}</span>
        </Link>
        <Link href={publicHref("/contact", locale)} className="inline-flex min-h-11 items-center rounded-lg bg-dtsc-action px-4 py-2 text-sm font-semibold text-dtsc-action-text transition-colors hover:bg-dtsc-action-hover">
          {copy.consultation}
        </Link>
      </div>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          // The menu opens on the section of the current page.
          setMobileGroup(publicNavigationGroups.find((group) => group.links.some((link) => isActive(pathname, link.href)))?.key ?? null);
          setOpen(true);
        }}
        className="inline-flex h-11 items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-3.5 text-sm font-semibold text-dtsc-blue transition-colors hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-dtsc-focus xl:hidden"
        aria-expanded={open}
        aria-controls="public-mobile-navigation"
      >
        <Menu className="h-4 w-4" />
        {copy.menu}
      </button>
      {mobileNavigation}
    </div>
  );
}
