"use client";

import Link from "next/link";
import { MoreHorizontal, MoreVertical } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ElementType, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { moveMenuFocus } from "@/lib/menu-keyboard";
import { cn } from "@/lib/utils";

export type ActionMenuItem = {
  key: string;
  label: string;
  icon?: ElementType;
  destructive?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
} & ({ onSelect: () => void; href?: undefined } | { /** A real link: it can be opened in a new tab. */ href: string; onSelect?: undefined });

export function ActionMenu({
  label = "Actions",
  items,
  align = "right",
  className,
  orientation = "vertical",
  trigger,
  triggerClassName,
  disabled = false,
}: {
  label?: string;
  items: ActionMenuItem[];
  align?: "left" | "right";
  className?: string;
  orientation?: "vertical" | "horizontal";
  /** Visible text of the button, in place of the "…" icon. */
  trigger?: ReactNode;
  triggerClassName?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuPosition, setMenuPosition] = useState<{ left: number; top: number; maxHeight: number } | null>(null);
  const visibleItems = items.filter((item) => !item.disabled);

  // Follow the measured anchor instead of treating every scroll/viewport
  // adjustment as dismissal. Modal focus, scroll anchoring and mobile browser
  // chrome can emit these events between a tap and the menu item click.
  const positionMenu = useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger?.isConnected || !menu?.isConnected) return;
    const rect = trigger.getBoundingClientRect();
    const viewport = window.visualViewport;
    const x = viewport?.offsetLeft ?? 0;
    const y = viewport?.offsetTop ?? 0;
    const right = x + (viewport?.width ?? window.innerWidth);
    const bottom = y + (viewport?.height ?? window.innerHeight);
    const margin = 12;
    if (rect.bottom <= y || rect.top >= bottom || rect.right <= x || rect.left >= right || rect.width === 0 || rect.height === 0) {
      setOpen(false);
      return;
    }
    const width = menu.getBoundingClientRect().width;
    const height = menu.scrollHeight + (menu.offsetHeight - menu.clientHeight);
    const below = Math.max(0, bottom - margin - rect.bottom - 8);
    const above = Math.max(0, rect.top - 8 - y - margin);
    const placeBelow = height <= below || below >= above;
    const maxHeight = Math.max(1, Math.min(384, Math.max(below, above)));
    const shownHeight = Math.min(height, maxHeight);
    const left = Math.max(x + margin, Math.min(align === "right" ? rect.right - width : rect.left, right - width - margin));
    const top = Math.max(y + margin, Math.min(placeBelow ? rect.bottom + 8 : rect.top - 8 - shownHeight, bottom - margin - shownHeight));
    setMenuPosition(previous => previous && previous.left === left && previous.top === top && previous.maxHeight === maxHeight ? previous : { left, top, maxHeight });
  }, [align]);

  useLayoutEffect(() => {
    if (open) positionMenu();
  }, [open, positionMenu, visibleItems.length]);

  const menuIsPositioned = menuPosition !== null;
  useEffect(() => {
    if (!open || !menuIsPositioned) return;
    // Let the opening click and the parent workspace settle before transferring
    // focus. Repositioning an open menu must not reset keyboard selection.
    let frame = 0;
    let attempts = 0;
    const focusFirstItem = () => {
      const menu = menuRef.current;
      const trigger = triggerRef.current;
      if (!menu?.isConnected || menu.contains(document.activeElement)) return;
      const active = document.activeElement;
      if (active && active !== document.body && active !== trigger && !active.matches("[data-workspace-section-back]")) return;
      const first = menu.querySelector<HTMLElement>('[role="menuitem"]');
      first?.focus({ preventScroll: true });
      // A focus change requested by the opening interaction can land in the
      // following frame. Never keep retrying or steal focus from another control.
      if (++attempts < 3) frame = window.requestAnimationFrame(focusFirstItem);
    };
    frame = window.requestAnimationFrame(focusFirstItem);
    return () => window.cancelAnimationFrame(frame);
  }, [open, menuIsPositioned]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      const active = document.activeElement;
      if (event.key === "Escape" && (active === document.body || active === triggerRef.current || menuRef.current?.contains(active))) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    }
    let repositionFrame = 0;
    function onViewportChange(event: Event) {
      if (event.type === "scroll" && event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      window.cancelAnimationFrame(repositionFrame);
      repositionFrame = window.requestAnimationFrame(positionMenu);
    }
    const visualViewport = window.visualViewport;
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    visualViewport?.addEventListener("resize", onViewportChange);
    visualViewport?.addEventListener("scroll", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
      visualViewport?.removeEventListener("resize", onViewportChange);
      visualViewport?.removeEventListener("scroll", onViewportChange);
      window.cancelAnimationFrame(repositionFrame);
    };
  }, [open, positionMenu]);

  function toggleMenu() {
    // The button keeps the focus while an action it started is running.
    if (disabled) return;
    if (open) {
      setOpen(false);
      return;
    }
    if (!triggerRef.current) return;
    setMenuPosition(null);
    setOpen(true);
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === "Tab") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
      return;
    }
    moveMenuFocus(event, menuRef.current);
  }

  if (!visibleItems.length) return null;

  // Keep an action menu inside its fullscreen section's modal focus boundary.
  const workspaceOverlay = open ? triggerRef.current?.closest('[data-workspace-section-open="true"]') : null;

  return (
    <div ref={rootRef} data-action-menu className={cn("relative inline-flex", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-disabled={disabled || undefined}
        onClick={toggleMenu}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open) return;
          event.preventDefault();
          toggleMenu();
        }}
        className={cn(trigger ? "inline-flex min-h-11 items-center gap-2 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-xs font-bold text-dtsc-ink transition-colors hover:bg-dtsc-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus aria-disabled:cursor-not-allowed aria-disabled:opacity-50" : "dtsc-overflow-trigger h-11 w-11 transition aria-disabled:cursor-not-allowed aria-disabled:opacity-50", triggerClassName)}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {trigger ?? (orientation === "horizontal" ? <MoreHorizontal className="h-5 w-5" aria-hidden="true" /> : <MoreVertical className="h-5 w-5" aria-hidden="true" />)}
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label={label}
          // Hidden with `opacity`: the `transition` class animates `visibility`, and an item not yet visible refuses the focus.
          onKeyDown={handleMenuKeyDown}
          style={{ left: menuPosition?.left ?? 0, top: menuPosition?.top ?? 0, maxHeight: menuPosition?.maxHeight, opacity: menuPosition ? undefined : 0, zIndex: 1200 }}
          className="fixed z-[1000] max-h-[min(24rem,calc(100dvh-1.5rem))] max-w-[calc(100vw-1.5rem)] min-w-40 touch-pan-y overflow-y-auto overscroll-contain rounded-2xl border border-dtsc-border bg-dtsc-surface/95 p-1 shadow-[0_18px_60px_rgba(0,23,54,0.28)] backdrop-blur-xl [-webkit-overflow-scrolling:touch] sm:min-w-56"
        >
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const className = cn(
              "flex min-h-11 w-full touch-manipulation items-center gap-3 rounded-xl px-3 py-2.5 text-left text-base font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-dtsc-focus sm:text-sm",
              item.destructive
                ? "text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10"
                : "text-dtsc-ink hover:bg-dtsc-soft"
            );
            const content = <>{Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />}<span className="min-w-0 flex-1 truncate">{item.label}</span></>;
            return (
              <Fragment key={item.key}>
                {item.separatorBefore ? <div role="separator" className="my-1 border-t border-dtsc-border" /> : null}
                {item.href !== undefined ? (
                  <Link href={item.href} role="menuitem" tabIndex={-1} onClick={() => setOpen(false)} className={className}>{content}</Link>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    onClick={() => {
                      setOpen(false);
                      triggerRef.current?.focus({ preventScroll: true });
                      item.onSelect();
                    }}
                    className={className}
                  >
                    {content}
                  </button>
                )}
              </Fragment>
            );
          })}
        </div>,
        workspaceOverlay ?? document.body
      )}
    </div>
  );
}
