import { consoleCopy } from "@/lib/i18n";
import Link from "next/link";
import { ArrowUpRight, ChevronRight, AlertTriangle, Building2, Clock3, CreditCard, Database, Gauge, Layers3, ShieldCheck, Ticket, Users } from "lucide-react";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { formatUserDateTime } from "@/lib/user-format";
import type { ConsoleActionItem, ConsoleHealthSignal, ConsoleMetric } from "@/lib/console/console-overview";

export type ConsoleEvent = {
  id: string;
  title: string;
  detail: string;
  createdAt: string;
  severity: string;
};

type ConsoleSaasOverviewProps = {
  locale: "fr" | "en";
  timezone: string;
  security: boolean;
  pendingPayroll: number;
  pendingWork: number;
  position: "ceo" | "coo" | null;
  metrics: ConsoleMetric[];
  actionQueue: ConsoleActionItem[];
  healthSignals: ConsoleHealthSignal[];
  incidents: ConsoleEvent[];
  sensitiveAudits: ConsoleEvent[];
  securityEvents: ConsoleEvent[];
};

const icons = {
  organizations: Building2,
  subscriptions: CreditCard,
  expiring: AlertTriangle,
  tickets: Ticket,
  critical: AlertTriangle,
  users: Users,
  modules: Layers3,
  platform: Gauge,
} as const;

