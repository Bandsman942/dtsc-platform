import { consoleCopy } from "@/lib/i18n";
import Link from "next/link";
import { Activity, BarChart3, CreditCard, FileText, Gauge, Mail, MessageSquare, ShieldCheck, Ticket, Users, type LucideIcon } from "lucide-react";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { userLocale } from "@/lib/user-format";
import { StatCard } from "@/components/dashboard/stat-card";

type MetricPoint = {
  label: string;
  value: number;
};

type BreakdownItem = {
  label: string;
  value: number;
};

type TopModel = {
  model: string;
  count: number;
  tokens: number;
};

type AdminOverviewMetricsProps = {
  locale: "fr" | "en";
  selectedPeriod: number;
  selectedDate?: string;
  totals: {
    users: number;
    activeUsers: number;
    conversations: number;
    messages: number;
    tokens: number;
  };
  period: {
    users: number;
    conversations: number;
    messages: number;
    tokens: number;
    tickets: number;
    resolvedTickets: number;
    visits: number;
    contacts: number;
    subscribers: number;
    payments: number;
    revenue: number;
    revenuesByCurrency?: { currency: string; amount: number; count: number }[];
    apiErrors: number;
    readyDocuments: number;
    publishedPublications: number;
    draftPublications: number;
  };
  series: {
    visits: MetricPoint[];
    messages: MetricPoint[];
    tokens: MetricPoint[];
  };
  breakdowns: {
    roles: BreakdownItem[];
    tickets: BreakdownItem[];
    payments: BreakdownItem[];
  };
  topModels: TopModel[];
};

