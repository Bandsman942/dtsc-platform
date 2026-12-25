import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { financeTargetsToDecide, financeViewTotals } from "@/lib/enterprise/accounting/finance-list-context";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { normalizeEnterpriseCoreV2Error } from "@/lib/enterprise/core-v2/errors";
import { enterpriseBudgetVisibilityWhere, getEnterpriseFinanceAccess } from "@/lib/enterprise/finance/access";
import { createEnterpriseBudget } from "@/lib/enterprise/finance/budget-service";
import { budgetRegisterPageTotals, budgetRegisterTotals } from "@/lib/enterprise/finance/budget-register-analytics";
import { getBudgetRegisterPositions } from "@/lib/enterprise/finance/commitments";
import { budgetCapabilities, financeRecordFacts } from "@/lib/enterprise/finance/record-context";
import { enterpriseBudgetCreateSchema } from "@/lib/enterprise/finance/validators";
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
  const currency = url.searchParams.get("currency")?.trim().toUpperCase();
  const departmentId = url.searchParams.get("departmentId")?.trim();
  const search = url.searchParams.get("search")?.trim();
  const id = url.searchParams.get("id")?.trim();
  const scope = url.searchParams.get("scope")?.trim() || "";
  if (scope && scope !== "TO_DECIDE") return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const visibility = enterpriseBudgetVisibilityWhere({ organizationId, userId: session.userId, canSeeAll: access.canSeeAll });
  const filters: Prisma.EnterpriseBudgetWhereInput[] = [visibility];
  if (id) filters.push({ id });
  if (currency) filters.push({ currency });
  if (departmentId) filters.push({ departmentId });
  if (search) filters.push({ OR: [{ reference: { contains: search, mode: "insensitive" } }, { title: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }] });
  if (from) filters.push({ periodEnd: { gte: new Date(from) } });
  if (to) filters.push({ periodStart: { lte: new Date(to) } });
  if (dates.from) filters.push({ periodEnd: { gte: dates.from } });
  if (dates.to) filters.push({ periodStart: { lte: dates.to } });

  /** Every filter of the person except the view itself: the count of a view is the length of its list. */
  const searched: Prisma.EnterpriseBudgetWhereInput = { AND: [...filters] };
  const toDecide: Prisma.EnterpriseBudgetWhereInput = { status: "PENDING_APPROVAL", id: { in: access.canApprove ? await financeTargetsToDecide(organizationId, session.userId, "EnterpriseBudget") : [] } };
  if (status) filters.push({ status });
  if (scope) filters.push(toDecide);

  const where: Prisma.EnterpriseBudgetWhereInput = { AND: filters };
  const { rows, total, currencies, statusTotals, ...totals } = await prisma.$transaction(async (tx) => {
    const [budgets, total, currencies, statuses, decisions] = await Promise.all([
      tx.enterpriseBudget.findMany({
        where,
        orderBy: [{ periodStart: "desc" }, { createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      tx.enterpriseBudget.count({ where }),
      tx.enterpriseBudget.findMany({
        where: visibility, distinct: ["currency"], select: { currency: true }, orderBy: { currency: "asc" }, take: 50,
      }),
      tx.enterpriseBudget.groupBy({ by: ["status"], where: searched, _count: { _all: true } }),
      tx.enterpriseBudget.count({ where: { AND: [searched, toDecide] } }),
    ]);
    const positions = await getBudgetRegisterPositions(tx, organizationId, budgets.map(budget => budget.id));
    const generalTotals = await budgetRegisterTotals(tx, organizationId, visibility);
    const filteredTotals = filters.length === 1 ? generalTotals : await budgetRegisterTotals(tx, organizationId, where);
    const rows = budgets.map((budget) => {
      const position = positions.get(budget.id)!;
      return {
        ...budget,
        plannedAmount: position.planned,
        committedAmount: position.committedRemaining,
        actualAmount: position.actual,
        availableAmount: position.available,
        lineCount: position.lineCount,
        capabilities: budgetCapabilities(access, session.userId, budget),
      };
    });
    return { rows, total, currencies, statusTotals: financeViewTotals(statuses, { TO_DECIDE: decisions }), generalTotals, filteredTotals, pageTotals: budgetRegisterPageTotals(budgets, positions) };
  }, { isolationLevel: "RepeatableRead", timeout: 15000 });
  const factsOf = await financeRecordFacts(organizationId, session.userId, "EnterpriseBudget", access.canApprove, rows);
  const items = rows.map((row) => ({ ...row, ...factsOf(row) }));
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "budgets", page, pageSize } });
  return NextResponse.json({ items, ...totals, statusTotals, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, currencies: currencies.map((item) => item.currency), canManage: access.canManage, canCreate: access.canCreate });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-budgets:${session.userId}`), 80, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseFinanceAccess({ session, organizationId, moduleCode: "FINANCE_BUDGETS", action: "submit" });
  if (!access?.canCreate) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = enterpriseBudgetCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "ENTERPRISE_INPUT_INVALID", message: parsed.error.issues[0]?.message || "Budget invalide." }, { status: 400 });
  try {
    const position = await createEnterpriseBudget(organizationId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_BUDGET_CREATED", entity: "EnterpriseBudget", entityId: position.budget.id, request: req, metadata: { organizationId, reference: position.budget.reference, currency: position.budget.currency } });
    await writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "budgets" } });
    return NextResponse.json({ ok: true, budget: position.budget, position }, { status: 201 });
  } catch (error) {
    const normalized = normalizeEnterpriseCoreV2Error(error);
    await writeApiLog({ request: req, statusCode: normalized.status, userId: session.userId, startedAt, metadata: { organizationId, domain: "budgets", error: normalized.code } });
    return NextResponse.json({ error: normalized.code, message: normalized.message }, { status: normalized.status });
  }
}
