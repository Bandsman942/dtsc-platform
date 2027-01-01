"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { professionalErpDate, professionalErpDateTime, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { ReasonNote } from "@/components/enterprise/professional/project-parts";
import { RecordSection } from "@/components/enterprise/professional/record-sections";
import { RecordFacts } from "@/components/enterprise/professional/register-parts";
import { departmentLabel, workText } from "@/components/enterprise/professional/work-parts";
import { causeWords, DefinitionStanding, entityName, RunStanding, runTitle, stepDetail, Trail, triggerWords, type DefinitionRecord, type People, type RunRecord, type TrailStep } from "@/components/enterprise/professional/workflow-words";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreIntlLocale } from "@/lib/enterprise-core-i18n";
import { draftOf, stepsInOrder } from "@/lib/enterprise/workflows/draft-editing";
import { isStopped } from "@/lib/enterprise/workflows/run-rules";
import { workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";

const LINK = "inline-flex min-h-11 items-center gap-2 rounded-control text-body font-semibold text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus";
const hour = (locale: "fr" | "en", value: string) => new Intl.DateTimeFormat(enterpriseCoreIntlLocale(locale), { hour: "2-digit", minute: "2-digit" }).format(new Date(value));
const sameDay = (left: string, right: string) => new Date(left).toDateString() === new Date(right).toDateString();

/** One record that goes through a workflow: what stopped it first, then how far it went. */
export function RunBody({ run }: { run: RunRecord }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const stopped = isStopped(run.status);
  const current = [...run.done].reverse().find((step) => !["SUCCEEDED", "SKIPPED"].includes(step.status));
  const cause = stopped ? causeWords(locale, { ...run, stepType: current?.stepType }) : null;
  const answers = ["TRUE", "FALSE", "APPROVED", "REJECTED", "CANCELLED"] as const;
  const answer = (value: string | null) => answers.find((entry) => entry === value);
  // "Montant dépasse 500 ? Oui", and "Validation : accepté".
  const answered = (name: string, said: string) => !said ? name : /\?\s*$/.test(name) ? `${name} ${said.charAt(0).toUpperCase()}${said.slice(1)}` : `${name}${locale === "fr" ? " : " : ": "}${said}`;
  const over = ["COMPLETED", "REJECTED", "CANCELLED"].includes(run.status);
  const trail: TrailStep[] = [
    ...run.done.map((step, index): TrailStep => {
      const said = answer(step.outcome), now = !over && step === current;
      const when = step.at ? sameDay(step.at, run.startedAt) ? hour(locale, step.at) : professionalErpDateTime(step.at, locale) : "";
      return {
        key: `${step.code}:${index}`, title: step.stepType === "START" ? t(run.triggerType === "MANUAL" ? "wf.begunByHand" : "wf.begunAlone") : answered(step.name, said ? t(`wf.answer.${said}`) : ""), state: now ? stopped ? "stopped" : "now" : "done",
        detail: now && cause ? cause.title : now && run.waitsFor ? t("wf.waitsFor", { name: run.waitsFor }) : now && run.resumeAt ? t("wf.waitsUntil", { date: professionalErpDateTime(run.resumeAt, locale) }) : step.status === "SKIPPED" ? t("wf.skipped") : [when, step.by].filter(Boolean).join(" · ") || undefined,
      };
    }),
    ...run.ahead.map((step): TrailStep => ({ key: `ahead:${step.code}`, title: step.name, state: "ahead" })),
  ];
  return <>
    <RunStanding run={run} locale={locale} inRecord />
    {cause ? <ReasonNote title={cause.title}>{`${cause.help} ${t(run.actions.includes("RETRY") ? "wf.why.kept" : run.actions.includes("RESTART") ? "wf.why.spent" : "wf.why.kept")}`}</ReasonNote> : null}
    <RecordFacts facts={[
      { label: entityName(locale, run.sourceEntityType), value: run.url ? <Link href={run.url} className={LINK} aria-label={`${t("wf.openRecord")} · ${runTitle(locale, run)}`}>{[run.title, run.reference].filter(Boolean).join(" · ") || t("wf.openRecord")}<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></Link> : [run.title, run.reference].filter(Boolean).join(" · ") || t("wf.recordGone") },
      { label: t("wf.start"), value: professionalErpDateTime(run.startedAt, locale) }, { label: t("wf.startedBy"), value: run.startedByName || t("wf.alone") },
      ...(run.department ? [{ label: t("department"), value: departmentLabel(locale, run.department) }] : []), ...(run.completedAt ? [{ label: t("wf.ended"), value: professionalErpDateTime(run.completedAt, locale) }] : []), { label: t("wf.version"), value: String(run.version.versionNumber) },
    ]} />
    {trail.length ? <RecordSection title={t("wf.happened")}><Trail steps={trail} locale={locale} label={t("wf.happened")} /></RecordSection> : null}
    {run.sourceActivityId ? <Link href={workCoordinationDeepLink("ACTIVITY", run.sourceActivityId)} className={LINK}>{t("wf.openActivity")}<ExternalLink className="size-4 shrink-0" aria-hidden="true" /></Link> : null}
  </>;
}

/** A workflow, read as sentences: when it starts, what it does, and how it has been used. */
export function DefinitionBody({ record, people, onRuns }: { record: DefinitionRecord; people: People; onRuns?: () => void }) {
  const locale = useProfessionalErpLocale();
  const t = workText(locale);
  const { definition } = record;
  const working = definition.versions.find((version) => version.status === "PUBLISHED"), draft = definition.versions.find((version) => version.status === "DRAFT");
  const shown = working || draft || definition.versions[0];
  const version = shown ? draftOf(shown) : null;
  const trigger = triggerWords(locale, definition, true);
  const steps = version ? stepsInOrder(version) : [];
  const trail = version ? steps.filter((step) => step.stepType !== "END" || steps.length <= 2).map((step, index): TrailStep => ({
    key: step.code, state: "ahead", title: <span className="text-dtsc-ink">{step.stepType === "START" ? trigger : step.name}</span>,
    detail: step.stepType === "START" ? undefined : stepDetail(locale, version, step, steps[index + 1]?.code, { people, choices: record.choices, trigger }),
  })) : [];
  return <>
    <DefinitionStanding definition={definition} locale={locale} inRecord />
    {working && draft ? <p className="text-body text-dtsc-muted">{t("wf.draftBeside", { count: working.versionNumber })}</p> : null}
    {definition.description ? <p className="text-body text-dtsc-ink [overflow-wrap:anywhere]">{definition.description}</p> : null}
    <RecordFacts facts={[
      { label: t("wf.starts"), value: trigger }, { label: t("wf.usage"), value: record.runs === 0 ? t("wf.timesNone") : record.runs === 1 ? t("wf.timesOne") : t("wf.times", { count: record.runs }) },
      { label: t("wf.author"), value: [definition.createdByName, professionalErpDate(definition.createdAt, locale)].filter(Boolean).join(" · ") }, { label: t("wf.version"), value: shown ? String(shown.versionNumber) : "—" },
    ]} />
    {onRuns && record.everRan ? <Button type="button" variant="outline" className="w-fit" onClick={onRuns}>{t("wf.seeRuns")}</Button> : null}
    {trail.length ? <RecordSection title={t("wf.steps")} count={trail.length}><Trail steps={trail} locale={locale} label={t("wf.steps")} /></RecordSection> : null}
    {definition.versions.length > 1 ? <RecordSection title={t("wf.versions")} count={definition.versions.length} open={false}>
      <BusinessList ariaLabel={t("wf.versions")}>{definition.versions.map((entry) => <BusinessListItem key={entry.id} title={t("wf.versionOne", { count: entry.versionNumber })} status={<StatusBadge tone={entry.status === "PUBLISHED" ? "success" : "neutral"}>{t(entry.status === "PUBLISHED" ? "wf.st.PUBLISHED" : entry.status === "DRAFT" ? "wf.st.DRAFT" : "wf.v.RETIRED")}</StatusBadge>}
        meta={[entry.publishedAt ? t("wf.publishedOn", { date: professionalErpDate(entry.publishedAt, locale) }) : t("wf.createdOn", { date: professionalErpDate(entry.createdAt, locale) }), entry.publishedByName].filter(Boolean).join(" · ")} />)}</BusinessList>
    </RecordSection> : null}
  </>;
}
