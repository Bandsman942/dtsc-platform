import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { commercialAmountTotals, commercialPageTotals } from "@/lib/enterprise/common/analytics";
import { getSession } from "@/lib/auth";
import { getEnterpriseAccountingAccess } from "@/lib/enterprise/accounting/access";
import { financeTargetsToDecide, financeViewTotals, supplierIdsNamed } from "@/lib/enterprise/accounting/finance-list-context";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterpriseExpenseVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { validateFinanceDocumentIds } from "@/lib/enterprise/finance/document-visibility";
import { createEnterpriseExpense } from "@/lib/enterprise/finance/expense-service";
import { DIRECT_EXPENSE_TO_POST, expenseCapabilities, financeRecordFacts } from "@/lib/enterprise/finance/record-context";
import { enterpriseExpenseCreateSchema } from "@/lib/enterprise/finance/validators";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ organizationId: string }> };

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const status = url.searchParams.get("status")?.trim();
  const category = url.searchParams.get("category")?.trim();
  const supplierId = url.searchParams.get("supplierId")?.trim();
  const departmentId = url.searchParams.get("departmentId")?.trim();
  const siteId = url.searchParams.get("siteId")?.trim();
  const budgetId = url.searchParams.get("budgetId")?.trim();
  const purchaseId = url.searchParams.get("purchaseId")?.trim();
  const currency = url.searchParams.get("currency")?.trim().toUpperCase();
  const search = url.searchParams.get("search")?.trim();
  const id = url.searchParams.get("id")?.trim();
  const scope = url.searchParams.get("scope")?.trim() || "";
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const visibility = enterpriseExpenseVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const filters: Prisma.EnterpriseExpenseWhereInput[] = [visibility];
  if (id) filters.push({ id });
  if (category) filters.push({ category });
  if (supplierId) filters.push({ supplierId });
  if (departmentId) filters.push({ departmentId });
  if (siteId) filters.push({ siteId });
  if (budgetId) filters.push({ budgetLine: { budgetId } });
  if (purchaseId) filters.push({ purchaseId });
  if (currency) filters.push({ currency });
  if (search) filters.push({ OR: [{ reference: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }, { supplierId: { in: await supplierIdsNamed(organizationId, search) } }] });
  if (from || to) filters.push({ expenseDate: { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(to) } : {}) } });
  if (dates.from || dates.to) filters.push({ expenseDate: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } });

  const [toDecide, postingAccess] = await Promise.all([
    access.canApprove ? financeTargetsToDecide(organizationId, session.userId, "EnterpriseExpense") : [],
    getEnterpriseAccountingAccess({ session, organizationId, moduleCode: "FINANCE_PAYABLES", action: "post" }),
  ]);
  const views: Record<string, Prisma.EnterpriseExpenseWhereInput> = {
    TO_DECIDE: { status: "PENDING_APPROVAL", id: { in: toDecide } },
    TO_POST: DIRECT_EXPENSE_TO_POST,
    UNBUDGETED: { budgetLineId: null },
  };
  if (scope && !views[scope]) return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseExpenseWhereInput = { AND: [...filters] };
  if (status) filters.push({ status });
  if (scope) filters.push(views[scope]);

  const where: Prisma.EnterpriseExpenseWhereInput = { AND: filters };
  const [rows, total, filteredGroups, generalGroups, statuses, ...viewCounts] = await prisma.$transaction(async (tx) => {
    const aggregate = (scope: Prisma.EnterpriseExpenseWhereInput) => tx.enterpriseExpense.groupBy({
      by: ["currency", "status"],
      where: scope,
      _sum: { amount: true },
    });
    const general = aggregate(visibility);
    return Promise.all([
      tx.enterpriseExpense.findMany({
        where,
        include: {
          supplier: { select: { id: true, legalName: true, displayName: true } },
          purchase: { select: { id: true, reference: true, title: true, totalAmount: true } },
          budgetLine: { select: { id: true, name: true, budget: { select: { id: true, reference: true, title: true, currency: true, status: true } } } },
        },
        orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      tx.enterpriseExpense.count({ where }),
      filters.length === 1 ? general : aggregate(where),
      general,
      tx.enterpriseExpense.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
      ...Object.values(views).map((view) => tx.enterpriseExpense.count({ where: { AND: [searched, view] } })),
    ]);
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  const factsOf = await financeRecordFacts(organizationId, session.userId, "EnterpriseExpense", access.canApprove, rows);
  const items = rows.map((item) => ({
    ...item,
    budgetStatus: item.budgetLineId ? "BUDGETED" : "UNBUDGETED",
    capabilities: expenseCapabilities(access, session.userId, item),
    ...factsOf(item),
  }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "expenses", page, pageSize } });
  return NextResponse.json({
    items,
    pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) },
    filteredTotals: commercialAmountTotals(filteredGroups.map(({ currency, status, _sum }) => ({ currency, status, _sum: { totalAmount: _sum.amount } }))),
    generalTotals: commercialAmountTotals(generalGroups.map(({ currency, status, _sum }) => ({ currency, status, _sum: { totalAmount: _sum.amount } }))),
    pageTotals: commercialPageTotals(rows.map(({ currency, status, amount }) => ({ currency, status, totalAmount: amount }))),
    statusTotals: financeViewTotals(statuses, Object.fromEntries(Object.keys(views).map((view, index) => [view, viewCounts[index]]))),
    canPost: Boolean(postingAccess),
    canManage: access.canManage,
    canCreate: access.canCreate,
  });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-expenses:${session.userId}`), 100, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseExpenseCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "EXPENSE_INPUT_INVALID", req);
  const documents = await validateFinanceDocumentIds(organizationId, session.userId, parsed.data.documentIds || []);
  if (!documents.ok) return NextResponse.json({ error: "INVALID_EXPENSE_DOCUMENT", message: "Un justificatif n’est pas accessible dans votre contexte actuel." }, { status: 400 });
  try {
    const expense = await createEnterpriseExpense(organizationId, session.userId, { ...parsed.data, documentIds: documents.ids });
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_EXPENSE_CREATED", entity: "EnterpriseExpense", entityId: expense.id, request: req, metadata: { organizationId, reference: expense.reference, budgetStatus: expense.budgetLineId ? "BUDGETED" : "UNBUDGETED" } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "expenses" } });
    return NextResponse.json({ ok: true, expense }, { status: 201 });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "expenses", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