export function AdminOverviewMetrics({
  locale,
  selectedPeriod,
  selectedDate,
  totals,
  period,
  series,
  breakdowns,
  topModels,
}: AdminOverviewMetricsProps) {
  const tr = consoleCopy(locale);
  const periodLabel = selectedDate ? tr("le {0}", [formatCompactDate(selectedDate, locale)]) : tr("sur {0} jours", [selectedPeriod]);

  const named = (items: BreakdownItem[]) => items.map((item) => ({ ...item, label: formatEnumLabelForLocale(item.label, locale) }));

  return (
    <div className="space-y-5">
      <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-sm font-black uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">{tr("Vue générale")}</p>
            <h2 className="mt-2 break-words text-2xl font-black text-dtsc-ink">{tr("Indicateurs de pilotage")} {periodLabel}</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-dtsc-muted">
              {tr("Filtrez la période pour suivre les comptes, l'usage IA, les visites, les tickets, les paiements et les contenus publics avec des données recalculées à chaque chargement.")}
            </p>
          </div>
          <form action="/admin" className="grid w-full min-w-0 gap-3 rounded-2xl border border-dtsc-border bg-dtsc-page p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:max-w-2xl">
            <input type="hidden" name="section" value="overview" />
            <label className="grid min-w-0 gap-1 text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">
              {tr("Période")}
              <select name="period" defaultValue={String(selectedPeriod)} className="h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-ink">
                {[7, 30, 90, 200].map((days) => (
                  <option key={days} value={days}>{days} {tr("jours")}</option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 gap-1 text-xs font-black uppercase tracking-[0.12em] text-dtsc-muted">
              {tr("Date précise")}
              <input type="date" name="date" defaultValue={selectedDate || ""} className="h-11 w-full min-w-0 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-bold text-dtsc-ink" />
            </label>
            <button className="inline-flex min-h-11 items-center max-w-full rounded-xl bg-dtsc-action px-5 py-3 text-sm font-black text-dtsc-action-text shadow-[0_12px_28px_rgba(0,43,91,0.25)] transition hover:bg-dtsc-action-hover">
              {tr("Filtrer")}
            </button>
          </form>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {[7, 30, 90, 200].map((days) => (
            <Link
              key={days}
              href={`/admin?section=overview&period=${days}`}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 py-2 text-sm font-black transition ${!selectedDate && selectedPeriod === days ? "border-cyan-300 bg-dtsc-action text-dtsc-action-text" : "border-dtsc-border bg-dtsc-surface text-dtsc-ink hover:border-cyan-300"}`}
            >
              {days} {tr("jours")}
            </Link>
          ))}
        </div>
      </section>

      <section className="grid min-w-0 gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard label={tr("Utilisateurs")} value={totals.users} helper={tr("{0} actifs · {1} nouveaux", [totals.activeUsers, period.users])} icon={Users} />
        <StatCard label={tr("Conversations")} value={totals.conversations} helper={tr("{0} nouvelles {1}", [period.conversations, periodLabel])} icon={MessageSquare} />
        <StatCard label={tr("Messages")} value={totals.messages} helper={tr("{0} messages {1}", [period.messages, periodLabel])} icon={MessageSquare} />
        <StatCard label={tr("Tokens IA")} value={totals.tokens} helper={tr("{0} tokens {1}", [period.tokens, periodLabel])} icon={BarChart3} />
        <StatCard label={tr("Visites")} value={period.visits} helper={tr("Audience publique {0}", [periodLabel])} icon={Activity} />
      </section>

      <section className="grid min-w-0 gap-4 xl:grid-cols-3">
        <MiniChart title={tr("Visites publiques")} points={series.visits} tone="cyan" />
        <MiniChart title={tr("Messages chatbot")} points={series.messages} tone="blue" />
        <MiniChart title={tr("Tokens consommés")} points={series.tokens} tone="emerald" />
      </section>

      <section className="grid min-w-0 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <KpiPanel
          icon={Ticket}
          title={tr("Support")}
          lines={[
            tr("{0} ticket(s) créés {1}", [period.tickets, periodLabel]),
            tr("{0} ticket(s) résolus {1}", [period.resolvedTickets, periodLabel]),
          ]}
          items={named(breakdowns.tickets)}
        />
        <KpiPanel
          icon={CreditCard}
          title={tr("Paiements")}
          lines={[
            tr("{0} paiement(s) confirmé(s) {1}", [period.payments, periodLabel]),
            ...(period.revenuesByCurrency?.length ? period.revenuesByCurrency.map((row) => tr("{0} {1} encaissés ({2})", [row.amount.toFixed(2), row.currency, row.count])) : [tr("Aucun encaissement")]),
          ]}
          items={named(breakdowns.payments)}
        />
        <KpiPanel
          icon={Mail}
          title={tr("Prospects & comptes")}
          lines={[
            tr("{0} demande(s) de contact", [period.contacts]),
            tr("{0} nouvel(le)s abonné(e)s newsletter", [period.subscribers]),
          ]}
          items={named(breakdowns.roles)}
        />
        <KpiPanel
          icon={FileText}
          title={tr("Contenus & documents")}
          lines={[
            tr("{0} publication(s) publique(s)", [period.publishedPublications]),
            tr("{0} brouillon(s), {1} document(s) prêt(s)", [period.draftPublications, period.readyDocuments]),
          ]}
          items={topModels.map((model) => ({ label: model.model, value: model.tokens || model.count }))}
        />
      </section>

      <section className="min-w-0 overflow-hidden rounded-2xl border border-dtsc-border bg-[#001736] p-4 text-white sm:p-6">
        <div className="flex min-w-0 items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-cyan-300" />
          <div className="min-w-0">
            <h2 className="font-black">{tr("Points de vigilance opérationnels")}</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-3">
              <Signal label={tr("Erreurs API")} value={period.apiErrors} helper={tr("À surveiller dans Audits")} />
              <Signal label={tr("Conversion prospects")} value={period.contacts + period.subscribers} helper={tr("Contacts + newsletter")} />
              <Signal label={tr("Intensité IA")} value={period.tokens} helper={tr("Tokens sur la période")} />
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function MiniChart({ title, points, tone }: { title: string; points: MetricPoint[]; tone: "cyan" | "blue" | "emerald" }) {
  const max = Math.max(1, ...points.map((point) => point.value));
  const colorClass = tone === "cyan" ? "bg-cyan-400" : tone === "blue" ? "bg-blue-500" : "bg-emerald-400";

  return (
    <article className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-5">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <h3 className="min-w-0 break-words font-black text-dtsc-ink">{title}</h3>
        <Gauge className="h-4 w-4 text-cyan-500" />
      </div>
      <div className="mt-4 h-48 overflow-x-auto rounded-2xl border border-dtsc-border bg-dtsc-page p-3">
        <div className="flex h-full min-w-max items-end gap-2">
          {points.map((point) => (
            <div key={`${title}-${point.label}`} className="flex h-full w-10 shrink-0 flex-col items-center justify-end gap-2">
              <span className="text-xs font-black text-dtsc-ink">{point.value}</span>
              <div className="flex h-28 w-7 items-end rounded-full bg-dtsc-surface">
                <div className={`w-full rounded-full ${colorClass}`} style={{ height: `${Math.max(6, (point.value / max) * 100)}%` }} />
              </div>
              <span className="text-[10px] font-bold text-dtsc-muted">{point.label}</span>
            </div>
          ))}
        </div>
      </div>
    </article>
  );
}

function KpiPanel({
  icon: Icon,
  title,
  lines,
  items,
}: {
  icon: LucideIcon;
  title: string;
  lines: string[];
  items: BreakdownItem[];
}) {
  const max = Math.max(1, ...items.map((item) => item.value));

  return (
    <article className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-dtsc-soft text-dtsc-blue">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="min-w-0 break-words font-black text-dtsc-ink">{title}</h3>
      </div>
      <div className="mt-4 space-y-2 text-sm leading-6 text-dtsc-muted">
        {lines.map((line) => <p key={line} className="break-words">{line}</p>)}
      </div>
      {items.length > 0 && (
        <div className="mt-4 min-w-0 space-y-3">
          {items.map((item) => (
            <div key={`${title}-${item.label}`} className="min-w-0">
              <div className="mb-1 flex min-w-0 items-start justify-between gap-3 text-xs font-black uppercase tracking-[0.1em] text-dtsc-muted">
                <span className="min-w-0 break-words [overflow-wrap:anywhere]">{item.label}</span>
                <span>{item.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-dtsc-page">
                <div className="h-full rounded-full bg-cyan-400" style={{ width: `${Math.max(4, (item.value / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function Signal({ label, value, helper }: { label: string; value: number; helper: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-white/10 bg-white/5 p-4">
      <p className="break-words text-xs font-black uppercase tracking-[0.16em] text-cyan-200">{label}</p>
      <p className="mt-2 break-words text-2xl font-black">{value}</p>
      <p className="mt-1 break-words text-xs text-slate-300">{helper}</p>
    </div>
  );
}

function formatCompactDate(date: string, locale: string) {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(userLocale({ locale }), { day: "2-digit", month: "2-digit", year: "numeric" });
}
