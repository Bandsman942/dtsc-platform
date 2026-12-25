"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * A link such as /services#audit-optimisation can show a page whose section does not exist yet:
 * Next.js then stays at the top. Mounted with the public header, this reaches the section once the page is there.
 */
export function PublicSectionTarget() {
  const pathname = usePathname();
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    // Scroll already moved: the browser or the visitor chose a position, keep it.
    if (!id || window.scrollY > 0) return;
    const frame = window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "instant" }));
    return () => window.cancelAnimationFrame(frame);
  }, [pathname]);
  return null;
}
