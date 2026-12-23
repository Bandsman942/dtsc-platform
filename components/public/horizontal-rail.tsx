"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Scrollable row of filters: the current one is brought into view when the page opens. */
export function HorizontalRail({ label, children }: { label: string; children: ReactNode }) {
  const railRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = railRef.current;
    const current = rail?.querySelector<HTMLElement>("[aria-current]");
    if (rail && current) rail.scrollLeft = current.offsetLeft - rail.offsetLeft - (rail.clientWidth - current.offsetWidth) / 2;
  }, []);
  return (
    <nav ref={railRef} className="mt-6 flex w-full max-w-full gap-2 overflow-x-auto pb-3" data-horizontal-rail aria-label={label}>
      {children}
    </nav>
  );
}
