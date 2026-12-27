"use client";

import { useCallback, useEffect, useState } from "react";
import { LegalConsentField, type LegalConsent } from "@/components/auth/legal-consent-field";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { accountCopy, accountError, fillAccountCopy, type AccountLocale } from "@/lib/public-i18n/account";

const SEEN_KEY = "dtsc_legal_update";
export const LEGAL_UPDATE_OPEN_EVENT = "dtsc:legal-update-open";
export const LEGAL_UPDATE_ACCEPTED_EVENT = "dtsc:legal-update-accepted";
type LegalUpdate = { upToDate: boolean; accepted: { version: string } | null; changes: Array<{ version: string; points: string[] }>; locale: AccountLocale; consent: LegalConsent };

export const legalVersionDate = (version: string, locale: AccountLocale) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(version));

function seen(write = false) {
  try {
    if (write) window.sessionStorage.setItem(SEEN_KEY, "seen");
    return window.sessionStorage.getItem(SEEN_KEY) === "seen";
  } catch { return false; }
}

/**
 * Tells people who already have an account that the legal texts changed, and lets them agree (#1411).
 * Once per opening of the application, and never in the way of the work: "later" closes it.
 */
export function LegalUpdateNotice() {
  const [update, setUpdate] = useState<LegalUpdate | null>(null);
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/account/legal-consent", { cache: "no-store" });
      const body: LegalUpdate | null = response.ok ? await response.json() : null;
      if (!body) return;
      if (body.upToDate) { seen(true); return; }
      setUpdate(body); setChecked(false); setError(""); setOpen(true);
    } catch { /* Asked again at the next page: nothing is lost. */ }
  }, []);
  useEffect(() => {
    if (!seen()) void load();
    const reopen = () => void load();
    window.addEventListener(LEGAL_UPDATE_OPEN_EVENT, reopen);
    return () => window.removeEventListener(LEGAL_UPDATE_OPEN_EVENT, reopen);
  }, [load]);

  if (!update) return null;
  const copy = accountCopy[update.locale].legalUpdate;
  const close = () => { seen(true); setOpen(false); };

  async function accept() {
    if (!update) return;
    if (!checked) { setError(copy.tick); document.querySelector<HTMLInputElement>('[role="dialog"] [name="legalConsent"]')?.focus(); return; }
    setSaving(true);
    try {
      const response = await fetch("/api/account/legal-consent", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ legalConsent: true, legalStatement: update.consent.text, locale: update.locale }),
      });
      const body = await response.json().catch(() => null);
      if (response.ok) { close(); toastSuccess(copy.done); window.dispatchEvent(new Event(LEGAL_UPDATE_ACCEPTED_EVENT)); return; }
      const reason = accountError(update.locale, body?.reason);
      if (body?.reason === "LEGAL_TEXT_CHANGED") { await load(); setError(reason); } else toastError(reason);
    } catch { toastError(accountError(update.locale, null)); }
    finally { setSaving(false); }
  }

  return (
    <Dialog open={open} title={update.accepted ? copy.title : copy.firstTitle} onClose={close} footer={<>
      <Button type="button" variant="outline" disabled={saving} onClick={close}>{copy.later}</Button>
      <Button type="button" disabled={saving} onClick={() => void accept()}>{saving ? copy.saving : copy.accept}</Button>
    </>}>
      <div className="grid min-w-0 gap-4 text-sm leading-6 text-dtsc-ink">
        <p>{update.accepted ? copy.intro : copy.first}</p>
        {update.changes.map((change) => (
          <section key={change.version}>
            <h3 className="font-semibold">{fillAccountCopy(copy.version, { date: legalVersionDate(change.version, update.locale) })}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-dtsc-gold">{change.points.map((point) => <li key={point}>{point}</li>)}</ul>
          </section>
        ))}
        <LegalConsentField consent={update.consent} checked={checked} onChange={(value) => { setChecked(value); setError(""); }} hint={copy.hint} error={error} />
      </div>
    </Dialog>
  );
}