export function ConsoleSaasOverview({ locale, timezone, position, pendingPayroll, pendingWork, security, metrics, actionQueue, healthSignals, incidents, sensitiveAudits, securityEvents }: ConsoleSaasOverviewProps) {
  const tr = consoleCopy(locale);
  const en = locale === "en";
  const formatDateTime = (value: string) => formatUserDateTime(value, { locale, timezone });
  const summary = "flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold text-dtsc-ink";
  return (
    <section data-console-decisions className="min-w-0 max-w-full divide-y divide-dtsc-border">
      <div className="flex flex-wrap items-center justify-between gap-3 py-2">
        <h2 className="text-xl font-bold tracking-tight text-dtsc-ink">{en ? "Needs attention" : "À traiter"}</h2>
        <Link href="/activities" className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-dtsc-blue">{en ? "My day" : "Ma journée"}<Clock3 size={16} aria-hidden /></Link>
      </div>
      {position && <div className="grid grid-cols-2 gap-2 py-3 text-sm font-semibold sm:gap-4">
        <Link className="grid min-h-11 gap-1 rounded-xl bg-dtsc-action px-3 py-3 text-dtsc-action-text focus-visible:outline-offset-2 sm:px-4" href={`/admin/${position}?panel=payroll-approvals`}>
          <span className="flex items-center justify-between text-2xl font-bold tabular-nums">{pendingPayroll}<ArrowUpRight size={18} aria-hidden /></span>
          {en ? "Payroll to review" : "Paies à examiner"}
        </Link>
        <Link className="grid min-h-11 gap-1 rounded-xl border border-teal-600/30 bg-teal-500/10 px-3 py-3 text-teal-900 focus-visible:outline-offset-2 dark:text-teal-200 sm:px-4" href={`/admin/${position}?panel=work-approvals`}>
          <span className="flex items-center justify-between text-2xl font-bold tabular-nums">{pendingWork}<ArrowUpRight size={18} aria-hidden /></span>
          {en ? "Work to review" : "Prestations à examiner"}
        </Link>
      </div>}
      <ActionQueue actions={actionQueue} en={en} />
      <details className="group">
        <summary className={summary}><ChevronRight className="shrink-0 group-open:rotate-90" size={16} aria-hidden />{en ? "Performance and sources" : "Indicateurs et sources"}</summary>
      <div className="max-w-full overflow-x-auto overscroll-x-contain pb-2" aria-label={tr("Indicateurs principaux de la Console")}>
        <div className="flex min-w-max snap-x snap-mandatory gap-4 lg:grid lg:min-w-0 lg:grid-cols-4 xl:grid-cols-5">
          {metrics.map((metric) => {
            const Icon = icons[metric.icon];
            return (
              <Link
                key={metric.code}
                href={metric.href}
                className="dtsc-card w-[min(82vw,19rem)] shrink-0 snap-start overflow-hidden p-4 transition hover:-translate-y-0.5 hover:border-cyan-300 lg:w-auto"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">{metric.label}</p>
                    <p className="mt-2 break-words text-2xl font-black text-dtsc-ink">{metric.value}</p>
                  </div>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-dtsc-soft text-dtsc-blue"><Icon className="h-4 w-4" /></span>
                </div>
                <p className="mt-3 break-words text-xs leading-5 text-dtsc-muted">{metric.helper}</p>
                <dl className="mt-3 space-y-1 border-t border-dtsc-border pt-3 text-[0.7rem] leading-5 text-dtsc-muted">
                  <div className="flex min-w-0 justify-between gap-3"><dt className="font-black">{tr("Source")}</dt><dd className="min-w-0 break-words text-right">{metric.source}</dd></div>
                  <div className="flex min-w-0 justify-between gap-3"><dt className="font-black">{tr("Période")}</dt><dd className="min-w-0 break-words text-right">{metric.period}</dd></div>
                  <div className="flex min-w-0 justify-between gap-3"><dt className="font-black">{tr("Unité")}</dt><dd className="min-w-0 break-words text-right">{metric.unit}</dd></div>
                </dl>
                <p className="mt-2 flex min-w-0 items-center gap-1 text-[0.68rem] font-semibold text-dtsc-muted"><Clock3 className="h-3 w-3 shrink-0" /><span className="min-w-0 break-words">{formatDateTime(metric.freshness)}</span></p>
              </Link>
            );
          })}
        </div>
      </div>

      </details>
      {security && <details className="group">
        <summary className={summary}><ChevronRight className="shrink-0 group-open:rotate-90" size={16} aria-hidden />{en ? "Platform signals and recent events" : "Signaux de la plateforme et événements récents"}</summary>
        <PlatformHealth locale={locale} signals={healthSignals} formatDateTime={formatDateTime} />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-3">
        <ConsoleEventPanel locale={locale} formatDateTime={formatDateTime} title={tr("Incidents récents")} description={tr("Incidents persistés et signaux techniques réels.")} events={incidents} href="/admin/security-audit?source=API" />
        <ConsoleEventPanel locale={locale} formatDateTime={formatDateTime} title={tr("Activités audit sensibles")} description={tr("Actions critiques ou à forte portée opérationnelle.")} events={sensitiveAudits} href="/admin/security-audit?source=AUDIT" />
        <ConsoleEventPanel locale={locale} formatDateTime={formatDateTime} title={tr("Événements de sécurité")} description={tr("Accès refusés, authentification et alertes.")} events={securityEvents} href="/admin/security-audit?source=AUDIT&result=SECURITY" />
      </div>
      </details>}
    </section>
  );
}

function ActionQueue({ actions, en }: { actions: ConsoleActionItem[]; en: boolean }) {
  return <ul className="divide-y divide-dtsc-border">
    {actions.map(action => <li key={action.id}>
      <Link href={action.href} className="flex min-h-14 items-center gap-3 py-3 text-sm hover:bg-dtsc-soft">
        <span className={`min-w-10 rounded-xl px-2 py-2 text-center font-bold tabular-nums ${action.priority === "CRITICAL" ? "bg-red-500/10 text-red-700 dark:text-red-300" : "bg-amber-500/10 text-amber-800 dark:text-amber-200"}`}>{action.count}</span>
        <span className="min-w-0 flex-1"><strong className="block text-dtsc-ink">{action.title}</strong>
          <span className="text-xs text-dtsc-muted">{action.detail}</span></span>
        <span className="font-semibold text-dtsc-blue">{en ? "Open" : "Ouvrir"}</span>
      </Link>
    </li>)}
    {!actions.length && <li className="py-4 text-sm text-dtsc-muted">{en ? "No platform alerts for your role." : "Aucune alerte de plateforme à traiter pour votre profil."}</li>}
  </ul>;
}

