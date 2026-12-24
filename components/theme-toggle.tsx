"use client";

import { useTheme } from "next-themes";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { translate } from "@/lib/i18n";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

/** With a class name, a labelled row for a menu; without, the icon button of a header. */
export function ThemeToggle({ className }: { className?: string }) {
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
      variant={className ? "ghost" : "outline"}
      size={className ? "default" : "icon"}
      disabled={!mounted}
      aria-label={label}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
      className={className}
    >
      <Icon className={className ? "size-5" : "size-4"} aria-hidden="true" />
      {className ? label : null}
    </Button>
  );
}
