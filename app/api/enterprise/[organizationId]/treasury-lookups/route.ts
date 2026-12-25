import { NextResponse } from "next/server";
import { writeApiLog } from "@/lib/audit";
import { listEnterpriseCurrencies } from "@/lib/enterprise/accounting/currency-service";
import { authorizeFinanceRequest } from "@/lib/enterprise/accounting/http";
import type { EnterpriseFinanceModuleCode } from "@/lib/enterprise/accounting/constants";
import { LIVE_RECONCILIATION_STATUSES, reconcilableAccounts } from "@/lib/enterprise/accounting/reconciliation-access";
import { treasurySites } from "@/lib/enterprise/accounting/treasury-access";
import { prisma } from "@/lib/prisma";
import { maskFinancialReference } from "@/lib/enterprise/accounting/masked-financial-reference";

type Params = { params: Promise<{ organizationId: string }> };
type TreasuryModule = "FINANCE_TREASURY" | "FINANCE_CASH" | "FINANCE_BANK" | "FINANCE_RECONCILIATION";
type TreasuryReferenceKind =
  | "financial-account"
  | "ledger-account"
  | "member"
  | "site"
  | "currency"
  | "bank-statement"
  | "reconciliation-payment"
  | "treasury-transaction"
  | "journal-entry"
  | "cash-session"
  | "funding-counterpart-account";

const MODULES = new Set<TreasuryModule>(["FINANCE_TREASURY", "FINANCE_CASH", "FINANCE_BANK", "FINANCE_RECONCILIATION"]);
const KINDS = new Set<TreasuryReferenceKind>(["financial-account", "ledger-account", "member", "site", "currency", "bank-statement", "reconciliation-payment", "treasury-transaction", "journal-entry", "cash-session", "funding-counterpart-account"]);

