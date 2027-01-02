import { DepartmentFigures, DepartmentPeriod } from "@/components/admin/department-summary";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { ConsoleServerPagination } from "@/components/admin/console-server-pagination";
import { ConsoleSubsection, ConsoleViews } from "@/components/admin/console-subsection";
import { HrcfoInvoiceList } from "@/components/admin/hrcfo-invoice-list";
import { InternalTreasury } from "@/components/admin/internal-treasury";
import { OperationalSlaPanel } from "@/components/admin/operational-sla-panel";
import { PayrollApprovalPanel } from "@/components/admin/payroll-approval-panel";
import { PayrollWorkflowPanel } from "@/components/admin/payroll-workflow-panel";
import { RegisterBoard } from "@/components/admin/registers/register-board";
import { WorkSubmissionReviewPanel } from "@/components/admin/work-submission-review-panel";
import { activityScope } from "@/lib/activities-context";
import { visibleActivity } from "@/lib/activities-reader";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { getRegisterDataset } from "@/lib/console/console-department";
import { getDepartmentSummary } from "@/lib/console/console-department-summary";
import { DEPARTMENT_VIEWS, type DepartmentView } from "@/lib/console/registers/catalog";
import { getOperationalActor, resolveOperationalObjectAccess, type OperationalObjectType } from "@/lib/operational-access";
import { canManageOperationalSla } from "@/lib/operational-sla";
import { getEmployeePositionCode, getPayrollActor } from "@/lib/payroll-workflow";
import type { ConsoleSectionContext } from "./context";
import { validDate } from "./section-utils";

type DepartmentId = keyof typeof DEPARTMENT_VIEWS;
type DepartmentContext = ConsoleSectionContext & { section: DepartmentId };

const POST_VIEWS = ["payroll", "payroll-approvals", "work-approvals"];

/** The seven lines of work of the DTSC team: one view at a time, and a record beside its list. */
export default async function DepartmentSection(props: ConsoleSectionContext) {
  const context = props as DepartmentContext;
  const { section, view: asked, locale, t, canManage, can } = context;
  const readsInvoices = section === "hr-cfo" && await can(CONSOLE_CAPABILITIES.HR_CFO_INVOICES_READ);
  // Payroll and its approvals belong to the holder of the post, whatever the role: nobody else is led to a refusal.
  const employee = DEPARTMENT_VIEWS[section].some(({ panel }) => panel && POST_VIEWS.includes(panel)) ? await getPayrollActor(context.user.id) : null;
  const holdsPost = Boolean(employee) && getEmployeePositionCode(employee!) === (section === "hr-cfo" ? "HR_CFO" : section.toUpperCase());
  const managesSla = section === "coo" && await canManageOperationalSla(context.user);
  const views = DEPARTMENT_VIEWS[section].filter(({ panel }) => panel === "invoices" ? readsInvoices : panel === "payroll" ? holdsPost : panel === "payroll-approvals" || panel === "work-approvals" ? canManage && holdsPost : panel === "sla" ? managesSla : true);
  const view = views.find(({ id }) => id === asked) ?? views[0];
  const word = (item: DepartmentView) => item.label[locale === "en" ? 1 : 0];
  return (
    <div data-console-department={section} className="min-w-0 space-y-4">
      <ConsoleViews section={section} active={view.id} label={t("console.detailSections.jumpNav")} items={views.map((item) => ({ id: item.id, label: word(item) }))} />
      <ConsoleSubsection key={view.id} id={`department-${view.id}`} quiet title={word(view)}>
        {view.panel ? <Panel {...context} view={view.id} panel={view.panel} readsInvoices={readsInvoices} /> : <Register {...context} view={view.id} label={word(view)} />}
      </ConsoleSubsection>
    </div>
  );
}

async function Panel({ section, panel, params, user, locale, t, canManage, readsInvoices, allowedMap }: DepartmentContext & { panel: NonNullable<DepartmentView["panel"]>; readsInvoices: boolean }) {
  const role = section === "ceo" ? "CEO" : "COO";
  if (panel === "payroll") return <PayrollWorkflowPanel locale={user.locale} canManage={canManage} embedded />;
  if (panel === "invoices") return <HrcfoInvoiceList canRead={readsInvoices} />;
  if (panel === "treasury") return <InternalTreasury locale={locale} />;
  if (panel === "sla") return <OperationalSlaPanel />;
  if (panel === "payroll-approvals") return <PayrollApprovalPanel approverRole={role} locale={user.locale} embedded />;
  if (panel === "work-approvals") return <WorkSubmissionReviewPanel reviewerRole={role} locale={user.locale} embedded />;
  if (section === "legal") {
    const summary = await getDepartmentSummary("legal");
    return <DepartmentFigures locale={locale} groups={[{ metrics: summary.legalMetrics }]} charts={summary.legalCharts} />;
  }
  const from = validDate(params.ceoStart) ? params.ceoStart : undefined;
  const until = validDate(params.ceoEnd) ? params.ceoEnd : undefined;
  const summary = await getDepartmentSummary("ceo", from ? new Date(`${from}T00:00:00+01:00`) : undefined, until ? new Date(`${until}T23:59:59.999+01:00`) : undefined);
  return (
    <DepartmentFigures locale={locale} groups={summary.ceoExecutiveGroups.map((group) => ({ ...group, metrics: group.metrics.map(({ link, ...metric }) => ({ ...metric, ...(link && !from && !until && allowedMap.get(link.section) ? { link } : {}) })) }))}>
      <DepartmentPeriod t={t} from={from} until={until} />
    </DepartmentFigures>
  );
}

