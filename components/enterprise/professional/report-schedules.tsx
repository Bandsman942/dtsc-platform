"use client";

import { useCallback, useEffect, useState } from "react";
import { Archive, PauseCircle, PlayCircle } from "lucide-react";
import { FinanceRecordDialog } from "@/components/enterprise/professional/finance-register";
import { useHrSaver } from "@/components/enterprise/professional/hr-contracts-view";
import { useProfessionalErpLocale, type ProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ProfessionalError, ProfessionalLoading, professionalMutation, professionalRequest } from "@/components/enterprise/professional/professional-erp-ui";
import { ProjectActDialog, type ProjectAct } from "@/components/enterprise/professional/project-acts";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { RecordFacts, RegisterStanding } from "@/components/enterprise/professional/register-parts";
import { COVERED_PERIODS } from "@/components/enterprise/professional/report-forms";
import { failureWords, momentWords, reportKindName, reportName } from "@/components/enterprise/professional/report-parts";
import { workError, workText } from "@/components/enterprise/professional/work-parts";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";
import { EmptyState } from "@/components/workspace/empty-state";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreIntlLocale } from "@/lib/enterprise-core-i18n";
import type { ReportFailure } from "@/lib/enterprise/finance/report-rules";

type Run = { id: string; dueAt: string; status: string; deliveryStatus: string; completedAt: string | null; reportId: string | null; failure: ReportFailure | null };
export type ReportSchedule = {
  id: string; revision: number; name: string; reportType: string; reportTitle: string; frequency: string; timeZone: string; hour: number; minute: number; dayOfWeek: number | null; dayOfMonth: number | null;
  isEnabled: boolean; nextRunAt: string; createdByName: string | null; periodMode: string; recipientEmails: string[]; runs: Run[];
};

const clock = (locale: ProfessionalErpLocale, schedule: Pick<ReportSchedule, "hour" | "minute">) => new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4, schedule.hour, schedule.minute)));
/** When it is made: "Chaque mois, le 1er à 07:00". */
function rhythm(locale: ProfessionalErpLocale, schedule: ReportSchedule) {
  const t = workText(locale);
  const time = clock(locale, schedule);
  if (schedule.frequency === "WEEKLY") return t("rp.everyWeek", { day: new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, 0, 4 + (schedule.dayOfWeek ?? 1)))), time });
  if (schedule.frequency === "MONTHLY") return schedule.dayOfMonth === 1 ? t("rp.everyMonthFirst", { time }) : t("rp.everyMonth", { day: schedule.dayOfMonth ?? 1, time });
  return t("rp.everyDay", { time });
}
const covered = (locale: ProfessionalErpLocale, mode: string) => (COVERED_PERIODS as readonly string[]).includes(mode) ? workText(locale)(`rp.covers.${mode as (typeof COVERED_PERIODS)[number]}`) : workText(locale)("rp.coversDates");
const going = (run: Run) => ["QUEUED", "DELIVERING"].includes(run.status);
function runWords(locale: ProfessionalErpLocale, run: Run) {
  const t = workText(locale);
  if (run.status === "FAILED") return failureWords(locale, run.failure);
  if (going(run)) return t("rp.soon");
  return t(run.deliveryStatus === "ARCHIVED_EMAIL_SENT" ? "rp.ranMailed" : ["EMAIL_FAILED", "EMAIL_UNAVAILABLE"].includes(run.deliveryStatus) ? "rp.ranNotMailed" : "rp.ran");
}

