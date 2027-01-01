import type { Prisma } from "@prisma/client";
import type { AssistanceSubject } from "@/lib/assistance/catalog";
import { getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { getEnterpriseModulesDataset } from "@/lib/enterprise/enterprise-modules-loader";
import { resolveEnterpriseModuleReadiness, type EnterpriseModuleAccessCode } from "@/lib/enterprise/module-access";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { prisma } from "@/lib/prisma";
import { formatUserDateTime } from "@/lib/user-format";

/**
 * The closed list of what an assistance access can read. Each screen names its columns one by one: a column that is not
 * written here is never read, so a new one never appears by itself. Nothing in this file writes.
 */
type Words = readonly [string, string];
export const ASSISTANCE_SCREENS = {
  settings: { overview: ["Modules et abonnement", "Modules and subscription"], members: ["Membres et droits", "Members and rights"], refusals: ["Refus récents", "Recent refusals"] },
  sales: { invoices: ["Factures", "Invoices"], orders: ["Commandes", "Orders"], quotes: ["Devis", "Quotes"] },
  purchases: { purchases: ["Achats", "Purchases"] },
  stock: { items: ["Articles", "Items"], warehouses: ["Entrepôts", "Warehouses"] },
  finance: { payments: ["Paiements", "Payments"], cash: ["Caisses", "Cash desks"], accounts: ["Comptes", "Accounts"] },
} as const satisfies Record<AssistanceSubject, Record<string, Words>>;

export function assistanceScreen(subject: AssistanceSubject, asked?: string) {
  const screens = Object.keys(ASSISTANCE_SCREENS[subject]);
  return asked && screens.includes(asked) ? asked : screens[0];
}
export const screenLabel = (subject: string, screen: string): Words => (ASSISTANCE_SCREENS as Record<string, Record<string, Words>>)[subject]?.[screen] ?? ["Écran", "Screen"];

export type AssistanceRow = { id?: string; title: string; status?: string; tone?: "success" | "neutral"; meta: string[] };
export type AssistanceReading = {
  facts?: { label: string; value: string }[];
  rows?: AssistanceRow[];
  total?: number;
  page?: number;
  pages?: number;
  searchable?: boolean;
  record?: { title: string; status?: string; facts: { label: string; value: string }[]; rows: AssistanceRow[]; rowsTitle: string } | null;
};
type Viewer = { locale: "fr" | "en"; timezone: string | null };
type Input = { organizationId: string; screen: string; recordId?: string; search?: string; page?: string; viewer: Viewer };

const PAGE = 20;
const LINES = 100;

/** What the record is called, read alone so that the report names it before the record itself is read. */
export async function assistanceRecordLabel(subject: AssistanceSubject, { organizationId, screen, recordId: id }: Pick<Input, "organizationId" | "screen" | "recordId">): Promise<string | null> {
  if (!id) return null;
  const where = { organizationId, id };
  if (subject === "settings" && screen === "members") return (await prisma.organizationMember.findFirst({ where: { ...where, removedAt: null }, select: { user: { select: { name: true } } } }))?.user.name ?? null;
  if (subject === "sales" && screen === "invoices") return (await prisma.enterpriseSalesInvoice.findFirst({ where, select: { number: true } }))?.number ?? null;
  if (subject === "sales" && screen === "orders") return (await prisma.enterpriseSalesOrder.findFirst({ where, select: { reference: true } }))?.reference ?? null;
  if (subject === "sales" && screen === "quotes") return (await prisma.enterpriseQuote.findFirst({ where, select: { reference: true } }))?.reference ?? null;
  if (subject === "purchases") return (await prisma.enterprisePurchase.findFirst({ where, select: { reference: true } }))?.reference ?? null;
  return null;
}

export async function readAssistance(subject: AssistanceSubject, input: Input): Promise<AssistanceReading> {
  if (subject === "settings") return input.screen === "members" ? members(input) : input.screen === "refusals" ? refusals(input) : overview(input);
  if (subject === "sales") return input.screen === "orders" ? orders(input) : input.screen === "quotes" ? quotes(input) : invoices(input);
  if (subject === "purchases") return purchases(input);
  if (subject === "stock") return input.screen === "warehouses" ? warehouses(input) : items(input);
  return input.screen === "cash" ? cash(input) : input.screen === "accounts" ? accounts(input) : payments(input);
}

const writer = ({ locale, timezone }: Viewer) => {
  const index = locale === "en" ? 1 : 0;
  const language = locale === "en" ? "en-US" : "fr-FR";
  type Numeric = { toString(): string } | null;
  return {
    say: (...words: Words) => words[index],
    status: (value: string) => formatEnumLabelForLocale(value, locale),
    day: (value: Date | null) => value ? formatUserDateTime(value, { locale, timezone: timezone ?? undefined }, { hour: undefined, minute: undefined }) : "—",
    time: (value: Date | null) => value ? formatUserDateTime(value, { locale, timezone: timezone ?? undefined }) : "—",
    number: (value: Numeric) => value === null ? "—" : new Intl.NumberFormat(language, { maximumFractionDigits: 6 }).format(Number(value.toString())),
    money: (value: Numeric, currency: string) => value === null ? "—" : `${new Intl.NumberFormat(language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value.toString()))} ${currency}`,
  };
};
/** A long run of digits typed in a name can be an account, a card or a phone: only its last two digits stay. */
export const withoutNumbers = (text: string) => text.replace(/\d(?:[ .\-/]?\d){6,}/g, (run) => `•••${run.slice(-2)}`);

function paging(total: number, asked?: string) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.min(pages, Math.max(1, Math.trunc(Number(asked)) || 1));
  return { total, page, pages, skip: (page - 1) * PAGE };
}
const shown = ({ total, page, pages }: ReturnType<typeof paging>) => ({ total, page, pages });
const searched = (search?: string) => search?.trim().slice(0, 60) || undefined;
const containing = (search?: string) => searched(search) ? { contains: searched(search), mode: "insensitive" as const } : undefined;

