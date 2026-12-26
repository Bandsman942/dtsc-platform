"use client";

import Link from "next/link";
import { Building2, Globe2, Inbox, MessagesSquare, ServerCog, UsersRound, type LucideIcon } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import type { ConsoleNavigation } from "@/lib/console/console-navigation";
import type { ConsoleSectionGroupId } from "@/lib/console/console-routes";
import { translate } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ICONS: Record<ConsoleSectionGroupId, LucideIcon> = { todo: Inbox, clients: Building2, messages: MessagesSquare, site: Globe2, team: UsersRound, platform: ServerCog };

/** The spaces of the Console, in the desktop menu. Same look as `NavLinks`. */
export function ConsoleSpacesMenu({ navigation }: { navigation: ConsoleNavigation }) {
  return (
    <div data-console-spaces className="min-w-0 max-w-full space-y-1">
      {navigation.spaces.map((space) => {
        const Icon = ICONS[space.id];
        const active = space.id === navigation.activeSpace;
        return (
          <Link
            key={space.id}
            href={space.href}
            title={space.label}
            aria-label={space.label}
            aria-current={active ? "page" : undefined}
            data-sidebar-nav-link={space.id}
            data-console-space={space.id}
            className={cn(
              "relative flex min-h-11 min-w-0 items-center gap-3 rounded-control px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus",
              active
                ? "bg-dtsc-selected text-dtsc-ink before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-dtsc-accent"
                : "text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
            )}
          >
            <Icon className={cn("size-[1.1rem] shrink-0", active && "text-dtsc-accent")} aria-hidden="true" />
            <span className="dtsc-sidebar-nav-label min-w-0 flex-1 truncate">{space.label}</span>
          </Link>
        );
      })}
    </div>
  );
}

/** The same spaces at the bottom of a phone, in place of the groups of the application. */
export function ConsoleSpacesBar({ navigation }: { navigation: ConsoleNavigation }) {
  const locale = useAppLocale();
  return (
    <nav data-mobile-bottom-nav data-console-spaces-bar aria-label={translate(locale, "console.workspace.spaces")} className="fixed inset-x-0 bottom-0 z-40 border-t border-dtsc-border bg-dtsc-surface lg:hidden">
      <div className="grid" style={{ gridTemplateColumns: `repeat(${navigation.spaces.length}, minmax(0, 1fr))` }}>
        {navigation.spaces.map((space) => {
          const Icon = ICONS[space.id];
          const active = space.id === navigation.activeSpace;
          return (
            <Link
              key={space.id}
              href={space.href}
              title={space.label}
              aria-label={space.label}
              aria-current={active ? "page" : undefined}
              data-console-space={space.id}
              className={cn(
                "flex min-h-14 min-w-0 flex-col items-center justify-center gap-0.5 rounded-control py-1.5 text-caption transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-dtsc-focus",
                active ? "font-semibold text-dtsc-ink" : "font-medium text-dtsc-muted hover:text-dtsc-ink",
              )}
            >
              <span className={cn("flex h-7 w-full max-w-14 items-center justify-center rounded-full", active && "bg-dtsc-selected text-dtsc-accent")}><Icon className="size-5" aria-hidden="true" /></span>
              <span className="max-w-full truncate">{space.shortLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
