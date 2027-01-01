"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Field, NativeSelect } from "@/components/enterprise/core-v2/erp-v2-ui";
import { FINANCE_TEXTAREA, FinanceFormDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { professionalMutation, ProfessionalError } from "@/components/enterprise/professional/professional-erp-ui";
import { failureWords, periodWords, reportKindName, type ReportAnswers, type ReportOption, type ReportOptions } from "@/components/enterprise/professional/report-parts";
import { workError, workText } from "@/components/enterprise/professional/work-parts";
import { Input } from "@/components/ui/input";
import { ChoiceChip } from "@/components/workspace/view-switch";
import { isReportKind, REPORT_KINDS, REPORT_PERIODS, reportPeriod, type ReportFailure, type ReportKind, type ReportPeriod } from "@/lib/enterprise/finance/report-rules";

const GRID = "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2";
const WIDE = "min-w-0 md:col-span-2";
const SUMMARY = "flex min-h-11 w-fit cursor-pointer items-center rounded-control text-body font-semibold text-dtsc-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const text = (data: FormData, name: string) => String(data.get(name) || "").trim();
export const REPEATS = ["NO", "DAILY", "WEEKLY", "MONTHLY"] as const;
export type Repeat = (typeof REPEATS)[number];
/** What a programmed report covers when nothing else is asked: what has just ended. */
const COVERED = { NO: "", DAILY: "CURRENT_MONTH", WEEKLY: "LAST_7_DAYS", MONTHLY: "PREVIOUS_MONTH" } as const;
export const COVERED_PERIODS = ["PREVIOUS_MONTH", "CURRENT_MONTH", "LAST_7_DAYS", "LAST_30_DAYS", "ALL_AVAILABLE"] as const;
const FILTERS: Record<ReportKind, ReadonlyArray<"budgetId" | "currency" | "departmentId" | "category" | "supplierId">> = {
  BUDGET_VS_ACTUAL: ["budgetId", "currency", "departmentId", "category"], EXPENSE_SUMMARY: ["currency", "departmentId", "category", "supplierId"], PROCUREMENT_SUMMARY: ["currency", "departmentId", "supplierId"], FINANCE_OVERVIEW: ["currency", "departmentId"],
};
/** A report reads the budgets, the purchases or both: it is proposed to whoever reads them too. */
export function openKinds(options: ReportOptions | null) {
  const { finance = false, procurement = false } = options?.sourceAvailability || {};
  return REPORT_KINDS.filter((kind) => kind === "PROCUREMENT_SUMMARY" ? procurement : kind === "FINANCE_OVERVIEW" ? finance && procurement : finance);
}
const choices = (locale: ProfessionalErpLocale, options: ReportOption[], first: string) => [{ id: "", label: first }, ...options.map((option) => ({ id: option.id, label: locale === "en" && option.labelEn ? option.labelEn : option.label }))];

function Group({ title, children, help }: { title: string; children: ReactNode; help?: string }) {
  return <fieldset className="min-w-0"><legend className="mb-2 text-heading text-dtsc-ink">{title}</legend>{children}{help ? <p className="mt-2 text-meta text-dtsc-muted">{help}</p> : null}</fieldset>;
}

/** Which report, which period. Everything else has an answer already, and waits under "Plus d’options". */
export function NewReportForm({ endpoint, options, today, timeZone, canRepeat, emailReady, start, failure, onClose, onChanged }: {
  endpoint: string; options: ReportOptions; /** The day of the company. */ today: string; timeZone: string; canRepeat: boolean; emailReady: boolean; start?: ReportAnswers & { repeat?: Repeat }; failure?: ReportFailure | null; onClose: () => void; onChanged: (programmed: boolean) => void;
}) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const programmed = useRef("");
  const { saving, error, save } = useHrSaver(() => onChanged(Boolean(programmed.current)));
  const kinds = openKinds(options);
  const asked = start?.reportType && isReportKind(start.reportType) && kinds.includes(start.reportType) ? start.reportType : kinds[0];
  const [kind, setKind] = useState<ReportKind>(asked);
  const given = Boolean(start?.periodStart || start?.periodEnd);
  const [period, setPeriod] = useState<ReportPeriod>(given ? REPORT_PERIODS.find((choice) => { const dates = reportPeriod(choice, today); return dates.from === (start?.periodStart || "") && dates.to === (start?.periodEnd || ""); }) || "CUSTOM" : "LAST_MONTH");
  const [repeat, setRepeat] = useState<Repeat>(start?.repeat || "NO");
  const [mail, setMail] = useState(false);
  const dates = reportPeriod(period, today);
  const filters = FILTERS[kind];
  const filtered = ["title", "description", "currency", "departmentId", "supplierId", "budgetId", "category"].some((name) => start?.[name as keyof ReportAnswers]);
  const weekday = (day: number) => new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + day)));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const title = text(data, "title") || reportKindName(locale, kind);
    const narrowing = Object.fromEntries(filters.map((name) => [name, text(data, name)]));
    const from = period === "CUSTOM" ? text(data, "periodStart") : dates.from, to = period === "CUSTOM" ? text(data, "periodEnd") : dates.to;
    const schedule = repeat === "NO" ? null : {
      name: title.slice(0, 160), reportType: kind, reportTitle: title.slice(0, 180), reportDescription: text(data, "description").slice(0, 2000), frequency: repeat, timeZone,
      hour: Number(text(data, "hour") || 7), minute: 0, dayOfWeek: repeat === "WEEKLY" ? Number(text(data, "dayOfWeek") || 1) : null, dayOfMonth: repeat === "MONTHLY" ? Number(text(data, "dayOfMonth") || 1) : null,
      filters: { periodMode: text(data, "periodMode") || COVERED[repeat], periodStart: "", periodEnd: "", ...narrowing }, deliveryChannels: mail ? ["ARCHIVE", "EMAIL"] : ["ARCHIVE"], recipientEmails: mail ? text(data, "recipientEmails").split(/[;,\s]+/).filter(Boolean) : [],
    };
    void save(async () => {
      try {
        if (from && to && from > to) throw new Error(t("rp.datesReversed"));
        // What was programmed stays programmed when the report itself is refused: it is not written a second time.
        if (schedule && programmed.current !== JSON.stringify(schedule)) { await professionalMutation(`${endpoint}/schedules`, schedule); programmed.current = JSON.stringify(schedule); }
        await professionalMutation(`${endpoint}/generate`, { reportType: kind, title, description: text(data, "description"), periodStart: from, periodEnd: to, ...narrowing });
      } catch (issue) { throw workError(locale, issue); }
    }, t(schedule ? "rp.askedAndRepeated" : "rp.asked"), onClose);
  }

  return <FinanceFormDialog open locale={locale} title={t("rp.newTitle")} formId="new-report" submitLabel={t("rp.prepare")} busy={saving} error={error} className="max-w-2xl" onClose={onClose} onSubmit={submit}>
    {failure && !error ? <ProfessionalError message={failureWords(locale, failure)} notify={false} /> : null}
    <Group title={t("rp.which")}>
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">{kinds.map((id) => <label key={id} className={`flex min-h-11 min-w-0 cursor-pointer items-start gap-3 rounded-control border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-dtsc-focus ${kind === id ? "border-dtsc-ink bg-dtsc-page" : "border-dtsc-border"}`}>
        <input type="radio" name="reportKind" value={id} checked={kind === id} onChange={() => setKind(id)} className="mt-0.5 size-5 shrink-0 accent-[var(--dtsc-action)]" />
        <span className="min-w-0"><span className="block text-body font-semibold text-dtsc-ink">{reportKindName(locale, id)}</span><span className="block text-meta text-dtsc-muted">{t(`rp.told.${id}`)}</span></span>
      </label>)}</div>
    </Group>
    <Group title={t("rp.whichPeriod")} help={period === "CUSTOM" ? undefined : periodWords(locale, dates.from || null, dates.to || null)}>
      <div className="flex min-w-0 flex-wrap gap-2">{REPORT_PERIODS.map((id) => <ChoiceChip key={id} name="reportPeriod" checked={period === id} onChange={() => setPeriod(id)}>{t(`rp.period.${id}`)}</ChoiceChip>)}</div>
      {period === "CUSTOM" ? <div className={`${GRID} pt-3`}>
        <Field label={t("rp.from")} help=""><Input name="periodStart" type="date" required defaultValue={start?.periodStart || ""} /></Field>
        <Field label={t("rp.to")} help=""><Input name="periodEnd" type="date" required defaultValue={start?.periodEnd || ""} /></Field>
      </div> : null}
    </Group>
    {canRepeat ? <Group title={t("rp.repeat")} help={repeat === "NO" ? undefined : t(`rp.repeatTold.${repeat}`)}>
      <div className="flex min-w-0 flex-wrap gap-2">{REPEATS.map((id) => <ChoiceChip key={id} name="reportRepeat" checked={repeat === id} onChange={() => setRepeat(id)}>{t(`rp.repeat.${id}`)}</ChoiceChip>)}</div>
    </Group> : null}
    <details className="group min-w-0" open={filtered || undefined}>
      <summary className={SUMMARY}>{t("rp.options")}</summary>
      <div className={`${GRID} pt-2`}>
        {repeat === "NO" ? null : <>
          {repeat === "WEEKLY" ? <Field label={t("rp.weekday")} help=""><NativeSelect name="dayOfWeek" defaultValue="1" items={[1, 2, 3, 4, 5, 6, 0].map((day) => ({ id: String(day), label: weekday(day) }))} /></Field> : null}
          {repeat === "MONTHLY" ? <Field label={t("rp.monthday")} help={t("rp.monthdayHelp")}><Input name="dayOfMonth" type="number" min={1} max={31} defaultValue={1} required /></Field> : null}
          <Field label={t("rp.hour")} help={t("rp.hourHelp", { zone: timeZone })}><Input name="hour" type="number" min={0} max={23} defaultValue={7} required /></Field>
          <Field key={repeat} label={t("rp.covers")} help=""><NativeSelect name="periodMode" defaultValue={COVERED[repeat]} items={COVERED_PERIODS.map((id) => ({ id, label: t(`rp.covers.${id}`) }))} /></Field>
          <div className={WIDE}><label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" checked={mail} disabled={!emailReady} onChange={(event) => setMail(event.target.checked)} className="size-5 shrink-0 accent-[var(--dtsc-action)]" />{t(emailReady ? "rp.mail" : "rp.mailOff")}</label>
            {mail ? <Field label={t("rp.mailTo")} help={t("rp.mailToHelp")}><textarea name="recipientEmails" rows={2} required className={FINANCE_TEXTAREA} /></Field> : null}</div>
        </>}
        <div className={WIDE}><Field label={t("title")} help={t("rp.titleHelp")}><Input name="title" minLength={3} maxLength={160} placeholder={reportKindName(locale, kind)} defaultValue={start?.title && start.title !== reportKindName(locale, asked) ? start.title : ""} autoComplete="off" /></Field></div>
        {filters.includes("budgetId") ? <Field label={t("rp.budget")} help=""><NativeSelect name="budgetId" defaultValue={start?.budgetId || ""} items={choices(locale, options.budgets, t("rp.allBudgets"))} /></Field> : null}
        {filters.includes("supplierId") ? <Field label={t("rp.supplier")} help=""><NativeSelect name="supplierId" defaultValue={start?.supplierId || ""} items={choices(locale, options.suppliers, t("rp.allSuppliers"))} /></Field> : null}
        <Field label={t("department")} help=""><NativeSelect name="departmentId" defaultValue={start?.departmentId || ""} items={choices(locale, options.departments, t("allDepartments"))} /></Field>
        {filters.includes("category") ? <Field label={t("rp.category")} help=""><NativeSelect name="category" defaultValue={start?.category || ""} items={choices(locale, options.categories, t("rp.allCategories"))} /></Field> : null}
        <Field label={t("rp.currency")} help={t("rp.currencyHelp")}><NativeSelect name="currency" defaultValue={start?.currency || ""} items={choices(locale, options.currencies, t("rp.allCurrencies"))} /></Field>
        <div className={WIDE}><Field label={t("description")} help=""><textarea name="description" rows={2} maxLength={5000} defaultValue={start?.description || ""} className={FINANCE_TEXTAREA} /></Field></div>
      </div>
    </details>
  </FinanceFormDialog>;
}