async function overview({ organizationId, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day } = writer(viewer);
  const entitlements = await getOrganizationEntitlements(organizationId);
  const [{ modules }, people] = await Promise.all([
    getEnterpriseModulesDataset(organizationId, entitlements),
    prisma.organizationMember.count({ where: { organizationId, status: "ACTIVE", removedAt: null } }),
  ]);
  const known = modules.filter((item) => item.registryKnown && item.routeKind !== "ADMIN_SECTION" && item.routeKind !== "HIDDEN");
  const open = known.filter((item) => item.isEnabled && item.accessAllowed).length;
  return {
    facts: entitlements ? [
      { label: say("Offre", "Offer"), value: (viewer.locale === "en" ? entitlements.offerNameEn : null) || entitlements.offerName || entitlements.planLabel },
      { label: say("État de l’abonnement", "Subscription state"), value: status(entitlements.subscriptionStatus) },
      { label: say("Fin", "End"), value: day(entitlements.expiresAt ? new Date(entitlements.expiresAt) : null) },
      { label: say("Utilisateurs", "Users"), value: say(`${people} sur ${entitlements.limits.maxUsers}`, `${people} of ${entitlements.limits.maxUsers}`) },
      { label: say("Modules ouverts", "Open modules"), value: say(`${open} sur ${entitlements.limits.maxActiveModules}`, `${open} of ${entitlements.limits.maxActiveModules}`) },
    ] : [],
    rows: known.map((item) => ({
      title: viewer.locale === "en" ? item.labelEn || item.labelFr : item.labelFr,
      status: item.isEnabled && item.accessAllowed ? say("Ouvert", "Open") : say("Fermé", "Closed"),
      tone: item.isEnabled && item.accessAllowed ? "success" as const : "neutral" as const,
      meta: item.isEnabled && item.accessAllowed ? [] : [
        item.sectorCompatible === false ? say("Ne correspond pas au secteur", "Does not match the sector")
        : !item.includedInPlan ? say("Hors de l’offre", "Not in the offer")
        : item.isEnabled ? say("Activé, mais pas disponible", "Turned on, but not available") : say("Fermé par l’entreprise", "Closed by the company")],
    })),
  };
}

