import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { createFundingOperation } from "@/lib/enterprise/accounting/funding-service";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { fundingOperationCreateSchema } from "@/lib/enterprise/accounting/treasury-schemas";
import { assertFinancialAccounts, visibleFinancialAccountIds, visibleFundingOperations } from "@/lib/enterprise/accounting/treasury-access";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "view");
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const { page, pageSize, search, status } = financeListParams(req);
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const fundingType = url.searchParams.get("fundingType")?.trim() || undefined;
  const scope = url.searchParams.get("scope")?.trim() || "";
  const toDecide = auth.access.capabilities.canApprove ? await financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseFundingOperation") : [];
  const [visible, ownAccounts] = await Promise.all([visibleFundingOperations(organizationId, auth.session.userId), visibleFinancialAccountIds(organizationId, auth.session.userId)]);
  const mine = (accountId: string) => ownAccounts === null || ownAccounts.includes(accountId);
  const views: Record<string, Prisma.EnterpriseFundingOperationWhereInput> = { TO_DECIDE: { status: "DRAFT", id: { in: toDecide } } };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseFundingOperationWhereInput = {
    organizationId,
    ...(dates.from || dates.to ? { operationDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(fundingType ? { fundingType } : {}),
    ...(search ? {
      OR: [
        { number: { contains: search, mode: "insensitive" } },
        { reference: { contains: search, mode: "insensitive" } },
        { description: { contains: search, mode: "insensitive" } },
        { financialAccount: { code: { contains: search, mode: "insensitive" } } },
        { financialAccount: { name: { contains: search, mode: "insensitive" } } },
      ],
    } : {}),
  };
  const where: Prisma.EnterpriseFundingOperationWhereInput = { AND: [visible, searched, scope ? views[scope] : status ? { status } : {}] };

  const [rawItems, total, statuses, toDecideCount] = await Promise.all([
    prisma.enterpriseFundingOperation.findMany({
      where,
      orderBy: [{ operationDate: "desc" }, { createdAt: "desc" }],
      skip: recordId ? 0 : (page - 1) * pageSize,
      take: recordId ? 1 : pageSize,
      include: {
        financialAccount: { select: { id: true, code: true, name: true, accountType: true, currencyCode: true } },
        cashSession: { select: { id: true, number: true, status: true, cashierUserId: true } },
        counterpartyLedgerAccount: { select: { id: true, code: true, nameFr: true, nameEn: true, accountType: true } },
      },
    }),
    prisma.enterpriseFundingOperation.count({ where }),
    prisma.enterpriseFundingOperation.groupBy({ by: ["status"], where: { AND: [visible, searched] }, _count: { _all: true } }),
    prisma.enterpriseFundingOperation.count({ where: { AND: [visible, searched, views.TO_DECIDE] } }),
  ]);
  const facts = await financeDecisionFacts(organizationId, ["EnterpriseFundingOperation"], rawItems);

  const ids = rawItems.map((item) => item.id);
  const approvals = ids.length
    ? await prisma.enterpriseApproval.findMany({
        where: {
          organizationId,
          targetEntityType: "EnterpriseFundingOperation",
          targetEntityId: { in: ids },
          archivedAt: null,
        },
        orderBy: [{ requestedAt: "desc" }, { createdAt: "desc" }],
        select: { id: true, targetEntityId: true, requestedByUserId: true, approverUserId: true, status: true },
      })
    : [];
  const approvalById = new Map<string, (typeof approvals)[number]>();
  for (const approval of approvals) if (!approvalById.has(approval.targetEntityId)) approvalById.set(approval.targetEntityId, approval);
  const approverIds = [...new Set(approvals.map((approval) => approval.approverUserId))];
  const users = approverIds.length
    ? await prisma.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, name: true } })
    : [];
  const names = new Map(users.map((user) => [user.id, user.name]));
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => {
    const approval = approvalById.get(item.id);
    const assigned = approval?.status === "PENDING" && approval.approverUserId === auth.session.userId;
    return {
      ...item,
      pendingApproverName: approval?.status === "PENDING" ? names.get(approval.approverUserId) || null : null,
      refusal: facts.refusal(item.id),
      approval: approval ? {
        id: approval.id,
        approverUserId: approval.approverUserId,
        approverName: names.get(approval.approverUserId) || "—",
        requestedByUserId: approval.requestedByUserId,
        status: approval.status,
        canAct: assigned,
      } : null,
      capabilities: {
        canApprove: Boolean(capabilities.canApprove && item.status === "DRAFT" && assigned),
        canReject: Boolean(capabilities.canApprove && item.status === "DRAFT" && assigned),
        canConfirm: Boolean(mine(item.financialAccountId) && capabilities.canWrite && item.status === "APPROVED" && item.initiatedByUserId !== auth.session.userId && item.approvedByUserId !== auth.session.userId),
        canReverse: Boolean(mine(item.financialAccountId) && capabilities.canManage && item.status === "CONFIRMED" && item.initiatedByUserId !== auth.session.userId && item.approvedByUserId !== auth.session.userId && item.confirmedByUserId !== auth.session.userId),
      },
    };
  });

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "funding-operations", recordId: recordId || null } });
  return NextResponse.json({ items, pagination: { page: recordId ? 1 : page, pageSize: recordId ? 1 : pageSize, total, pageCount: recordId ? 1 : Math.max(1, Math.ceil(total / pageSize)) }, statusTotals: financeViewTotals(statuses, { TO_DECIDE: toDecideCount }) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "create", { mutation: true, limit: 60 });
  if (!auth.ok) return auth.response;
  const parsed = fundingOperationCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "FUNDING_OPERATION_INPUT_INVALID");

  try {
    await assertFinancialAccounts(organizationId, auth.session.userId, [parsed.data.financialAccountId]);
    const funding = await createFundingOperation(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId,
      action: "ENTERPRISE_FUNDING_OPERATION_CREATED",
      entity: "EnterpriseFundingOperation",
      entityId: funding.id,
      request: req,
      metadata: {
        organizationId,
        fundingType: funding.fundingType,
        financialAccountId: funding.financialAccountId,
        cashSessionId: funding.cashSessionId,
        currencyCode: funding.currencyCode,
        amount: funding.amount.toFixed(),
      },
    });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "funding-operations" } });
    return NextResponse.json({ ok: true, funding }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "FUNDING_OPERATION_CREATE_FAILED");
  }
}