/** The filters of the list, kept under a name. */
export function KeepFiltersForm({ endpoint, kind, filters, canShare, onClose, onChanged }: { endpoint: string; kind: string; filters: Record<string, string>; canShare: boolean; onClose: () => void; onChanged: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { saving, error, save } = useHrSaver(onChanged);
  return <FinanceFormDialog open locale={locale} title={t("rp.keep")} formId="keep-report-filters" submitLabel={t("save")} busy={saving} error={error} editor={false} className="max-w-lg" onClose={onClose} onSubmit={(event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void save(async () => { try { await professionalMutation(`${endpoint}/views`, { reportType: isReportKind(kind) ? kind : REPORT_KINDS[0], name: text(data, "name"), visibility: data.get("shared") ? "ORGANIZATION" : "PERSONAL", filters, dimensions: [], sort: [], isDefault: false, isFavorite: false }); } catch (issue) { throw workError(locale, issue); } }, t("rp.kept"), onClose);
  }}>
    <Field label={t("rp.keepName")} help=""><Input name="name" required minLength={2} maxLength={160} autoComplete="off" /></Field>
    {canShare ? <label className="flex min-h-11 items-center gap-3 text-body text-dtsc-ink"><input type="checkbox" name="shared" className="size-5 shrink-0 accent-[var(--dtsc-action)]" />{t("rp.keepShared")}</label> : null}
  </FinanceFormDialog>;
}
