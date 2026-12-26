import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { prepareFinancialClose } from "@/lib/enterprise/accounting/close-service";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { closePrepareSchema } from "@/lib/enterprise/accounting/treasury-schemas";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_CLOSE", "view");
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const { page, pageSize, status, search } = financeListParams(req);
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const scope = url.searchParams.get("scope")?.trim() || "";
  const toDecide = auth.access.capabilities.canApprove ? await financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseFinancialClose") : [];
  const views: Record<string, Prisma.EnterpriseFinancialCloseWhereInput> = { TO_DECIDE: { status: "PENDING_APPROVAL", id: { in: toDecide } } };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseFinancialCloseWhereInput = {
    organizationId,
    ...(dates.from || dates.to ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? {
      fiscalPeriod: {
        OR: [
          { code: { contains: search, mode: "insensitive" } },
          { fiscalYear: { code: { contains: search, mode: "insensitive" } } },
        ],
      },
    } : {}),
  };
  const where: Prisma.EnterpriseFinancialCloseWhereInput = { AND: [searched, scope ? views[scope] : status ? { status } : {}] };
  const [rawItems, total, statuses, toDecideCount] = await Promise.all([
    prisma.enterpriseFinancialClose.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: recordId ? 0 : (page - 1) * pageSize,
      take: recordId ? 1 : pageSize,
      include: { fiscalPeriod: { include: { fiscalYear: true } } },
    }),
    prisma.enterpriseFinancialClose.count({ where }),
    prisma.enterpriseFinancialClose.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    prisma.enterpriseFinancialClose.count({ where: { AND: [searched, views.TO_DECIDE] } }),
  ]);
  const assignedIds = new Set(toDecide);
  const userId = auth.session.userId;
  const [facts, members] = await Promise.all([
    financeDecisionFacts(organizationId, ["EnterpriseFinancialClose"], rawItems),
    prisma.organizationMember.findMany({ where: { organizationId, userId: { in: [...new Set(rawItems.map((item) => item.requestedByUserId))] } }, select: { userId: true, user: { select: { name: true, email: true } } } }),
  ]);
  const names = new Map(members.map((member) => [member.userId, member.user.name || member.user.email]));
  /** A period that already has a close under way is not prepared a second time. */
  const live = new Set((await prisma.enterpriseFinancialClose.findMany({ where: { organizationId, fiscalPeriodId: { in: [...new Set(rawItems.map((item) => item.fiscalPeriodId))] }, status: { notIn: ["REJECTED", "REOPENED"] } }, select: { fiscalPeriodId: true } })).map((item) => item.fiscalPeriodId));
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => ({
    ...item,
    requestedByName: names.get(item.requestedByUserId) || null,
    pendingApproverName: facts.approverName(item.id),
    refusal: facts.refusal(item.id),
    capabilities: {
      canSubmit: Boolean(capabilities.canSubmit && ["DRAFT", "BLOCKED"].includes(item.status) && item.requestedByUserId === userId),
      canApprove: Boolean(capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id)),
      canReject: Boolean(capabilities.canApprove && item.status === "PENDING_APPROVAL" && assignedIds.has(item.id)),
      // The person who prepared a close neither closes nor reopens its period: the button is only shown to someone who can.
      canClose: Boolean(capabilities.canManage && item.status === "APPROVED" && item.requestedByUserId !== userId),
      canReopen: Boolean(capabilities.canManage && item.status === "CLOSED" && item.fiscalPeriod.status !== "LOCKED" && ![item.requestedByUserId, item.closedByUserId].includes(userId)),
      canPrepare: Boolean(capabilities.canCreate && ["REJECTED", "REOPENED"].includes(item.status) && !live.has(item.fiscalPeriodId)),
    },
  }));

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "financial-close", recordId: recordId || null, hasSearch: Boolean(search) } });
  return NextResponse.json({ items, pagination: { page: recordId ? 1 : page, pageSize: recordId ? 1 : pageSize, total, pageCount: recordId ? 1 : Math.max(1, Math.ceil(total / pageSize)) }, statusTotals: financeViewTotals(statuses, { TO_DECIDE: toDecideCount }) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_CLOSE", "create", { mutation: true, limit: 20 });
  if (!auth.ok) return auth.response;
  const parsed = closePrepareSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "FINANCIAL_CLOSE_INPUT_INVALID");
  try {
    const close = await prepareFinancialClose(organizationId, parsed.data.fiscalPeriodId, auth.session.userId);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_FINANCIAL_CLOSE_PREPARED", entity: "EnterpriseFinancialClose", entityId: close.id, request: req, metadata: { organizationId, fiscalPeriodId: close.fiscalPeriodId } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "financial-close" } });
    return NextResponse.json({ ok: true, close }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "FINANCIAL_CLOSE_PREPARE_FAILED");
  }
}
