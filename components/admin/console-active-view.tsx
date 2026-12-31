"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/** Keeps the open view in sight when the line of views is wider than the screen. The page itself does not move. */
export function ConsoleActiveView({ active, children }: { active: string | null; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const rail = root.current?.querySelector<HTMLElement>("[data-horizontal-rail]");
    const chip = rail?.querySelector<HTMLElement>("[aria-current]");
    if (rail && chip) rail.scrollLeft = chip.offsetLeft - rail.offsetLeft - (rail.clientWidth - chip.offsetWidth) / 2;
  }, [active]);
  return <div ref={root} data-console-views>{children}</div>;
}
