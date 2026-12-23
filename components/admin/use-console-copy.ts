"use client";

import { useCallback } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { translateConsoleAdmin, type ConsoleCopyValue } from "@/lib/i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { userLocale } from "@/lib/user-format";

/** French source copy in, account language out. Record values never go through `tr`. */
export function useConsoleCopy() {
  const locale = useAppLocale() === "en" ? "en" as const : "fr" as const;
  const tr = useCallback((source: string, values?: ConsoleCopyValue[]) => translateConsoleAdmin(locale, source, values), [locale]);
  const trStatus = useCallback((code: string) => formatEnumLabelForLocale(code, locale), [locale]);
  return { locale, tr, trStatus, dateLocale: userLocale({ locale }) };
}
