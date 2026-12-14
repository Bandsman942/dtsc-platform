import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { validateAccountingDimensions } from "@/lib/enterprise/accounting/accounting-dimension-validation";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { createJournalEntryDraft, createSycebnlQualifiedJournalDraft, listJournalEntries } from "@/lib/enterprise/accounting/journal-service";
import { sycebnlQualifiedPostingSchema } from "@/lib/enterprise/accounting/sycebnl-qualified-posting";
import { journalEntryCreateSchema } from "@/lib/enterprise/accounting/schemas";
import { prisma } from "@/lib/prisma";
import { journalEntryCapabilities } from "@/lib/enterprise/accounting/journal-entry-capabilities";

type Params = { params: Promise<{ organizationId: string }> };

type JournalListItem = {
  id: string;
  status: string;
  postingEvent?: string | null;
  preparedByUserId: string;
  approvedByUserId?: string | null;
  postedByUserId?: string | null;
  journal?: { requiresApproval?: boolean } | null;
  [key: string]: unknown;
};

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ACCOUNTING", "view");
  if (!auth.ok) return auth.response;

  const url = new URL(req.url);
  const recordId = url.searchParams.get("recordId")?.trim() || undefined;
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  const input = financeListParams(req);
  const baseResult = recordId
    ? {
        items: await prisma.enterpriseJournalEntry.findMany({
          where: { organizationId, id: recordId },
          take: 1,
          include: { journal: true, fiscalPeriod: true, _count: { select: { lines: true } } },
        }),
        pagination: { page: 1, pageSize: 1, total: 0, pageCount: 1 },
        filteredTotals: [],
      }
    : await listJournalEntries(organizationId, { ...input, dateFrom: dates.from, dateTo: dates.to });
  const rawItems = baseResult.items as JournalListItem[];
  const ids = rawItems.map((item) => item.id);
  const approvals = ids.length ? await prisma.enterpriseApproval.findMany({
    where: {
      organizationId,
      targetEntityType: "EnterpriseJournalEntry",
      targetEntityId: { in: ids },
      status: "PENDING",
      archivedAt: null,
    },
    select: { targetEntityId: true, approverUserId: true },
  }) : [];
  const assignedIds = new Set(approvals.filter((approval) => approval.approverUserId === auth.session.userId).map((approval) => approval.targetEntityId));
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => ({
    ...item,
    capabilities: journalEntryCapabilities({ entry: item, actorUserId: auth.session.userId, access: capabilities, assigned: assignedIds.has(item.id) }),
  }));
  const pagination = recordId
    ? { page: 1, pageSize: 1, total: items.length, pageCount: 1 }
    : baseResult.pagination;

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "journal-entries", recordId: recordId || null } });
  return NextResponse.json({ items, pagination, filteredTotals: baseResult.filteredTotals });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ACCOUNTING", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const body: unknown = await req.json().catch(() => null);
  const qualified = typeof body === "object" && body !== null && "sycebnlQualified" in body;
  const parsedQualified = qualified ? sycebnlQualifiedPostingSchema.safeParse(body.sycebnlQualified) : null;
  const parsedManual = qualified ? null : journalEntryCreateSchema.safeParse(body);
  if (parsedQualified?.error) return financeValidationErrorResponse(parsedQualified.error, "SYCEBNL_QUALIFIED_INPUT_INVALID");
  if (parsedManual?.error) return financeValidationErrorResponse(parsedManual.error, "JOURNAL_ENTRY_INPUT_INVALID");
  try {
    if (parsedManual?.data) await validateAccountingDimensions(prisma, organizationId, parsedManual.data.lines);
    const entry = parsedQualified?.data
      ? await createSycebnlQualifiedJournalDraft(organizationId, auth.session.userId, parsedQualified.data)
      : await createJournalEntryDraft(organizationId, auth.session.userId, parsedManual!.data!);
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_JOURNAL_ENTRY_CREATED", entity: "EnterpriseJournalEntry", entityId: entry.id, request: req, metadata: { organizationId, number: entry.number, totalDebit: entry.totalDebit.toFixed(), currency: entry.functionalCurrencyCode } });
    await writeApiLog({ request: req, statusCode: 201, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "journal-entries" } });
    return NextResponse.json({ ok: true, entry }, { status: 201 });
  } catch (error) {
    return financeErrorResponse(error, "JOURNAL_ENTRY_CREATE_FAILED");
  }
}
