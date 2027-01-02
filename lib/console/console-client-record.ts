import { getPublishedBillingCatalog } from "@/lib/billing/commercial-catalog";
import { offerText } from "@/lib/billing/offer-text";
import { getSaasPlanLabel, resolveSaasPlanCode } from "@/lib/billing/plans";
import { CLIENT_ACTIVITY, type ClientActivityAction } from "@/lib/console/client-activity";
import { contractEnd } from "@/lib/console/client-roles";
import { organizationBillingInclude, organizationBillingItem } from "@/lib/console/console-billing";
import { companyPayments } from "@/lib/console/console-filters";
import { clientOrganizationSelect } from "@/lib/console/console-organizations";
import { consolePaymentItem, paymentInclude, paymentTotals } from "@/lib/console/console-payments";
import { supportWhere } from "@/lib/console/console-support";
import { dtscAccount } from "@/lib/dtsc-accounts";
import { prisma } from "@/lib/prisma";

const ROWS = 5;
/** Written this way before #1438; the lines already in the log keep it. */
const MISSPELT_REJECTION = "MANUAL_SUBSCRIPTION_PAYMENT_REJECTD";

async function billing(organizationId: string, locale: "fr" | "en") {
  const [catalog, organization, payments, totals, awaitingValidation, plans, terms] = await Promise.all([
    getPublishedBillingCatalog({ includeInactive: true }),
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, include: organizationBillingInclude }),
    prisma.payment.findMany({ where: companyPayments(organizationId), orderBy: [{ createdAt: "desc" }, { id: "desc" }], include: paymentInclude, take: ROWS }),
    paymentTotals(companyPayments(organizationId)),
    prisma.manualSubscriptionPayment.count({ where: { organizationId, status: "PENDING_VALIDATION" } }),
    prisma.billingPlan.findMany({
      where: { isActive: true, audience: { in: ["ORGANIZATION", "BOTH"] } },
      orderBy: [{ sortOrder: "asc" }, { priceUsd: "asc" }],
      select: { id: true, name: true, nameEn: true, slug: true, priceUsd: true },
    }),
    prisma.organizationSubscription.count({ where: { organizationId } }),
  ]);
  const contract = organizationBillingItem(organization, catalog, locale);
  const end = contractEnd(contract);
  return {
    contract,
    ended: Boolean(end && new Date(end) <= new Date()),
    terms,
    payments: payments.map((payment) => consolePaymentItem(payment, locale)),
    totals,
    awaitingValidation,
    plans: plans.map((plan) => {
      const offer = catalog.offers.find((item) => item.id === plan.id);
      const planCode = offer?.capabilityCode || resolveSaasPlanCode(plan);
      return { id: plan.id, name: offerText(plan, locale).name, priceUsd: offer?.priceUsd ?? Number(plan.priceUsd), planCode, capabilityLabel: getSaasPlanLabel(planCode, locale) };
    }),
  };
}

async function support(organizationId: string) {
  const { where, active, overdue } = supportWhere({ organizationId }, { userId: "", canManage: false, visibility: {}, staff: true }, new Date());
  const [total, open, late, tickets] = await Promise.all([
    prisma.supportTicket.count({ where }),
    prisma.supportTicket.count({ where: { AND: [where, active] } }),
    prisma.supportTicket.count({ where: { AND: [where, overdue] } }),
    prisma.supportTicket.findMany({
      // The tickets in progress come first.
      where, orderBy: [{ status: "asc" }, { updatedAt: "desc" }, { id: "desc" }], take: ROWS,
      select: { id: true, subject: true, status: true, priority: true, updatedAt: true, user: { select: { name: true } } },
    }),
  ]);
  return { total, open, late, tickets: tickets.map((ticket) => ({ id: ticket.id, subject: ticket.subject, status: ticket.status as string, priority: ticket.priority as string, author: ticket.user.name, updatedAt: ticket.updatedAt.toISOString() })) };
}

const text = (value: unknown, key: string) => {
  const found = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>)[key] : null;
  return typeof found === "string" && found.trim() ? found : null;
};

async function activity(organizationId: string) {
  // A manual payment was logged without its company before #1438: it is found by its own number.
  const manual = await prisma.manualSubscriptionPayment.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" }, take: 50, select: { id: true } });
  const rows = await prisma.auditLog.findMany({
    where: {
      action: { in: [...CLIENT_ACTIVITY, MISSPELT_REJECTION] }, result: "SUCCESS",
      OR: [{ organizationId }, { entity: "Organization", entityId: organizationId }, { entity: "ManualSubscriptionPayment", entityId: { in: manual.map((payment) => payment.id) } }],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 10,
    select: { id: true, action: true, createdAt: true, beforeJson: true, afterJson: true, metadata: true, user: { select: { name: true } } },
  });
  return rows.map((row) => ({
    id: row.id, action: (row.action === MISSPELT_REJECTION ? "MANUAL_SUBSCRIPTION_PAYMENT_REJECTED" : row.action) as ClientActivityAction, createdAt: row.createdAt.toISOString(), author: row.user?.name || null,
    before: text(row.beforeJson, "status") || text(row.metadata, "previousStatus"), after: text(row.afterJson, "status") || text(row.metadata, "status"),
    reason: text(row.metadata, "reason") || text(row.metadata, "validationComment"),
  }));
}

/**
 * Everything DTSC needs to answer one client. A block the person has no right to is not read at all.
 * The records a company keeps in its own space are never read here.
 */
export async function getConsoleClientRecord(id: string, { locale, sees }: { locale: "fr" | "en"; sees: { billing: boolean; support: boolean; activity: boolean } }) {
  const organization = await prisma.organization.findFirst({ where: { id, organizationType: "CLIENT", deletedAt: null }, select: clientOrganizationSelect });
  if (!organization) return null;
  const [members, dtscMembers, awaitingDecision, ...blocks] = await Promise.all([
    prisma.organizationMember.groupBy({ by: ["status"], where: { organizationId: id, status: { in: ["ACTIVE", "INVITED"] }, removedAt: null }, _count: { _all: true } }),
    // The company sees them too, in its own list.
    prisma.organizationMember.findMany({ where: { organizationId: id, status: { in: ["ACTIVE", "INVITED"] }, removedAt: null, user: dtscAccount }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 50, select: { id: true, role: true, status: true, user: { select: { id: true, name: true, email: true } } } }),
    prisma.consoleApprovalRequest.count({
      where: { status: "PENDING", expiresAt: { gt: new Date() }, targetId: { in: [id, ...organization.subscriptions.map((subscription) => subscription.id)] } },
    }),
    sees.billing ? billing(id, locale) : null,
    sees.support ? support(id) : null,
    sees.activity ? activity(id) : null,
  ]);
  const count = (status: string) => members.find((row) => row.status === status)?._count._all ?? 0;
  return { organization, members: { active: count("ACTIVE"), invited: count("INVITED"), dtsc: dtscMembers }, awaitingDecision, billing: blocks[0], support: blocks[1], activity: blocks[2] };
}

export type ConsoleClientRecord = NonNullable<Awaited<ReturnType<typeof getConsoleClientRecord>>>;

/** The name behind a list filtered on one company. */
export async function clientCompanyName(organizationId?: string) {
  if (!organizationId) return null;
  return (await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } }))?.name || organizationId;
}