function PlatformHealth({ locale, signals, formatDateTime }: { locale: "fr" | "en"; signals: ConsoleHealthSignal[]; formatDateTime: (value: string) => string }) {
  const tr = consoleCopy(locale);
  return (
    <article className="dtsc-card min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-600">{tr("Santé plateforme")}</p>
          <h2 className="mt-1 break-words text-lg font-black text-dtsc-ink">{tr("Signaux observables")}</h2>
        </div>
        <Database className="h-5 w-5 shrink-0 text-cyan-600" />
      </div>
      <div className="mt-4 max-w-full overflow-x-auto rounded-2xl border border-dtsc-border">
        <table className="w-full min-w-[42rem] text-left text-sm">
          <thead className="bg-dtsc-page text-xs uppercase tracking-[0.1em] text-dtsc-muted"><tr><th className="px-3 py-3">{tr("Composant")}</th><th className="px-3 py-3">{tr("Statut")}</th><th className="px-3 py-3">{tr("Signal réel")}</th><th className="px-3 py-3">{tr("Actualisé")}</th></tr></thead>
          <tbody className="divide-y divide-dtsc-border">
            {signals.map((signal) => (
              <tr key={signal.code}>
                <td className="px-3 py-3 font-black text-dtsc-ink">{signal.label}</td>
                <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-[0.65rem] font-black ${healthClassName(signal.status)}`}>{formatEnumLabelForLocale(signal.status, locale)}</span></td>
                <td className="max-w-md px-3 py-3"><p className="break-words text-dtsc-muted">{signal.detail}</p><p className="mt-1 break-words text-[0.68rem] font-semibold text-dtsc-muted">{signal.source}</p></td>
                <td className="whitespace-nowrap px-3 py-3 text-xs text-dtsc-muted">{formatDateTime(signal.checkedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}

function ConsoleEventPanel({ title, description, events, href, formatDateTime, locale }: { locale: "fr" | "en"; formatDateTime: (value: string) => string; title: string; description: string; events: ConsoleEvent[]; href: string }) {
  const tr = consoleCopy(locale);
  return (
    <article className="dtsc-card min-w-0 max-w-full overflow-hidden p-4 sm:p-5">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0"><h2 className="break-words font-black text-dtsc-ink">{title}</h2><p className="mt-1 break-words text-xs leading-5 text-dtsc-muted">{description}</p></div>
        <ShieldCheck className="h-5 w-5 shrink-0 text-cyan-600" />
      </div>
      <div className="mt-4 space-y-2">
        {events.map((event) => (
          <div key={`${event.id}-${event.createdAt}`} className="min-w-0 rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm font-black text-dtsc-ink">{event.title}</p><span className={`rounded-full px-2.5 py-1 text-[0.65rem] font-black ${severityClassName(event.severity)}`}>{formatEnumLabelForLocale(event.severity, locale)}</span></div>
            <p className="mt-1 break-words text-xs leading-5 text-dtsc-muted">{event.detail}</p><p className="mt-1 text-[0.68rem] text-dtsc-muted">{formatDateTime(event.createdAt)}</p>
          </div>
        ))}
        {!events.length ? <p className="rounded-2xl border border-dashed border-dtsc-border bg-dtsc-page p-4 text-sm text-dtsc-muted">{tr("Aucun événement correspondant.")}</p> : null}
      </div>
      <Link href={href} className="mt-4 inline-flex min-h-10 items-center rounded-xl border border-dtsc-border px-4 text-sm font-black text-dtsc-blue hover:bg-dtsc-soft">{tr("Ouvrir la section")}</Link>
    </article>
  );
}

function severityClassName(value: string) {
  if (/CRITICAL|MAJOR/i.test(value)) return "bg-red-900 text-white";
  if (/ERROR|FAILED|HIGH/i.test(value)) return "bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-200";
  if (/WARNING|MEDIUM|DEGRADED/i.test(value)) return "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-200";
  if (/SUCCESS|OPERATIONAL|LOW/i.test(value)) return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200";
  return "bg-slate-100 text-slate-700 dark:bg-slate-900 dark:text-slate-200";
}

function healthClassName(value: ConsoleHealthSignal["status"]) { return severityClassName(value); }
