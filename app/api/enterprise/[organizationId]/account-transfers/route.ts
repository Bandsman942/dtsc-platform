import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { createTreasuryTransfer } from "@/lib/enterprise/accounting/treasury-transfer-service";
import { accountTransferSchema } from "@/lib/enterprise/accounting/treasury-schemas";
import { assertFinancialAccounts, visibleFinancialAccountIds, visibleTransfers } from "@/lib/enterprise/accounting/treasury-access";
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
  const scope = url.searchParams.get("scope")?.trim() || "";
  const [visible, ownAccounts, toDecide, accountsNamed] = await Promise.all([
    visibleTransfers(organizationId, auth.session.userId),
    visibleFinancialAccountIds(organizationId, auth.session.userId),
    auth.access.capabilities.canApprove ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseAccountTransfer") : [],
    search ? prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, OR: [{ code: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] }, take: 200, select: { id: true } }) : [],
  ]);
  const named = accountsNamed.map((account) => account.id);
  const views: Record<string, Prisma.EnterpriseAccountTransferWhereInput> = { TO_DECIDE: { status: "DRAFT", id: { in: toDecide } } };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseAccountTransferWhereInput = {
    organizationId,
    ...(dates.from || dates.to ? { transferDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { sourceFinancialAccountId: { in: named } }, { targetFinancialAccountId: { in: named } }] } : {}),
  };
  const where: Prisma.EnterpriseAccountTransferWhereInput = { AND: [visible, searched, scope ? views[scope] : status ? { status } : {}] };
  const [rawItems, total, statuses, toDecideCount] = await Promise.all([
    prisma.enterpriseAccountTransfer.findMany({
      where,
      orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }],
      skip: recordId ? 0 : (page - 1) * pageSize,
      take: recordId ? 1 : pageSize,
    }),
    prisma.enterpriseAccountTransfer.count({ where }),
    prisma.enterpriseAccountTransfer.groupBy({ by: ["status"], where: { AND: [visible, searched] }, _count: { _all: true } }),
    prisma.enterpriseAccountTransfer.count({ where: { AND: [visible, searched, views.TO_DECIDE] } }),
  ]);
  const facts = await financeDecisionFacts(organizationId, ["EnterpriseAccountTransfer"], rawItems);
  const accountIds = [...new Set(rawItems.flatMap((item) => [item.sourceFinancialAccountId, item.targetFinancialAccountId]))];
  const transferIds = rawItems.map((item) => item.id);
  const [accounts, approvals] = await Promise.all([
    prisma.enterpriseFinancialAccount.findMany({
      where: { organizationId, id: { in: accountIds } },
      select: { id: true, code: true, name: true, accountType: true, currencyCode: true },
    }),
    transferIds.length
      ? prisma.enterpriseApproval.findMany({
          where: { organizationId, targetEntityType: "EnterpriseAccountTransfer", targetEntityId: { in: transferIds }, archivedAt: null },
          orderBy: [{ requestedAt: "desc" }, { createdAt: "desc" }],
          select: { id: true, targetEntityId: true, requestedByUserId: true, approverUserId: true, status: true },
        })
      : Promise.resolve([]),
  ]);
  const approvalByTransferId = new Map<string, (typeof approvals)[number]>();
  for (const approval of approvals) if (!approvalByTransferId.has(approval.targetEntityId)) approvalByTransferId.set(approval.targetEntityId, approval);
  const approverUserIds = [...new Set(approvals.map((approval) => approval.approverUserId))];
  const approvers = approverUserIds.length ? await prisma.user.findMany({ where: { id: { in: approverUserIds } }, select: { id: true, name: true } }) : [];
  const approverNameById = new Map(approvers.map((user) => [user.id, user.name]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => {
    const approval = approvalByTransferId.get(item.id);
    const assigned = approval?.status === "PENDING" && approval.approverUserId === auth.session.userId;
    return {
      ...item,
      sourceFinancialAccount: accountById.get(item.sourceFinancialAccountId) || null,
      targetFinancialAccount: accountById.get(item.targetFinancialAccountId) || null,
      pendingApproverName: approval?.status === "PENDING" ? approverNameById.get(approval.approverUserId) || null : null,
      refusal: facts.refusal(item.id),
      approval: approval ? {
        id: approval.id,
        approverUserId: approval.approverUserId,
        approverName: approverNameById.get(approval.approverUserId) || "—",
        requestedByUserId: approval.requestedByUserId,
        status: approval.status,
        canAct: assigned,
      } : null,
      capabilities: {
        canApprove: Boolean(capabilities.canApprove && item.status === "DRAFT" && assigned),
        canReject: Boolean(capabilities.canApprove && item.status === "DRAFT" && assigned),
        // Confirming moves the money of both accounts: the person must hold both.
        canConfirm: Boolean(capabilities.canWrite && item.status === "APPROVED" && (ownAccounts === null || [item.sourceFinancialAccountId, item.targetFinancialAccountId].every((id) => ownAccounts.includes(id)))),
      },
    };
  });

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "account-transfers", recordId: recordId || null } });
  return NextResponse.json({ items, pagination: { page: recordId ? 1 : page, pageSize: recordId ? 1 : pageSize, total, pageCount: recordId ? 1 : Math.max(1, Math.ceil(total / pageSize)) }, statusTotals: financeViewTotals(statuses, { TO_DECIDE: toDecideCount }) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_TREASURY", "create", { mutation: true, limit: 60 });
  if (!auth.ok) return auth.response;
  const parsed = accountTransferSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "ACCOUNT_TRANSFER_INPUT_INVALID");

  try {
    await assertFinancialAccounts(organizationId, auth.session.userId, [parsed.data.sourceFinancialAccountId, parsed.data.targetFinancialAccountId]);
    const transfer = await createTreasuryTransfer(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId,
      action: "ENTERPRISE_ACCOUNT_TRANSFER_CREATED",
      entity: "EnterpriseAccountTransfer",
      entityId: transfer.id,
      request: req,
      metadata: {
        organizationId,
        sourceFinancialAccountId: transfer.sourceFinancialAccountId,
        targetFinancialAccountId: transfer.targetFinancialAccountId,
        sourceAmount: transfer.sourceAmount.toFixed(),
        targetAmount: transfer.targetAmount.toFixed(),
        sourceCurrency: transfer.sourceCurrencyCode,
        targetCurrency: transfer.targetCurrencyCode,
        exchangeRate: transfer.exchangeRate?.toFixed() || "1",
        approverUserId: parsed.data.approverUserId,
      },
    });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "account-transfers" } });
    return NextResponse.json({ ok: true, transfer }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "ACCOUNT_TRANSFER_CREATE_FAILED");
  }
}