function kindAllowed(moduleCode: TreasuryModule, kind: TreasuryReferenceKind) {
  if (moduleCode === "FINANCE_TREASURY") return ["financial-account", "ledger-account", "member", "site", "currency", "cash-session", "funding-counterpart-account"].includes(kind);
  if (moduleCode === "FINANCE_CASH") return ["financial-account", "site"].includes(kind);
  if (moduleCode === "FINANCE_BANK") return ["financial-account", "currency"].includes(kind);
  return ["financial-account", "bank-statement", "reconciliation-payment", "treasury-transaction", "journal-entry"].includes(kind);
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const { organizationId } = await params;
  const url = new URL(req.url);
  const requestedModule = (url.searchParams.get("module") || "FINANCE_TREASURY").toUpperCase() as TreasuryModule;
  const kind = (url.searchParams.get("kind") || "") as TreasuryReferenceKind;
  if (!MODULES.has(requestedModule)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const auth = await authorizeFinanceRequest(req, organizationId, requestedModule as EnterpriseFinanceModuleCode, "view");
  if (!auth.ok) return auth.response;

  const search = url.searchParams.get("search")?.trim() || "";
  const parentId = url.searchParams.get("parentId")?.trim() || undefined;
  /** One account or one statement named by a form that opens with its choice: read under the same limits as the list. */
  const id = url.searchParams.get("id")?.trim() || undefined;
  if (kind) {
    if (!KINDS.has(kind) || !kindAllowed(requestedModule, kind)) return NextResponse.json({ error: "Forbidden", message: "Cette référence n’est pas disponible dans ce module Finance." }, { status: 403 });
    const take = 30;
    let items: Array<Record<string, unknown>> = [];
    // Every choice offers only the accounts of this person's shops, and what those accounts hold (#1389, #1392).
    const reconciling = requestedModule === "FINANCE_RECONCILIATION";
    if (reconciling && parentId && !await prisma.enterpriseFinancialAccount.findFirst({ where: { AND: [await reconcilableAccounts(organizationId, auth.session.userId), { id: parentId }] }, select: { id: true } })) return NextResponse.json({ items });
    const sites = await treasurySites(organizationId, auth.session.userId, requestedModule === "FINANCE_CASH" ? "OPEN_CASH" : "CLOSE_CASH");
    const ownAccounts = sites === null ? {} : { siteId: { in: sites } };
    if (kind === "financial-account") {
      const accounts = await prisma.enterpriseFinancialAccount.findMany({
        where: {
          organizationId,
          status: "ACTIVE",
          archivedAt: null,
          ...ownAccounts,
          ...(id ? { id } : {}),
          ...(requestedModule === "FINANCE_CASH" ? { accountType: "CASH" } : {}),
          // A Mobile Money operator gives a statement too: the import has always accepted it, the choice did not offer it (#1389).
          ...(requestedModule === "FINANCE_BANK" ? { accountType: { in: ["BANK", "MOBILE_MONEY"] } } : {}),
          ...(parentId ? { currencyCode: parentId.toUpperCase() } : {}),
          ...(search ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }, { currencyCode: { contains: search, mode: "insensitive" } }] } : {}),
        },
        orderBy: [{ accountType: "asc" }, { code: "asc" }],
        take,
        select: { id: true, code: true, name: true, accountType: true, currencyCode: true, maskedReference: true, operationalBalance: true, availableBalance: true, revision: true },
      });
      items = accounts.map((account) => ({ ...account, maskedReference: maskFinancialReference(account.maskedReference) }));
    } else if (kind === "ledger-account") {
      items = await prisma.enterpriseLedgerAccount.findMany({
        where: {
          organizationId,
          isActive: true,
          archivedAt: null,
          accountSubtype: { in: ["CASH", "BANK", "MOBILE_MONEY", "CLEARING"] },
          ...(parentId ? { accountSubtype: parentId } : {}),
          ...(search ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { nameFr: { contains: search, mode: "insensitive" } }, { nameEn: { contains: search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { code: "asc" },
        take,
        select: { id: true, code: true, nameFr: true, nameEn: true, accountType: true, accountSubtype: true, currencyCode: true },
      });
    } else if (kind === "funding-counterpart-account") {
      items = await prisma.enterpriseLedgerAccount.findMany({
        where: {
          organizationId,
          accountType: "LIABILITY",
          isActive: true,
          archivedAt: null,
          allowDirectPosting: true,
          ...(search ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { nameFr: { contains: search, mode: "insensitive" } }, { nameEn: { contains: search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { code: "asc" },
        take,
        select: { id: true, code: true, nameFr: true, nameEn: true, accountType: true, accountSubtype: true, currencyCode: true },
      });
    } else if (kind === "cash-session") {
      if (parentId) {
        items = await prisma.enterpriseCashSession.findMany({
          where: {
            organizationId,
            financialAccountId: parentId,
            financialAccount: ownAccounts,
            status: "OPEN",
            ...(search ? { number: { contains: search, mode: "insensitive" } } : {}),
          },
          orderBy: { openedAt: "desc" },
          take,
          select: { id: true, number: true, status: true, openedAt: true, openingAmount: true, financialAccountId: true },
        });
      }
    } else if (kind === "member") {
      const members = await prisma.organizationMember.findMany({
        where: {
          organizationId,
          status: "ACTIVE",
          removedAt: null,
          ...(search ? { OR: [{ user: { name: { contains: search, mode: "insensitive" } } }, { user: { email: { contains: search, mode: "insensitive" } } }, { positionTitle: { contains: search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { user: { name: "asc" } },
        take,
        select: { userId: true, role: true, positionTitle: true, user: { select: { name: true, email: true } } },
      });
      items = members.map((member) => ({ id: member.userId, label: member.user.name || member.user.email, email: member.user.email, role: member.role, positionTitle: member.positionTitle }));
    } else if (kind === "site") {
      items = await prisma.enterpriseSite.findMany({
        where: { organizationId, status: "ACTIVE", archivedAt: null, ...(sites === null ? {} : { id: { in: sites } }), ...(search ? { OR: [{ code: { contains: search, mode: "insensitive" } }, { name: { contains: search, mode: "insensitive" } }] } : {}) },
        orderBy: { name: "asc" },
        take,
        select: { id: true, code: true, name: true },
      });
    } else if (kind === "currency") {
      items = (await listEnterpriseCurrencies(organizationId, { search })).slice(0, take).map((currency) => ({
        id: currency.id,
        code: currency.code,
        name: currency.name,
        symbol: currency.symbol,
        precision: currency.precision,
      }));
    } else if (kind === "bank-statement") {
      const usedStatements = await prisma.enterpriseReconciliationSession.findMany({
        where: { organizationId, bankStatementId: { not: null }, status: { in: LIVE_RECONCILIATION_STATUSES }, ...(parentId ? { financialAccountId: parentId } : {}) },
        select: { bankStatementId: true },
      });
      items = await prisma.enterpriseBankStatement.findMany({
        where: {
          organizationId,
          ...(parentId ? { financialAccountId: parentId } : { financialAccount: ownAccounts }),
          // Only what can be used: the statement is fully read, and no reconciliation holds it.
          status: "IMPORTED",
          id: { ...(id ? { equals: id } : {}), notIn: usedStatements.map((session) => session.bankStatementId as string) },
          ...(search ? { OR: [{ reference: { contains: search, mode: "insensitive" } }, { currencyCode: { contains: search, mode: "insensitive" } }] } : {}),
        },
        orderBy: { statementDate: "desc" },
        take,
        select: { id: true, reference: true, statementDate: true, periodStart: true, periodEnd: true, currencyCode: true, financialAccountId: true, status: true },
      });
    } else if (kind === "reconciliation-payment") {
      if (parentId) {
        items = await prisma.enterprisePayment.findMany({
          where: {
            organizationId,
            financialAccountId: parentId,
            status: "CONFIRMED",
            ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }] } : {}),
          },
          orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
          take,
          select: { id: true, number: true, paymentType: true, direction: true, currencyCode: true, amount: true, reference: true },
        });
      }
    } else if (kind === "treasury-transaction") {
      if (parentId) {
        items = await prisma.enterpriseTreasuryTransaction.findMany({
          where: {
            organizationId,
            financialAccountId: parentId,
            status: "CONFIRMED",
            reconciliationStatus: "UNRECONCILED",
            ...(search ? { reference: { contains: search, mode: "insensitive" } } : {}),
          },
          orderBy: [{ transactionDate: "desc" }, { createdAt: "desc" }],
          take,
          select: { id: true, reference: true, transactionType: true, direction: true, currencyCode: true, amount: true, transactionDate: true },
        });
      }
    } else if (kind === "journal-entry") {
      if (parentId) {
        const account = await prisma.enterpriseFinancialAccount.findFirst({ where: { id: parentId, organizationId }, select: { ledgerAccountId: true } });
        if (account) {
          items = await prisma.enterpriseJournalEntry.findMany({
            where: {
              organizationId,
              status: "POSTED",
              lines: { some: { ledgerAccountId: account.ledgerAccountId } },
              ...(search ? { OR: [{ number: { contains: search, mode: "insensitive" } }, { reference: { contains: search, mode: "insensitive" } }, { description: { contains: search, mode: "insensitive" } }] } : {}),
            },
            orderBy: [{ accountingDate: "desc" }, { createdAt: "desc" }],
            take,
            select: { id: true, number: true, reference: true, description: true, accountingDate: true, functionalCurrencyCode: true, totalDebit: true, totalCredit: true },
          });
        }
      }
    }
    await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "treasury-reference-options", moduleCode: requestedModule, kind, hasSearch: Boolean(search), hasParent: Boolean(parentId) } });
    return NextResponse.json({ items });
  }

  // Backward-compatible aggregate payload for the legacy Treasury workspace while #580 rolls out.
  if (requestedModule !== "FINANCE_TREASURY") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const ownSites = await treasurySites(organizationId, auth.session.userId);
  const [accounts, ledgerAccounts, configuredCurrencies, members, sites] = await Promise.all([
    prisma.enterpriseFinancialAccount.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null, ...(ownSites === null ? {} : { siteId: { in: ownSites } }) }, orderBy: [{ accountType: "asc" }, { code: "asc" }], take: 500, select: { id: true, code: true, name: true, accountType: true, currencyCode: true, operationalBalance: true, availableBalance: true, status: true, revision: true } }),
    prisma.enterpriseLedgerAccount.findMany({ where: { organizationId, isActive: true, archivedAt: null, accountSubtype: { in: ["CASH", "BANK", "MOBILE_MONEY", "CLEARING"] } }, orderBy: { code: "asc" }, take: 1000, select: { id: true, code: true, nameFr: true, nameEn: true, accountType: true, accountSubtype: true, currencyCode: true } }),
    listEnterpriseCurrencies(organizationId),
    prisma.organizationMember.findMany({ where: { organizationId, status: "ACTIVE", removedAt: null }, orderBy: { user: { name: "asc" } }, take: 1000, select: { userId: true, role: true, positionTitle: true, user: { select: { name: true, email: true } } } }),
    prisma.enterpriseSite.findMany({ where: { organizationId, status: "ACTIVE", archivedAt: null, ...(ownSites === null ? {} : { id: { in: ownSites } }) }, orderBy: { name: "asc" }, take: 500, select: { id: true, code: true, name: true } }),
  ]);
  const currencyByCode = new Map<string, { code: string; name: string; symbol: string | null; precision: number }>();
  for (const currency of configuredCurrencies) currencyByCode.set(currency.code, { code: currency.code, name: currency.name, symbol: currency.symbol, precision: currency.precision });
  // Compatibility only: keep existing account currencies visible until the company registry is repaired.
  for (const account of accounts) if (!currencyByCode.has(account.currencyCode)) currencyByCode.set(account.currencyCode, { code: account.currencyCode, name: account.currencyCode, symbol: null, precision: 2 });
  await writeApiLog({ request: req, statusCode: 200, userId: auth.session.userId, startedAt, metadata: { organizationId, domain: "treasury-lookups" } });
  return NextResponse.json({ accounts, ledgerAccounts, currencies: [...currencyByCode.values()].sort((a, b) => a.code.localeCompare(b.code)), members: members.map((member) => ({ id: member.userId, label: member.user.name || member.user.email, email: member.user.email, role: member.role, positionTitle: member.positionTitle })), sites });
}
