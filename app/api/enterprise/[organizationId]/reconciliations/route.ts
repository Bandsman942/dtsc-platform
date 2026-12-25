import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { financeDecisionFacts, financeTargetsToDecide, financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { assertReconciliationAccount, visibleReconciliations } from "@/lib/enterprise/accounting/reconciliation-access";
import { createReconciliationSession } from "@/lib/enterprise/accounting/treasury-service";
import { reconciliationCreateSchema } from "@/lib/enterprise/accounting/treasury-schemas";
import { prisma } from "@/lib/prisma";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECONCILIATION", "view");
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const { page, pageSize, search, status } = financeListParams(req);
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const capabilities = auth.access.capabilities;
  const scope = url.searchParams.get("scope")?.trim() || "";
  const [visible, toDecide, statementsNamed] = await Promise.all([
    visibleReconciliations(organizationId, auth.session.userId),
    capabilities.canApprove ? financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseReconciliationSession") : [],
    search ? prisma.enterpriseBankStatement.findMany({ where: { organizationId, reference: { contains: search, mode: "insensitive" } }, orderBy: { statementDate: "desc" }, take: 200, select: { id: true } }) : [],
  ]);
  const views: Record<string, Prisma.EnterpriseReconciliationSessionWhereInput> = {
    TO_DECIDE: { status: "PENDING_VALIDATION", id: { in: toDecide } },
    OPEN: { status: { in: ["DRAFT", "IN_PROGRESS"] } },
  };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseReconciliationSessionWhereInput = {
    AND: [visible],
    organizationId,
    ...(dates.to ? { periodStart: { lte: dates.to } } : {}),
    ...(dates.from ? { periodEnd: { gte: dates.from } } : {}),
    ...(recordId ? { id: recordId } : {}),
    ...(search ? {
      OR: [
        { number: { contains: search, mode: "insensitive" } },
        { financialAccount: { code: { contains: search, mode: "insensitive" } } },
        { financialAccount: { name: { contains: search, mode: "insensitive" } } },
        { bankStatementId: { in: statementsNamed.map((statement) => statement.id) } },
      ],
    } : {}),
  };
  const view = scope ? views[scope] : status === "OPEN" ? views.OPEN : status ? { status } : {};
  const where: Prisma.EnterpriseReconciliationSessionWhereInput = { AND: [searched, view] };
  const [rawItems, total, statuses, ...viewCounts] = await Promise.all([
    prisma.enterpriseReconciliationSession.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: recordId ? 0 : (page - 1) * pageSize,
      take: recordId ? 1 : pageSize,
      include: {
        financialAccount: { select: { id: true, code: true, name: true, currencyCode: true } },
        _count: { select: { matches: true } },
      },
    }),
    prisma.enterpriseReconciliationSession.count({ where }),
    prisma.enterpriseReconciliationSession.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
    ...Object.values(views).map((entry) => prisma.enterpriseReconciliationSession.count({ where: { AND: [searched, entry] } })),
  ]);
  const statementIds = [...new Set(rawItems.map((item) => item.bankStatementId).filter(Boolean) as string[])];
  const statements = statementIds.length ? await prisma.enterpriseBankStatement.findMany({
    where: { organizationId, id: { in: statementIds } },
    select: { id: true, reference: true, statementDate: true, periodStart: true, periodEnd: true, currencyCode: true, closingBalance: true },
  }) : [];
  const facts = await financeDecisionFacts(organizationId, ["EnterpriseReconciliationSession"], rawItems);
  const assignedIds = new Set(toDecide);
  const statementById = new Map(statements.map((statement) => [statement.id, statement]));
  const items = rawItems.map((item) => ({
    ...item,
    differenceAmount: item.reconciledDifference,
    currencyCode: item.financialAccount.currencyCode,
    pendingApproverName: facts.approverName(item.id),
    refusal: facts.refusal(item.id),
    bankStatement: item.bankStatementId ? statementById.get(item.bankStatementId) || null : null,
    capabilities: {
      canMatch: Boolean(item.bankStatementId && capabilities.canManage && ["DRAFT", "IN_PROGRESS"].includes(item.status)),
      canSubmit: Boolean(capabilities.canSubmit && ["DRAFT", "IN_PROGRESS"].includes(item.status) && item.preparedByUserId === auth.session.userId),
      canApprove: Boolean(capabilities.canApprove && item.status === "PENDING_VALIDATION" && assignedIds.has(item.id)),
      canReject: Boolean(capabilities.canApprove && item.status === "PENDING_VALIDATION" && assignedIds.has(item.id)),
    },
  }));

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "reconciliations", hasSearch: Boolean(search), recordId: recordId || null } });
  return NextResponse.json({ items, pagination: { page: recordId ? 1 : page, pageSize: recordId ? 1 : pageSize, total, pageCount: recordId ? 1 : Math.max(1, Math.ceil(total / pageSize)) }, statusTotals: financeViewTotals(statuses, Object.fromEntries(Object.keys(views).map((name, index) => [name, viewCounts[index]]))) });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_RECONCILIATION", "create", { mutation: true, limit: 40 });
  if (!auth.ok) return auth.response;
  const parsed = reconciliationCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "RECONCILIATION_INPUT_INVALID");

  try {
    await assertReconciliationAccount(organizationId, auth.session.userId, parsed.data.financialAccountId);
    if (parsed.data.physicalCount !== undefined && !await getEnterpriseAccountingAccess({session:auth.session,organizationId,moduleCode:"FINANCE_CASH",action:"view"})) return NextResponse.json({error:"Forbidden"},{status:403});
    if (parsed.data.bankStatementId) {
      const importReady = await prisma.enterpriseBankStatement.findFirst({
        where: {
          id: parsed.data.bankStatementId,
          organizationId,
          financialAccountId: parsed.data.financialAccountId,
          status: "IMPORTED",
        },
        select: { id: true },
      });
      if (!importReady) return NextResponse.json({ error: "RECONCILIATION_STATEMENT_NOT_READY", message: "Le relevé bancaire doit être complètement importé avant le rapprochement." }, { status: 409 });
    }
    const session = await createReconciliationSession(organizationId, auth.session.userId, parsed.data);
    await writeAuditLog({
      userId: auth.session.userId,
      action: "ENTERPRISE_RECONCILIATION_CREATED",
      entity: "EnterpriseReconciliationSession",
      entityId: session.id,
      request: req,
      metadata: { organizationId, financialAccountId: session.financialAccountId, bankStatementId: session.bankStatementId },
    });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "reconciliations" } });
    return NextResponse.json({ ok: true, session }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "RECONCILIATION_CREATE_FAILED");
  }
}
