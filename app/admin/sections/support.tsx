import { TicketPriority, TicketStatus } from "@prisma/client";
import AssistancePage from "@/app/admin/sections/assistance";
import { AssistanceRequest } from "@/components/admin/assistance-request";
import { ConsoleListTools } from "@/components/admin/console-list-tools";
import { categories, label, priorities, statuses } from "@/components/support/support-copy";
import { TicketBoard } from "@/components/support/ticket-board";
import { consoleAssistance } from "@/lib/assistance/lists";
import { clientCompanyName } from "@/lib/console/console-client-record";
import { clientCompanyHref } from "@/lib/console/console-routes";
import { getConsoleSupportDataset } from "@/lib/console/console-support";
import { prisma } from "@/lib/prisma";
import type { ConsoleSectionContext } from "./context";
import { companyFilter, enumValue } from "./section-utils";

export default function SupportSection(context: ConsoleSectionContext) {
  return context.params.assistance ? <AssistancePage {...context} /> : <Tickets {...context} />;
}

async function Tickets({ user, locale, t, params, pageSize, canManage, allowedMap }: ConsoleSectionContext) {
  const filters = {
    page: params.page, pageSize, search: params.search, status: enumValue(TicketStatus, params.status), priority: enumValue(TicketPriority, params.priority),
    open: params.open === "1", organizationId: params.organizationId, assignedToDtscUserId: params.assignedTo, overdueOnly: params.overdue === "true",
    ticketId: params.ticketId || params.focusId, messageId: params.messageId, from: params.from, until: params.until,
    queue: params.queue, category: params.category, eventPage: params.eventPage,
  };
  const [dataset, company, colleague] = await Promise.all([
    getConsoleSupportDataset(filters, { visibility: {}, userId: user.id, canManage, staff: true }),
    clientCompanyName(params.organizationId),
    params.assignedTo ? prisma.user.findUnique({ where: { id: params.assignedTo }, select: { name: true } }) : null,
  ]);
  const owner = dataset.detail?.organization;
  const assistance = canManage && owner && !owner.deletedAt ? await consoleAssistance({ organizationId: owner.id, ticketId: dataset.detail!.id, userId: user.id }) : null;
  const companyHref = owner && !owner.deletedAt && allowedMap.get("organizations") ? clientCompanyHref(owner.id) : undefined;
  const options = (codes: string[]) => codes.map((value) => ({ value, label: label(value, locale) }));
  return (
    <div id="tickets" className="min-w-0">
      <TicketBoard
        consoleView dataset={dataset} filters={filters} canManage={canManage} currentUserId={user.id} timezone={user.timezone} locale={locale} companyHref={companyHref}
        assistance={assistance ? <AssistanceRequest assistance={assistance} timezone={user.timezone} /> : undefined}
        tools={(
          <ConsoleListTools
            search={params.search} searchLabel={t("console.filters.searchTickets")} total={dataset.pagination.total} pageSize={pageSize} userId={user.id}
            filters={[
              { name: "priority", label: t("console.filters.priority"), value: filters.priority, options: options(priorities) },
              { name: "category", label: t("console.filters.topic"), value: params.category, options: options(categories) },
              { name: "status", label: t("console.filters.status"), value: filters.status, options: options(statuses) },
              { name: "from", label: t("console.filters.createdSince"), value: params.from, options: sinceOptions(t, locale, params.from) },
              ...(params.until ? [{ name: "until", label: t("console.filters.createdUntil"), value: params.until, options: [{ value: params.until, label: dayLabel(params.until, locale) }] }] : []),
              ...(filters.open ? [{ name: "open", label: t("console.filters.status"), value: "1", options: [{ value: "1", label: t("console.filters.notFinished") }] }] : []),
              ...(colleague ? [{ name: "assignedTo", label: t("console.filters.inCharge"), value: params.assignedTo, options: [{ value: params.assignedTo!, label: colleague.name }] }] : []),
              ...companyFilter(t, params.organizationId, company),
            ]}
          />
        )}
      />
    </div>
  );
}

const dayLabel = (day: string, locale: "fr" | "en") => Number.isFinite(Date.parse(day)) ? new Date(day).toLocaleDateString(locale === "en" ? "en-US" : "fr-FR", { timeZone: "UTC", dateStyle: "medium" }) : day;

/** Three usual periods, and the date of the address when a saved link holds another one. */
function sinceOptions(t: (key: string) => string, locale: "fr" | "en", current?: string) {
  const usual = [7, 30, 90].map((days) => ({ value: new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10), label: t("console.filters.lastDays").replace("{0}", String(days)) }));
  return current && !usual.some(({ value }) => value === current) ? [...usual, { value: current, label: dayLabel(current, locale) }] : usual;
}