const DECISIONS: Record<EnterpriseModuleAccessCode, Words> = {
  OK: ["Ouvert à cette personne", "Open to this person"],
  UNKNOWN_MODULE: ["Module inconnu", "Unknown module"],
  MODULE_NOT_IMPLEMENTED: ["Pas encore proposé", "Not offered yet"],
  NO_ACTIVE_MEMBERSHIP: ["Cette personne n’est pas active dans l’entreprise", "This person is not active in the company"],
  ORGANIZATION_INACTIVE: ["L’espace de l’entreprise est fermé", "The company workspace is closed"],
  ORGANIZATION_NOT_CLIENT: ["L’espace de l’entreprise est fermé", "The company workspace is closed"],
  SECTOR_INCOMPATIBLE: ["Ne correspond pas au secteur de l’entreprise", "Does not match the company sector"],
  BUSINESS_SUBTYPE_INCOMPATIBLE: ["Réservé à une autre activité", "Reserved for another activity"],
  TENANT_MODULE_MISSING: ["Pas configuré dans l’entreprise", "Not set up in the company"],
  TENANT_MODULE_DISABLED: ["Fermé par l’entreprise", "Closed by the company"],
  DEPENDENCY_INACTIVE: ["Un module nécessaire est fermé", "A module it needs is closed"],
  ENTITLEMENT_DENIED: ["Hors de l’offre actuelle", "Not in the current offer"],
  PERMISSION_DENIED: ["Son rôle, son poste ou une suspension ne l’autorise pas", "Their role, position or a suspension does not allow it"],
};

