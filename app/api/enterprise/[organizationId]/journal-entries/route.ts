import { NextResponse } from "next/server";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { validateAccountingDimensions } from "@/lib/enterprise/accounting/accounting-dimension-validation";
import { financeDecisionFacts, financeTargetsToDecide } from "@/lib/enterprise/accounting/finance-list-context";
import { authorizeFinanceRequest, financeBusinessDateRange, financeErrorResponse, financeListParams, financeValidationErrorResponse } from "@/lib/enterprise/accounting/http";
import { createJournalEntryDraft, createSycebnlQualifiedJournalDraft, listJournalEntries, updateJournalEntryDraft } from "@/lib/enterprise/accounting/journal-service";
import { sycebnlQualifiedPostingSchema } from "@/lib/enterprise/accounting/sycebnl-qualified-posting";
import { journalEntryCreateSchema, journalEntryUpdateSchema } from "@/lib/enterprise/accounting/schemas";
import { prisma } from "@/lib/prisma";
import { journalEntryCapabilities } from "@/lib/enterprise/accounting/journal-entry-capabilities";

type Params = { params: Promise<{ organizationId: string }> };

type JournalListItem = {
  id: string;
  status: string;
  sourceModule?: string | null;
  sourceEntityId?: string | null;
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
  const scope = url.searchParams.get("scope")?.trim() || "";
  if (scope && scope !== "TO_DECIDE") return NextResponse.json({ error: "FINANCE_VIEW_INVALID", message: "Cette vue n’existe pas." }, { status: 400 });
  const toDecide = auth.access.capabilities.canApprove ? await financeTargetsToDecide(organizationId, auth.session.userId, "EnterpriseJournalEntry") : [];
  const baseResult = recordId
    ? {
        items: await prisma.enterpriseJournalEntry.findMany({
          where: { organizationId, id: recordId },
          take: 1,
          include: { journal: true, fiscalPeriod: true, _count: { select: { lines: true } } },
        }),
        pagination: { page: 1, pageSize: 1, total: 0, pageCount: 1 },
        filteredTotals: [],
        statusTotals: {},
      }
    : await listJournalEntries(organizationId, { ...input, dateFrom: dates.from, dateTo: dates.to, toDecide, onlyToDecide: scope === "TO_DECIDE" });
  const rawItems = baseResult.items as JournalListItem[];
  const assignedIds = new Set(toDecide);
  const facts = await financeDecisionFacts(organizationId, ["EnterpriseJournalEntry"], rawItems);
  const capabilities = auth.access.capabilities;
  const items = rawItems.map((item) => ({
    ...item,
    pendingApproverName: facts.approverName(item.id),
    refusal: facts.refusal(item.id),
    capabilities: journalEntryCapabilities({ entry: item, actorUserId: auth.session.userId, access: capabilities, assigned: assignedIds.has(item.id) }),
  }));
  const pagination = recordId
    ? { page: 1, pageSize: 1, total: items.length, pageCount: 1 }
    : baseResult.pagination;

  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "journal-entries", recordId: recordId || null } });
  return NextResponse.json({ items, pagination, filteredTotals: baseResult.filteredTotals, statusTotals: baseResult.statusTotals });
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


/** Corrects an entry that was not approved yet. The entry is named in the body: it is the same document, saved again. */
export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const auth = await authorizeFinanceRequest(req, organizationId, "FINANCE_ACCOUNTING", "create", { mutation: true, limit: 100 });
  if (!auth.ok) return auth.response;
  const parsed = journalEntryUpdateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return financeValidationErrorResponse(parsed.error, "JOURNAL_ENTRY_INPUT_INVALID");
  const { entryId, revision, ...input } = parsed.data;
  try {
    const entry = await updateJournalEntryDraft(organizationId, entryId, auth.session.userId, revision, { ...input, postingVersion: 1 });
    await writeAuditLog({ userId: auth.session.userId, action: "ENTERPRISE_JOURNAL_ENTRY_UPDATED", entity: "EnterpriseJournalEntry", entityId: entry.id, request: req, metadata: { organizationId, number: entry.number, totalDebit: entry.totalDebit.toFixed(), currency: entry.functionalCurrencyCode, revision } });
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "journal-entries", action: "UPDATE" } });
    return NextResponse.json({ ok: true, entry });
  } catch (error) {
    return financeErrorResponse(error, "JOURNAL_ENTRY_UPDATE_FAILED");
  }
}
