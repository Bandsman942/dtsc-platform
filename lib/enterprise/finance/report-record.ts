import type { EnterpriseReport, Prisma } from "@prisma/client";
import { enterpriseBulkJobStatus } from "@/lib/enterprise/bulk-jobs/queue";
import { FINANCE_REPORT_GENERATION_EVENT_TYPE } from "@/lib/enterprise/bulk-jobs/constants";
import { storedDay } from "@/lib/enterprise/business-context";
import { membersWhoCan } from "@/lib/enterprise/core-v2/member-rights";
import { tellWork } from "@/lib/enterprise/core-v2/work-notices";
import { peopleNames } from "@/lib/enterprise/core-v2/work-record";
import { enterpriseReportVisibilityWhere, type ReportLimits } from "@/lib/enterprise/finance/access";
import { reportActions, reportFailure, SHOP_MONEY_REPORTS } from "@/lib/enterprise/finance/report-rules";
import { resolveEnterpriseModuleCapabilities, resolveEnterpriseModuleReadiness } from "@/lib/enterprise/module-access";
import { EnterpriseRetailError } from "@/lib/enterprise/retail/errors";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import { prisma } from "@/lib/prisma";

/** The cost of sales is read by whoever reads the accounts and the stock. */
const ALSO_READS: Record<string, readonly string[]> = { RETAIL_COGS_RECONCILIATION: ["FINANCE_ACCOUNTING", "INVENTORY_LOGISTICS"] };
export async function unreadableReportTypes(organizationId: string, userId: string) {
  const codes = [...new Set(Object.values(ALSO_READS).flat())];
  const readable = new Set((await resolveEnterpriseModuleReadiness({ userId, organizationId, moduleCodes: codes })).filter((entry) => entry.canRead).map((entry) => entry.moduleCode));
  return Object.entries(ALSO_READS).filter(([, needed]) => needed.some((code) => !readable.has(code))).map(([type]) => type);
}

/** The shops whose money this person may read, by the rule of the accounts (#1392). `null`: every shop. */
async function shopsRead(organizationId: string, userId: string) {
  try { return await retailFinanceReadSiteScope(organizationId, userId, "CLOSE_CASH"); }
  catch (error) { if (error instanceof EnterpriseRetailError) return []; throw error; }
}
/** What stays closed to this person even once it is published. Whoever reads every report is not limited by shop. */
export async function reportLimits(organizationId: string, userId: string, canSeeAll: boolean, closed?: readonly string[]): Promise<ReportLimits> {
  const [kinds, shops] = await Promise.all([closed || unreadableReportTypes(organizationId, userId), canSeeAll ? null : shopsRead(organizationId, userId)]);
  return { closed: kinds, shops };
}

type Row = Pick<EnterpriseReport, "id" | "revision" | "title" | "description" | "reference" | "reportType" | "status" | "periodStart" | "periodEnd" | "currency" | "generatedByUserId" | "generatedAt" | "freshnessAt" | "archivedAt">;
export const REPORT_ROW = { id: true, revision: true, title: true, description: true, reference: true, reportType: true, status: true, periodStart: true, periodEnd: true, currency: true, generatedByUserId: true, generatedAt: true, freshnessAt: true, archivedAt: true } as const satisfies Prisma.EnterpriseReportSelect;
/** A report as it is read in a list: its period in days, who prepared it, and what this person may do with it. */
export async function presentReports(rows: Row[], access: { canManage: boolean }) {
  const name = await peopleNames(rows.map((row) => row.generatedByUserId));
  return rows.map(({ periodStart, periodEnd, ...row }) => ({
    ...row, periodFrom: periodStart ? storedDay(periodStart) : null, periodTo: periodEnd ? storedDay(periodEnd) : null, generatedByName: name(row.generatedByUserId), actions: reportActions(row, access.canManage),
  }));
}

type Asked = { actorUserId?: string; input?: Record<string, unknown> };
const asked = (value: Prisma.JsonValue | null): Asked => value && typeof value === "object" && !Array.isArray(value) ? value as Asked : {};
const words = (value: unknown) => typeof value === "string" ? value : "";
/**
 * What this person asked for and is not there yet: a request stays in sight from any device, whether the page was left or not.
 * One that failed stays a day, with its reason and its answers, so that it can be asked again.
 */
export async function reportsInPreparation(organizationId: string, userId: string, now = new Date()) {
  const jobs = await prisma.enterpriseDomainEvent.findMany({
    where: { organizationId, eventType: FINANCE_REPORT_GENERATION_EVENT_TYPE, createdAt: { gte: new Date(now.getTime() - 86_400_000) }, payloadJson: { path: ["actorUserId"], equals: userId } },
    orderBy: { createdAt: "desc" }, take: 60, select: { id: true, processingStatus: true, lastError: true, payloadJson: true, createdAt: true },
  });
  const seen = new Set<string>(), askedSince = new Set<string>();
  return jobs.flatMap((job) => {
    const input = asked(job.payloadJson).input || {};
    // The same question asked several times is one line: the last one.
    const same = JSON.stringify(input);
    if (seen.has(same)) return [];
    seen.add(same);
    const status = enterpriseBulkJobStatus(job.processingStatus), type = words(input.reportType);
    const failed = status === "DEAD";
    // A failure is over once the same kind of report was asked for again.
    const over = status === "COMPLETED" || (failed && askedSince.has(type));
    askedSince.add(type);
    if (over) return [];
    return [{
      id: job.id, failed, failure: failed ? reportFailure(job.lastError) : null, requestedAt: job.createdAt, title: words(input.title), reportType: type,
      periodFrom: words(input.periodStart) || null, periodTo: words(input.periodEnd) || null, currency: words(input.currency) || null, input: failed ? input : null,
    }];
  });
}

/** Whoever can open a report is told that it is published, in their language and with a link to it. Nobody else is. */
export async function tellReportPublished(report: { id: string; organizationId: string; revision: number; reportType: string }, actorUserId: string) {
  const { organizationId, reportType, id } = report;
  const people = await membersWhoCan(organizationId, async (userId) => {
    if (userId === actorUserId) return false;
    const rights = await resolveEnterpriseModuleCapabilities({ userId, organizationId, moduleCode: "REPORTS" });
    if (!rights.canRead) return false;
    const canSeeAll = rights.canApprove || rights.canManage;
    // A kind of report that is closed to nobody and tells no shop's money needs no further question: most of them.
    if (!ALSO_READS[reportType] && !SHOP_MONEY_REPORTS.includes(reportType)) return true;
    const visibility = enterpriseReportVisibilityWhere({ organizationId, userId, canSeeAll, limits: await reportLimits(organizationId, userId, canSeeAll) });
    return Boolean(await prisma.enterpriseReport.findFirst({ where: { AND: [visibility, { id }] }, select: { id: true } }));
  }, { beyondReading: false });
  await tellWork(prisma, { organizationId, actorUserId, notice: "report.published", people, id, revision: report.revision });
}