async function members({ organizationId, recordId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day } = writer(viewer);
  const fields = { id: true, role: true, status: true, positionTitle: true, joinedAt: true, userId: true, user: { select: { name: true, email: true } } } satisfies Prisma.OrganizationMemberSelect;
  if (recordId) {
    const member = await prisma.organizationMember.findFirst({ where: { id: recordId, organizationId, removedAt: null }, select: { ...fields, organizationRoleAssignments: { where: { revokedAt: null }, select: { role: { select: { labelFr: true, labelEn: true } } } } } });
    if (!member) return { record: null };
    const { modules } = await getEnterpriseModulesDataset(organizationId, await getOrganizationEntitlements(organizationId));
    const named = new Map(modules.filter((item) => item.canonicalCode && item.routeKind !== "ADMIN_SECTION" && item.routeKind !== "HIDDEN").map((item) => [item.canonicalCode!, viewer.locale === "en" ? item.labelEn || item.labelFr : item.labelFr]));
    const codes = [...named.keys()];
    const decisions = [];
    for (let from = 0; from < codes.length; from += 32) decisions.push(...await resolveEnterpriseModuleReadiness({ userId: member.userId, organizationId, moduleCodes: codes.slice(from, from + 32) }));
    return { record: {
      title: member.user.name, status: status(member.status),
      facts: [
        { label: "Email", value: member.user.email },
        { label: say("Rôle", "Role"), value: status(member.role) },
        { label: say("Poste", "Position"), value: member.positionTitle || "—" },
        { label: say("Rôles de l’entreprise", "Company roles"), value: member.organizationRoleAssignments.map(({ role }) => viewer.locale === "en" ? role.labelEn || role.labelFr : role.labelFr).join(", ") || "—" },
        { label: say("Arrivée", "Joined"), value: day(member.joinedAt) },
      ],
      rowsTitle: say("Ce que cette personne peut ouvrir", "What this person can open"),
      rows: decisions.map((decision) => ({
        title: named.get(decision.moduleCode) ?? decision.moduleCode,
        status: decision.canRead ? say("Ouvert", "Open") : say("Fermé", "Closed"),
        tone: decision.canRead ? "success" as const : "neutral" as const,
        meta: [decision.canRead ? (decision.canManage ? say("Consulte, modifie et gère", "Reads, changes and manages") : decision.canWrite ? say("Consulte et modifie", "Reads and changes") : say("Consulte", "Reads")) : DECISIONS[decision.code][viewer.locale === "en" ? 1 : 0]],
      })),
    } };
  }
  const contains = containing(search);
  const where: Prisma.OrganizationMemberWhereInput = { organizationId, removedAt: null, ...(contains ? { user: { OR: [{ name: contains }, { email: contains }] } } : {}) };
  const at = paging(await prisma.organizationMember.count({ where }), page);
  const rows = await prisma.organizationMember.findMany({ where, select: fields, orderBy: [{ user: { name: "asc" } }, { id: "asc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ id: row.id, title: row.user.name, status: status(row.status), meta: [row.user.email, status(row.role), row.positionTitle].filter((value): value is string => Boolean(value)) })) };
}

const ANSWERS: [number, Words][] = [
  [400, ["Saisie refusée", "Entry refused"]], [401, ["Session terminée", "Session ended"]], [402, ["Hors de l’offre", "Not in the offer"]], [403, ["Droit manquant", "Missing right"]],
  [404, ["Introuvable", "Not found"]], [409, ["Déjà modifié, ou contraire à une règle", "Already changed, or against a rule"]], [413, ["Fichier trop lourd", "File too large"]], [422, ["Saisie refusée", "Entry refused"]], [428, ["Identité à confirmer", "Identity to confirm"]], [429, ["Trop d’essais", "Too many attempts"]],
];
const SPACES: Record<string, Words> = {
  members: ["Collaborateurs", "Members"], modules: ["Modules", "Modules"], administration: ["Administration", "Administration"], retail: ["Commerce", "Retail"], "cash-sessions": ["Caisses", "Cash desks"],
  inventory: ["Stock", "Stock"], suppliers: ["Fournisseurs", "Suppliers"], procurement: ["Achats", "Purchases"], payments: ["Paiements", "Payments"], budgets: ["Budgets", "Budgets"], accounting: ["Comptabilité", "Accounting"],
  workflows: ["Automatisations", "Automations"], reports: ["Rapports", "Reports"], requests: ["Demandes", "Requests"], tasks: ["Tâches", "Tasks"], projects: ["Projets", "Projects"], sales: ["Ventes", "Sales"], crm: ["Clients", "Customers"],
};

/** What the platform refused in this company for thirty days: when, to whom, and why. Never what was typed. */
async function refusals({ organizationId, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, time } = writer(viewer);
  const index = viewer.locale === "en" ? 1 : 0;
  const where: Prisma.ApiLogWhereInput = { createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) }, statusCode: { gte: 400 }, metadata: { path: ["organizationId"], equals: organizationId } };
  const at = paging(await prisma.apiLog.count({ where }), page);
  const logs = await prisma.apiLog.findMany({ where, select: { path: true, statusCode: true, userId: true, createdAt: true, metadata: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  const people = await prisma.organizationMember.findMany({ where: { organizationId, userId: { in: logs.flatMap(({ userId }) => userId ?? []) } }, select: { userId: true, user: { select: { name: true } } } });
  const names = new Map(people.map((person) => [person.userId, person.user.name]));
  return { ...shown(at), rows: logs.map((log) => {
    // Only the family of the address: what follows can name a record.
    const family = log.path.match(/^\/api\/enterprise\/[^/]+\/([a-z-]+)/)?.[1] ?? "";
    const space = SPACES[family]?.[index] ?? say("Autre écran", "Another screen");
    const code = (log.metadata as { reasonCode?: unknown } | null)?.reasonCode;
    return {
      title: ANSWERS.find(([status]) => status === log.statusCode)?.[1][index] ?? say("Erreur de la plateforme", "Platform error"),
      meta: [space, names.get(log.userId ?? "") ?? say("Ancien membre", "Former member"), time(log.createdAt), typeof code === "string" && /^[A-Z_]{3,80}$/.test(code) ? code : ""].filter(Boolean),
    };
  }) };
}

async function invoices({ organizationId, recordId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day, money, number } = writer(viewer);
  const fields = { id: true, number: true, status: true, invoiceDate: true, dueDate: true, currencyCode: true, grandTotal: true, outstandingAmount: true } satisfies Prisma.EnterpriseSalesInvoiceSelect;
  if (recordId) {
    const row = await prisma.enterpriseSalesInvoice.findFirst({
      where: { id: recordId, organizationId },
      select: { ...fields, subtotal: true, discountTotal: true, taxTotal: true, amountPaid: true, amountCredited: true, issuedAt: true, approvedAt: true, postedAt: true, items: { select: { description: true, quantity: true, unitPrice: true, totalAmount: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: LINES } },
    });
    if (!row) return { record: null };
    const sum = (value: Parameters<typeof money>[0]) => money(value, row.currencyCode);
    return { record: {
      title: row.number, status: status(row.status),
      facts: [
        { label: "Date", value: day(row.invoiceDate) }, { label: say("Échéance", "Due"), value: day(row.dueDate) },
        { label: say("Validée", "Approved"), value: day(row.approvedAt) }, { label: say("Émise", "Issued"), value: day(row.issuedAt) }, { label: say("Comptabilisée", "Posted"), value: day(row.postedAt) },
        { label: say("Sous-total", "Subtotal"), value: sum(row.subtotal) }, { label: say("Remise", "Discount"), value: sum(row.discountTotal) }, { label: say("Taxes", "Taxes"), value: sum(row.taxTotal) },
        { label: "Total", value: sum(row.grandTotal) }, { label: say("Payé", "Paid"), value: sum(row.amountPaid) }, { label: say("Avoir", "Credited"), value: sum(row.amountCredited) }, { label: say("Reste à payer", "Left to pay"), value: sum(row.outstandingAmount) },
      ],
      rowsTitle: say("Lignes", "Lines"),
      rows: row.items.map((line) => ({ title: withoutNumbers(line.description), meta: [`${number(line.quantity)} × ${sum(line.unitPrice)}`, sum(line.totalAmount)] })),
    } };
  }
  const where: Prisma.EnterpriseSalesInvoiceWhereInput = { organizationId, number: containing(search) };
  const at = paging(await prisma.enterpriseSalesInvoice.count({ where }), page);
  const rows = await prisma.enterpriseSalesInvoice.findMany({ where, select: fields, orderBy: [{ invoiceDate: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ id: row.id, title: row.number, status: status(row.status), meta: [day(row.invoiceDate), money(row.grandTotal, row.currencyCode), say(`reste ${money(row.outstandingAmount, row.currencyCode)}`, `${money(row.outstandingAmount, row.currencyCode)} left`)] })) };
}

async function orders({ organizationId, recordId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day, money, number } = writer(viewer);
  const fields = { id: true, reference: true, status: true, currency: true, totalAmount: true, createdAt: true } satisfies Prisma.EnterpriseSalesOrderSelect;
  if (recordId) {
    const row = await prisma.enterpriseSalesOrder.findFirst({
      where: { id: recordId, organizationId },
      select: { ...fields, subtotalAmount: true, discountAmount: true, taxAmount: true, expectedFulfillmentAt: true, confirmedAt: true, fulfilledAt: true, closedAt: true, cancelledAt: true, items: { select: { description: true, quantityOrdered: true, quantityFulfilled: true, unitPrice: true, lineTotal: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: LINES } },
    });
    if (!row) return { record: null };
    const sum = (value: Parameters<typeof money>[0]) => money(value, row.currency);
    return { record: {
      title: row.reference, status: status(row.status),
      facts: [
        { label: say("Créée", "Created"), value: day(row.createdAt) }, { label: say("Confirmée", "Confirmed"), value: day(row.confirmedAt) }, { label: say("Livraison prévue", "Delivery expected"), value: day(row.expectedFulfillmentAt) },
        { label: say("Livrée", "Delivered"), value: day(row.fulfilledAt) }, { label: say("Annulée", "Cancelled"), value: day(row.cancelledAt) },
        { label: say("Sous-total", "Subtotal"), value: sum(row.subtotalAmount) }, { label: say("Remise", "Discount"), value: sum(row.discountAmount) }, { label: say("Taxes", "Taxes"), value: sum(row.taxAmount) }, { label: "Total", value: sum(row.totalAmount) },
      ],
      rowsTitle: say("Lignes", "Lines"),
      rows: row.items.map((line) => ({ title: withoutNumbers(line.description), meta: [say(`${number(line.quantityFulfilled)} livré sur ${number(line.quantityOrdered)}`, `${number(line.quantityFulfilled)} delivered of ${number(line.quantityOrdered)}`), sum(line.unitPrice), sum(line.lineTotal)] })),
    } };
  }
  const where: Prisma.EnterpriseSalesOrderWhereInput = { organizationId, reference: containing(search) };
  const at = paging(await prisma.enterpriseSalesOrder.count({ where }), page);
  const rows = await prisma.enterpriseSalesOrder.findMany({ where, select: fields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ id: row.id, title: row.reference, status: status(row.status), meta: [day(row.createdAt), money(row.totalAmount, row.currency)] })) };
}

async function quotes({ organizationId, recordId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day, money, number } = writer(viewer);
  const fields = { id: true, reference: true, status: true, currency: true, totalAmount: true, validUntil: true, createdAt: true } satisfies Prisma.EnterpriseQuoteSelect;
  if (recordId) {
    const row = await prisma.enterpriseQuote.findFirst({
      where: { id: recordId, organizationId },
      select: { ...fields, subtotalAmount: true, discountAmount: true, taxAmount: true, sentAt: true, acceptedAt: true, rejectedAt: true, convertedAt: true, items: { select: { description: true, quantity: true, unitPrice: true, lineTotal: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: LINES } },
    });
    if (!row) return { record: null };
    const sum = (value: Parameters<typeof money>[0]) => money(value, row.currency);
    return { record: {
      title: row.reference, status: status(row.status),
      facts: [
        { label: say("Créé", "Created"), value: day(row.createdAt) }, { label: say("Envoyé", "Sent"), value: day(row.sentAt) }, { label: say("Valable jusqu’au", "Valid until"), value: day(row.validUntil) },
        { label: say("Accepté", "Accepted"), value: day(row.acceptedAt) }, { label: say("Refusé", "Declined"), value: day(row.rejectedAt) }, { label: say("Devenu commande", "Turned into an order"), value: day(row.convertedAt) },
        { label: say("Sous-total", "Subtotal"), value: sum(row.subtotalAmount) }, { label: say("Remise", "Discount"), value: sum(row.discountAmount) }, { label: say("Taxes", "Taxes"), value: sum(row.taxAmount) }, { label: "Total", value: sum(row.totalAmount) },
      ],
      rowsTitle: say("Lignes", "Lines"),
      rows: row.items.map((line) => ({ title: withoutNumbers(line.description), meta: [`${number(line.quantity)} × ${sum(line.unitPrice)}`, sum(line.lineTotal)] })),
    } };
  }
  const where: Prisma.EnterpriseQuoteWhereInput = { organizationId, reference: containing(search) };
  const at = paging(await prisma.enterpriseQuote.count({ where }), page);
  const rows = await prisma.enterpriseQuote.findMany({ where, select: fields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ id: row.id, title: row.reference, status: status(row.status), meta: [day(row.createdAt), money(row.totalAmount, row.currency)] })) };
}

async function purchases({ organizationId, recordId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day, money, number } = writer(viewer);
  const fields = { id: true, reference: true, status: true, currency: true, totalAmount: true, createdAt: true } satisfies Prisma.EnterprisePurchaseSelect;
  if (recordId) {
    const row = await prisma.enterprisePurchase.findFirst({ where: { id: recordId, organizationId }, select: { ...fields, subtotalAmount: true, taxAmount: true, expectedAt: true, orderedAt: true, receivedAt: true, closedAt: true } });
    if (!row) return { record: null };
    const lines = await prisma.enterprisePurchaseItem.findMany({ where: { organizationId, purchaseId: row.id }, select: { description: true, quantity: true, unit: true, unitPrice: true, lineTotal: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: LINES });
    const sum = (value: Parameters<typeof money>[0]) => money(value, row.currency);
    return { record: {
      title: row.reference, status: status(row.status),
      facts: [
        { label: say("Créé", "Created"), value: day(row.createdAt) }, { label: say("Commandé", "Ordered"), value: day(row.orderedAt) }, { label: say("Attendu", "Expected"), value: day(row.expectedAt) }, { label: say("Reçu", "Received"), value: day(row.receivedAt) },
        { label: say("Sous-total", "Subtotal"), value: sum(row.subtotalAmount) }, { label: say("Taxes", "Taxes"), value: sum(row.taxAmount) }, { label: "Total", value: sum(row.totalAmount) },
      ],
      rowsTitle: say("Lignes", "Lines"),
      rows: lines.map((line) => ({ title: withoutNumbers(line.description), meta: [`${number(line.quantity)} ${line.unit} × ${sum(line.unitPrice)}`, sum(line.lineTotal)] })),
    } };
  }
  const where: Prisma.EnterprisePurchaseWhereInput = { organizationId, reference: containing(search) };
  const at = paging(await prisma.enterprisePurchase.count({ where }), page);
  const rows = await prisma.enterprisePurchase.findMany({ where, select: fields, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ id: row.id, title: row.reference, status: status(row.status), meta: [day(row.createdAt), money(row.totalAmount, row.currency)] })) };
}

async function items({ organizationId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, number } = writer(viewer);
  const contains = containing(search);
  const where: Prisma.EnterpriseInventoryItemWhereInput = { organizationId, archivedAt: null, ...(contains ? { catalogItem: { OR: [{ name: contains }, { code: contains }, { sku: contains }] } } : {}) };
  const at = paging(await prisma.enterpriseInventoryItem.count({ where }), page);
  const rows = await prisma.enterpriseInventoryItem.findMany({
    where, orderBy: [{ catalogItem: { name: "asc" } }, { id: "asc" }], skip: at.skip, take: PAGE,
    select: { id: true, status: true, minimumQuantity: true, catalogItem: { select: { name: true, code: true, unitOfMeasure: { select: { code: true } } } } },
  });
  const totals = await prisma.enterpriseInventoryBalance.groupBy({ by: ["inventoryItemId"], where: { organizationId, inventoryItemId: { in: rows.map(({ id }) => id) } }, _sum: { quantityOnHand: true, quantityReserved: true } });
  const held = new Map(totals.map((row) => [row.inventoryItemId, row._sum]));
  return { ...shown(at), searchable: true, rows: rows.map((row) => {
    const sum = held.get(row.id);
    const unit = row.catalogItem.unitOfMeasure.code;
    return { title: row.catalogItem.name, status: status(row.status), meta: [row.catalogItem.code, say(`${number(sum?.quantityOnHand ?? 0)} ${unit} en stock`, `${number(sum?.quantityOnHand ?? 0)} ${unit} in stock`), say(`${number(sum?.quantityReserved ?? 0)} réservé`, `${number(sum?.quantityReserved ?? 0)} reserved`), ...(row.minimumQuantity === null ? [] : [say(`seuil ${number(row.minimumQuantity)}`, `threshold ${number(row.minimumQuantity)}`)])] };
  }) };
}

async function warehouses({ organizationId, page, viewer }: Input): Promise<AssistanceReading> {
  const { status } = writer(viewer);
  const where = { organizationId, archivedAt: null };
  const at = paging(await prisma.enterpriseWarehouse.count({ where }), page);
  const rows = await prisma.enterpriseWarehouse.findMany({ where, select: { name: true, code: true, warehouseType: true, status: true, site: { select: { name: true } } }, orderBy: [{ name: "asc" }, { id: "asc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), rows: rows.map((row) => ({ title: row.name, status: status(row.status), meta: [row.code, row.site.name, status(row.warehouseType)] })) };
}

/** What is paid to an employee is a wage: these payments are neither shown nor counted. */
async function payments({ organizationId, search, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, day, money } = writer(viewer);
  const where: Prisma.EnterprisePaymentWhereInput = { organizationId, employeeId: null, payrollRunId: null, number: containing(search) };
  const at = paging(await prisma.enterprisePayment.count({ where }), page);
  const rows = await prisma.enterprisePayment.findMany({ where, select: { number: true, status: true, direction: true, paymentType: true, methodType: true, currencyCode: true, amount: true, unallocatedAmount: true, paymentDate: true }, orderBy: [{ paymentDate: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), searchable: true, rows: rows.map((row) => ({ title: row.number, status: status(row.status), meta: [day(row.paymentDate), status(row.direction), status(row.paymentType), status(row.methodType), money(row.amount, row.currencyCode), ...(Number(row.unallocatedAmount) ? [say(`${money(row.unallocatedAmount, row.currencyCode)} non affecté`, `${money(row.unallocatedAmount, row.currencyCode)} not allocated`)] : [])] })) };
}

async function cash({ organizationId, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, time, number } = writer(viewer);
  const where = { organizationId };
  const at = paging(await prisma.enterpriseCashSession.count({ where }), page);
  const rows = await prisma.enterpriseCashSession.findMany({ where, select: { number: true, status: true, openedAt: true, openingAmount: true, expectedClosingAmount: true, countedClosingAmount: true, discrepancyAmount: true }, orderBy: [{ openedAt: "desc" }, { id: "desc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), rows: rows.map((row) => ({ title: row.number, status: status(row.status), meta: [time(row.openedAt), say(`fond ${number(row.openingAmount)}`, `float ${number(row.openingAmount)}`), say(`attendu ${number(row.expectedClosingAmount)}`, `expected ${number(row.expectedClosingAmount)}`), say(`compté ${number(row.countedClosingAmount)}`, `counted ${number(row.countedClosingAmount)}`), say(`écart ${number(row.discrepancyAmount)}`, `gap ${number(row.discrepancyAmount)}`)] })) };
}

async function accounts({ organizationId, page, viewer }: Input): Promise<AssistanceReading> {
  const { say, status, money } = writer(viewer);
  const where = { organizationId, archivedAt: null };
  const at = paging(await prisma.enterpriseFinancialAccount.count({ where }), page);
  const rows = await prisma.enterpriseFinancialAccount.findMany({ where, select: { name: true, accountType: true, currencyCode: true, status: true, operationalBalance: true, reconciledBalance: true }, orderBy: [{ name: "asc" }, { id: "asc" }], skip: at.skip, take: PAGE });
  return { ...shown(at), rows: rows.map((row) => ({ title: withoutNumbers(row.name), status: status(row.status), meta: [status(row.accountType), say(`solde ${money(row.operationalBalance, row.currencyCode)}`, `balance ${money(row.operationalBalance, row.currencyCode)}`), say(`rapproché ${money(row.reconciledBalance, row.currencyCode)}`, `reconciled ${money(row.reconciledBalance, row.currencyCode)}`)] })) };
}
