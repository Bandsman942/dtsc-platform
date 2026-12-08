"use client";

import { useTheme } from "next-themes";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const locale = useAppLocale();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const dark = mounted && resolvedTheme === "dark";
  const label = translate(locale, dark ? "common.useLightTheme" : "common.useDarkTheme");
  const Icon = !mounted || dark ? Sun : Moon;

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      disabled={!mounted}
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className="h-9 w-9 shadow-border-small hover:shadow-border-medium bg-background/80 backdrop-blur-sm border-0 hover:bg-background hover:scale-[1.02] transition-all duration-150 ease"
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}
