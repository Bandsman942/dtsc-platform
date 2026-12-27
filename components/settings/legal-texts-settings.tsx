"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { LEGAL_UPDATE_ACCEPTED_EVENT, LEGAL_UPDATE_OPEN_EVENT, legalVersionDate } from "@/components/auth/legal-update-notice";
import { Button } from "@/components/ui/button";
import type { AccountLegalState } from "@/lib/account-legal-update";
import { accountCopy, fillAccountCopy, type AccountLocale } from "@/lib/public-i18n/account";
import { formatUserDateTime } from "@/lib/user-format";

/** What the person agreed to, and when. */
export function LegalTextsSettings({ state, locale, timezone, links }: { state: AccountLegalState; locale: AccountLocale; timezone: string; links: { terms: string; privacy: string } }) {
  const router = useRouter();
  const { legalUpdate: copy, shell } = accountCopy[locale];
  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener(LEGAL_UPDATE_ACCEPTED_EVENT, refresh);
    return () => window.removeEventListener(LEGAL_UPDATE_ACCEPTED_EVENT, refresh);
  }, [router]);
  return (
    <section data-legal-texts className="mt-4 min-w-0 border-t border-dtsc-border pt-4 text-sm leading-6 text-dtsc-ink">
      <h3 className="font-semibold">{copy.settingsTitle}</h3>
      <p className="mt-1">{state.accepted
        ? fillAccountCopy(copy.accepted, { version: legalVersionDate(state.accepted.version, locale), date: formatUserDateTime(state.accepted.at, { locale, timezone }) })
        : copy.never}</p>
      {!state.upToDate ? <p className="mt-1 text-dtsc-muted">{fillAccountCopy(copy.available, { version: legalVersionDate(state.version, locale) })}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1">
        {!state.upToDate ? <Button type="button" onClick={() => window.dispatchEvent(new Event(LEGAL_UPDATE_OPEN_EVENT))}>{copy.review}</Button> : null}
        <a href={links.terms} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4">{shell.terms}</a>
        <a href={links.privacy} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue underline underline-offset-4">{shell.privacy}</a>
      </div>
    </section>
  );
}