async function Register({ section, view, label, params, user, locale, t, canManage, allowedMap, pathname, pageSize }: DepartmentContext & { view: string; label: string }) {
  const away = params.shown === "away";
  const late = params.shown === "late";
  const from = validDate(params.from) ? params.from : undefined;
  const until = validDate(params.until) ? params.until : undefined;
  const status = params.status && /^[A-Z][A-Z0-9_]{0,63}$/.test(params.status) ? params.status : undefined;
  const dataset = await getRegisterDataset({
    section, viewId: view, locale, canOpen: (id) => allowedMap.get(id) === true, linkedLabel: t("console.team.linked"),
    page: Math.max(1, Math.trunc(Number(params.page)) || 1), pageSize: Number(pageSize) || 25,
    search: params.search?.trim().slice(0, 120) || undefined, status, from, to: until, scope: away ? "away" : "current", late, open: params.open,
  });
  const { checklist } = dataset.register;
  if (checklist && dataset.detail && !await readsChecklist(user, checklist, dataset.detail.id)) dataset.register.checklist = null;
  const kept: Record<string, string | undefined> = { search: params.search, status, shown: away || late ? params.shown : undefined, from, until };
  const list = new URLSearchParams(Object.entries({ focus: view, ...kept, page: params.page, pageSize: params.pageSize }).filter((entry): entry is [string, string] => Boolean(entry[1])));
  const money = section === "hr-cfo" && view === "transactions";
  const person = section === "hr-cfo" && view === "employees";
  const shown = [
    ...(dataset.register.hasDue ? [{ value: "late", label: t("console.team.late") }] : []),
    { value: "away", label: t(money ? "console.team.canceled" : person ? "console.team.left" : "console.team.archived") },
  ];
  return (
    <RegisterBoard
      dataset={dataset} canEdit={canManage} timezone={user.timezone} backHref={`${pathname}?${list}`} filtered={Object.values(kept).some(Boolean)}
      tools={(
        <ConsoleListTools
          key={view} search={params.search} searchLabel={t("console.team.search").replace("{0}", label.toLowerCase())} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
          filters={[
            { name: "shown", label: t("console.team.shown"), value: away || late ? params.shown : undefined, options: shown, quick: shown.map(({ value }) => value) },
            { name: "status", label: t("console.filters.status"), value: status, options: dataset.statuses.filter(({ value, count }) => count > 0 || value === status).map(({ value, label: name, count }) => ({ value, label: `${name} (${count})` })) },
            { name: "from", label: t("console.team.since"), value: from, options: sinceOptions(t, locale, from) },
            ...(until ? [{ name: "until", label: t("console.team.until"), value: until, options: [{ value: until, label: dayLabel(until, locale) }] }] : []),
          ]}
        />
      )}
      pagination={<ConsoleServerPagination locale={locale} focus={view} pagination={dataset.pagination} pathname={pathname} searchParams={kept} />}
    />
  );
}

/** The steps of a record follow the rule of the activities: the people involved, the post and the direction. */
async function readsChecklist(user: ConsoleSectionContext["user"], objectType: OperationalObjectType, objectId: string) {
  const scope = await activityScope(user);
  if (!scope || !await visibleActivity(scope, objectType, objectId)) return false;
  return (await resolveOperationalObjectAccess({ actor: await getOperationalActor(user), objectType, objectId })).allowed;
}

const dayLabel = (day: string, locale: "fr" | "en") => new Date(day).toLocaleDateString(locale === "en" ? "en-US" : "fr-FR", { timeZone: "UTC", dateStyle: "medium" });

/** Three usual periods, and the date of the address when a saved link holds another one. */
function sinceOptions(t: (key: string) => string, locale: "fr" | "en", current?: string) {
  const usual = [7, 30, 90].map((days) => ({ value: new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10), label: t("console.filters.lastDays").replace("{0}", String(days)) }));
  return current && !usual.some(({ value }) => value === current) ? [...usual, { value: current, label: dayLabel(current, locale) }] : usual;
}