/** The reports that are made by themselves. Read by whoever manages the module. */
export function ReportSchedules({ endpoint, organizationId, refreshKey, onRead, onOpenReport }: { endpoint: string; organizationId: string; refreshKey: number; onRead: (count: number) => void; onOpenReport: (id: string) => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const [items, setItems] = useState<ReportSchedule[] | null>(null);
  const [failed, setFailed] = useState("");
  const [again, setAgain] = useState(0);
  const [openedId, setOpenedId] = useState("");
  const [act, setAct] = useState<ProjectAct | null>(null);
  const changed = useCallback(() => setAgain((value) => value + 1), []);
  const { saving, error, setError, save } = useHrSaver(changed);
  useEffect(() => {
    let active = true;
    void professionalRequest<{ items: ReportSchedule[] }>(`${endpoint}/schedules`)
      .then((body) => { if (!active) return; setItems(body.items); setFailed(""); onRead(body.items.length); })
      .catch(() => { if (active) setFailed(workText(locale)("rp.notRead")); });
    return () => { active = false; };
  }, [again, endpoint, locale, onRead, refreshKey]);

  const nameOf = (schedule: ReportSchedule) => reportName(locale, { title: schedule.name, reportType: schedule.reportType });
  const opened = items?.find((item) => item.id === openedId) || null;
  const send = async (schedule: ReportSchedule, action: "ENABLE" | "DISABLE" | "ARCHIVE") => { try { await professionalMutation(`${endpoint}/schedules/${schedule.id}`, { action, revision: schedule.revision }, "PATCH"); } catch (issue) { changed(); throw workError(locale, issue); } };
  const actionsOf = (schedule: ReportSchedule): BusinessContextAction[] => [
    schedule.isEnabled ? { id: "pause", label: t("rp.pause"), icon: PauseCircle, disabled: saving, onSelect: () => void save(() => send(schedule, "DISABLE"), t("rp.paused"), () => {}) }
      : { id: "resume", label: t("rp.resume"), icon: PlayCircle, disabled: saving, onSelect: () => void save(() => send(schedule, "ENABLE"), t("rp.resumed"), () => {}) },
    { id: "stop", label: t("rp.stop"), icon: Archive, destructive: true, disabled: saving, onSelect: () => setAct({ about: nameOf(schedule), title: t("rp.stop"), consequence: t("rp.stopTold"), confirmLabel: t("rp.stop"), destructive: true, done: t("rp.stopped"), write: async () => { await send(schedule, "ARCHIVE"); setOpenedId(""); } }) },
  ];
  const next = (schedule: ReportSchedule) => schedule.isEnabled ? t("rp.nextOn", { date: momentWords(locale, schedule.nextRunAt, schedule.timeZone) }) : "";
  const standing = (schedule: ReportSchedule, inRecord = false) => <RegisterStanding inRecord={inRecord}>
    {schedule.runs[0]?.status === "FAILED" ? <StatusBadge tone="danger">{t("rp.lastFailed")}</StatusBadge> : null}
    <StatusBadge tone={schedule.isEnabled ? "success" : "neutral"}>{t(schedule.isEnabled ? "rp.active" : "rp.onPause")}</StatusBadge>
  </RegisterStanding>;

  return <>
    {failed ? <ProfessionalError message={failed} /> : !items ? <ProfessionalLoading /> : !items.length ? <EmptyState compact title={t("rp.noneProgrammed")} description={t("rp.noneProgrammedHelp")} />
      : <BusinessList ariaLabel={t("rp.programmed")}>{items.map((schedule) => <BusinessListItem key={schedule.id} title={nameOf(schedule)} status={standing(schedule)} meta={rhythm(locale, schedule)} description={next(schedule) || covered(locale, schedule.periodMode)}
        onOpen={() => setOpenedId(schedule.id)} openLabel={t("open", { name: nameOf(schedule) })} actions={<ContextActions label={t("actionsFor", { name: nameOf(schedule) })} actions={actionsOf(schedule)} />} />)}</BusinessList>}
    <FinanceRecordDialog open={Boolean(opened) && !act} locale={locale} title={opened ? nameOf(opened) : ""} description={opened ? reportKindName(locale, opened.reportType) : undefined} actions={opened ? actionsOf(opened) : []} busy={saving} error={error} onClose={() => { setOpenedId(""); setError(""); }}>
      {opened ? <>
        {standing(opened, true)}
        <RecordFacts facts={[
          { label: t("rp.when"), value: rhythm(locale, opened) }, { label: t("rp.covers"), value: covered(locale, opened.periodMode) },
          ...(opened.isEnabled ? [{ label: t("rp.next"), value: momentWords(locale, opened.nextRunAt, opened.timeZone) }] : []), { label: t("rp.zone"), value: opened.timeZone },
          { label: t("rp.programmedBy"), value: opened.createdByName || t("rp.someone") }, ...(opened.recipientEmails.length ? [{ label: t("rp.mailTo"), value: opened.recipientEmails.join(", ") }] : []),
        ]} />
        <RecordSection title={t("rp.lastTimes")} count={opened.runs.length}>
          {opened.runs.length ? <BusinessList ariaLabel={t("rp.lastTimes")}>{opened.runs.map((run) => <BusinessListItem key={run.id} title={momentWords(locale, run.dueAt, opened.timeZone)} meta={runWords(locale, run)} status={run.status === "FAILED" ? <StatusBadge tone="danger">{t("rp.notMade")}</StatusBadge> : undefined}
            {...(run.reportId ? { onOpen: () => { const id = run.reportId as string; setOpenedId(""); onOpenReport(id); }, openLabel: t("rp.openMade", { date: momentWords(locale, run.dueAt, opened.timeZone) }) } : {})} />)}</BusinessList> : <p className="text-body text-dtsc-muted">{t("rp.neverRan")}</p>}
        </RecordSection>
      </> : null}
    </FinanceRecordDialog>
    <ProjectActDialog organizationId={organizationId} act={act} onClose={() => setAct(null)} onChanged={changed} />
  </>;
}
