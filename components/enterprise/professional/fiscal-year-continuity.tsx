"use client";

import { CalendarPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { financeMutation } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { Button } from "@/components/ui/button";
import { translateEnterpriseFinance, type EnterpriseFinanceKey } from "@/lib/i18n";

type Continuity = {
  state: "NEVER" | "COVERED" | "DUE" | "MISSING"; automatic: boolean; canOpen?: boolean; lastDay?: string; daysLeft?: number;
  next?: { code: string; startDate: string; endDate: string; draft: boolean; existingPeriods: number; monthlyPeriods: number; singleAllowed: boolean };
};

/** Says when the fiscal calendar of the company stops, and opens the next year in one confirmation (#1524). */
export function FiscalYearContinuity({ organizationId, locale, refreshKey, onOpened }: { organizationId: string; locale: FinanceLocale; refreshKey: number; onOpened: (message: string) => void }) {
  const t = (key: EnterpriseFinanceKey, values: Record<string, string | number> = {}) => Object.entries(values).reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translateEnterpriseFinance(locale, key));
  const [reading, setReading] = useState<Continuity | null>(null);
  const [open, setOpen] = useState(false);
  const [periods, setPeriods] = useState<"MONTHLY" | "SINGLE">("MONTHLY");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    // The notice completes the page: without an answer, the page stays as it is.
    fetch(`/api/enterprise/${organizationId}/fiscal-years/next`, { cache: "no-store", signal: controller.signal })
      .then((response) => response.ok ? response.json() as Promise<Continuity> : null)
      .then((body) => { if (!controller.signal.aborted) setReading(body); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [attempt, organizationId, refreshKey]);

  const next = reading?.next;
  if (!reading || !next || reading.automatic || (reading.state !== "DUE" && reading.state !== "MISSING")) return null;
  // A civil day has no hour: it is read and shown in UTC.
  const date = (value: string) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value}T00:00:00.000Z`)).replace(/^1(?= \D)/, locale === "en" ? "1" : "1er");
  const missing = reading.state === "MISSING";
  const days = reading.daysLeft ?? 0;
  const action = t("nextYearOpen", { code: next.code });

  async function submit() {
    if (busy || !next) return;
    setBusy(true);
    setError("");
    try {
      await financeMutation(`/api/enterprise/${organizationId}/fiscal-years/next`, { startDate: next.startDate, periods: next.singleAllowed ? periods : "MONTHLY" }, "POST");
      setOpen(false);
      onOpened(t("nextYearOpened", { code: next.code }));
    } catch (failure) {
      setError(safeFinanceError(failure, t("nextYearFailed"), locale));
      setAttempt((value) => value + 1);
    } finally { setBusy(false); }
  }

  return <section data-fiscal-continuity={reading.state} className={`mb-4 flex min-w-0 flex-col gap-3 rounded-group px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${missing ? "bg-dtsc-danger-soft" : "bg-dtsc-warning-soft"}`}>
    <div className="min-w-0">
      <h2 className={`text-body font-semibold ${missing ? "text-dtsc-danger" : "text-dtsc-warning"}`}>{missing ? t("nextYearMissing", { code: next.code }) : days === 0 ? t("nextYearToday") : days === 1 ? t("nextYearTomorrow") : t("nextYearDue", { days })}</h2>
      <p className="mt-1 text-meta text-dtsc-ink">{missing ? t("nextYearMissingHelp", { date: date(reading.lastDay || "") }) : t("nextYearDueHelp", { code: next.code })} {reading.canOpen ? "" : t("nextYearAskManager")}</p>
    </div>
    {reading.canOpen ? <Button type="button" className="min-h-11 shrink-0" onClick={() => { setError(""); setOpen(true); }}><CalendarPlus aria-hidden="true" />{action}</Button> : null}

    <FinanceFormDialog open={open} locale={locale} title={action} formId="next-fiscal-year" submitLabel={action} busy={busy} error={error} editor={false} className="max-w-xl" onClose={() => setOpen(false)} onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="text-body text-dtsc-ink">{t("nextYearDates", { start: date(next.startDate), end: date(next.endDate) })}</p>
      {next.draft ? <p className="text-meta text-dtsc-muted">{t(next.existingPeriods ? "nextYearDraftPeriods" : "nextYearDraft", { count: next.existingPeriods })}</p> : null}
      {next.singleAllowed ? <fieldset className="grid gap-2">
        <legend className="mb-2 text-meta font-semibold text-dtsc-ink">{t("nextYearPeriods")}</legend>
        {(["MONTHLY", "SINGLE"] as const).map((mode) => <label key={mode} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border px-3 py-3 ${periods === mode ? "border-dtsc-action bg-dtsc-selected" : "border-dtsc-border"}`}>
          <input type="radio" name="periods" value={mode} checked={periods === mode} onChange={() => setPeriods(mode)} disabled={busy} className="mt-1 h-4 w-4 shrink-0 accent-dtsc-action" />
          <span className="min-w-0"><span className="block text-body font-semibold text-dtsc-ink">{t(mode === "MONTHLY" ? "nextYearMonthly" : "nextYearSingle", { count: next.monthlyPeriods })}</span><span className="block text-meta text-dtsc-muted">{t(mode === "MONTHLY" ? "nextYearMonthlyHelp" : "nextYearSingleHelp")}</span></span>
        </label>)}
      </fieldset> : null}
      <p className="text-meta text-dtsc-muted">{t("nextYearPreviousKept")}</p>
    </FinanceFormDialog>
  </section>;
}
