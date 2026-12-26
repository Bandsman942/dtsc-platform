"use client";

import { Languages, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { publicHref } from "@/lib/public-urls";
import { cn } from "@/lib/utils";

/**
 * `publicSite`: each language has its own address there, so the choice opens the same page in the other one.
 * The public header and its mobile menu are navy in both themes.
 */
export function ProductPreferencesControls({ initialLocale = "fr", publicSite = false }: { initialLocale?: "fr" | "en"; publicSite?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [locale, setLocale] = useState<"fr" | "en">(initialLocale);

  useEffect(() => {
    setMounted(true);
    setLocale(document.documentElement.lang === "en" ? "en" : "fr");
  }, []);

  function changeLocale(nextLocale: "fr" | "en") {
    document.cookie = `dtsc_locale=${nextLocale}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setLocale(nextLocale);
    const { pathname, search, hash } = window.location;
    const target = publicSite ? publicHref(pathname + search + hash, nextLocale) : pathname + search + hash;
    // A full load: the root layout, which declares the language of the document, stays mounted during a soft navigation.
    if (target === pathname + search + hash) window.location.reload();
    else window.location.assign(target);
  }

  return (
    <div role="group" className={cn("flex shrink-0 items-center", publicSite ? "gap-1" : "gap-2")} aria-label={locale === "en" ? "Display preferences" : "Préférences d’affichage"}>
      <div className={cn("flex shrink-0 items-center", !publicSite && "overflow-hidden rounded-xl border border-dtsc-border bg-dtsc-surface px-1 shadow-sm")}>
        {publicSite ? null : <Languages className="mx-1 h-4 w-4 text-dtsc-muted max-sm:hidden" aria-hidden="true" />}
        {(["fr", "en"] as const).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => changeLocale(item)}
            className={publicSite
              ? cn("min-h-11 min-w-9 rounded-label text-sm uppercase transition-colors focus-visible:outline-2 focus-visible:outline-dtsc-focus", locale === item ? "font-semibold text-dtsc-gold-action" : "text-dtsc-cloth-muted hover:text-white")
              : cn("min-h-11 min-w-9 rounded-lg px-2 py-1 text-xs font-bold uppercase transition", locale === item ? "bg-dtsc-soft text-dtsc-blue" : "text-dtsc-muted hover:text-dtsc-blue")}
            aria-pressed={locale === item}
          >
            {item}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        className={cn("inline-flex h-11 w-11 shrink-0 items-center justify-center", publicSite
          ? "rounded-label text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-dtsc-focus"
          : "rounded-xl border border-dtsc-border bg-dtsc-surface text-dtsc-blue shadow-sm transition hover:bg-dtsc-soft")}
        aria-label={locale === "en" ? (resolvedTheme === "dark" ? "Use light theme" : "Use dark theme") : (resolvedTheme === "dark" ? "Utiliser le thème clair" : "Utiliser le thème sombre")}
        disabled={!mounted}
      >
        {mounted && resolvedTheme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
    </div>
  );
}
