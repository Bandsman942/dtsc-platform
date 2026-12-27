import { TicketPriority, TicketStatus } from "@prisma/client";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { TicketBoard } from "@/components/support/ticket-board";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { clientCompanyHref } from "@/lib/console/console-routes";
import { getConsoleSupportDataset } from "@/lib/console/console-support";
import type { ConsoleSectionContext } from "./context";
import { enumValue } from "./section-utils";

export default async function SupportSection({ user, locale, t, params, pageSize, canManage, allowedMap }: ConsoleSectionContext) {
  const filters = {
    page: params.page, pageSize, search: params.search, status: enumValue(TicketStatus, params.status), priority: enumValue(TicketPriority, params.priority),
    open: params.open === "1", organizationId: params.organizationId, assignedToDtscUserId: params.assignedTo, overdueOnly: params.overdue === "true",
    ticketId: params.ticketId || params.focusId, messageId: params.messageId, from: params.from, until: params.until,
    queue: params.queue, category: params.category, eventPage: params.eventPage,
  };
  const [dataset, company] = await Promise.all([
    getConsoleSupportDataset(filters, { visibility: {}, userId: user.id, canManage, staff: true }),
    clientCompanyName(params.organizationId),
  ]);
  const owner = dataset.detail?.organization;
  const companyHref = owner && !owner.deletedAt && allowedMap.get("organizations") ? clientCompanyHref(owner.id) : undefined;
  const { summary } = dataset;
  return (
    <div id="tickets" className="min-w-0 space-y-4">
      <TicketBoard consoleView dataset={dataset} filters={filters} canManage={canManage} currentUserId={user.id} timezone={user.timezone} locale={locale} companyFilter={company} companyHref={companyHref} />
      <ModuleMetrics label={t("console.detailSections.supportIndicators")}>
        <ModuleMetric label={t("console.detailSections.supportOpen")} value={summary.open} />
        <ModuleMetric label={t("console.detailSections.supportUrgent")} value={summary.urgent} />
        <ModuleMetric label={t("console.detailSections.supportOverdue")} value={summary.overdue} />
        <ModuleMetric label={t("console.detailSections.supportResolution")} value={summary.averageResolutionHours === null ? "—" : `${summary.averageResolutionHours} h`} />
      </ModuleMetrics>
    </div>
  );
}
