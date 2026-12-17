import "server-only";
import type { InvoiceStatus, PaymentStatus, Prisma } from "@prisma/client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleSection } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { translate } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";

export type BillingHistoryParams = { historyScope?: string; historyKind?: string; historyStatus?: string; historySearch?: string; historyFrom?: string; historyTo?: string; historyPage?: string; manualApproval?: string };
const invoiceStates: InvoiceStatus[] = ["DRAFT", "ISSUED", "PAID", "CANCELED"];
const paymentStates: PaymentStatus[] = ["PENDING", "ACCEPTED", "PAID", "FAILED", "CANCELED"];
const pageSize = 10;
function scalar(value: unknown) { return typeof value === "string" ? value : ""; }
function day(value: unknown) {
  const raw = scalar(value);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const parsed = new Date(raw + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === raw ? parsed : null;
}
function tone(status: string) {
  return status === "PAID" ? "success" : status === "FAILED" || status === "CANCELED" ? "danger" : status === "PENDING" ? "warning" : status === "ISSUED" || status === "ACCEPTED" ? "info" : "neutral";
}

export async function BillingHistory({ params, userId, organizationId, canManageOrganization, locale }: {
  params: BillingHistoryParams; userId: string; organizationId: string | null; canManageOrganization: boolean; locale?: string | null;
}) {
  const t = (key: string) => translate(locale, `billingWorkspace.${key}`);
  const intl = locale === "en" ? "en-US" : "fr-FR";
  const date = (value: Date) => new Intl.DateTimeFormat(intl, { dateStyle: "medium", timeZone: "UTC" }).format(value);
  const kind = params.historyKind === "payment" ? "payment" : "invoice";
  const organizationAllowed = Boolean(organizationId && (kind === "invoice" || canManageOrganization));
  const scope = organizationAllowed && params.historyScope !== "personal" ? "organization" : "personal";
  const q = scalar(params.historySearch).trim().slice(0, 100);
  const rawStatus = scalar(params.historyStatus);
  const allowed = kind === "invoice" ? invoiceStates : paymentStates;
  const status = (allowed as string[]).includes(rawStatus) ? rawStatus : "";
  const from = day(params.historyFrom);
  const to = day(params.historyTo);
  const invalidRange = Boolean((scalar(params.historyFrom) && !from) || (scalar(params.historyTo) && !to) || (from && to && from > to));
  const until = to ? new Date(to.getTime() + 86_400_000) : null;
  const period = { ...(from ? { gte: from } : {}), ...(until ? { lt: until } : {}) };
  const dateFilter = from || to ? period : undefined;
  const rawPage = Number(scalar(params.historyPage));
  const requestedPage = Number.isSafeInteger(rawPage) ? Math.max(1, Math.min(1000, rawPage)) : 1;
  const invoiceWhere: Prisma.InvoiceWhereInput = {
    ...(scope === "organization" ? { organizationId, category: "ORGANIZATION_SUBSCRIPTION", ...(canManageOrganization ? {} : { userId }) } : { organizationId: null, userId, category: "PERSONAL_SUBSCRIPTION" }),
    ...(status && kind === "invoice" ? { status: status as InvoiceStatus } : {}),
    ...(dateFilter ? { issuedAt: dateFilter } : {}),
    ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { planName: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const paymentWhere: Prisma.PaymentWhereInput = {
    ...(scope === "organization" ? { organizationId } : { organizationId: null, userId }),
    ...(status && kind === "payment" ? { status: status as PaymentStatus } : {}),
    ...(dateFilter ? { createdAt: dateFilter } : {}),
    ...(q ? { OR: [{ reference: { contains: q, mode: "insensitive" } }, { providerReference: { contains: q, mode: "insensitive" } }] } : {}),
  };
  const groups = invalidRange ? [] : kind === "invoice"
    ? await prisma.invoice.groupBy({ by: ["currency", "status"], where: invoiceWhere, _count: { _all: true }, _sum: { amount: true } })
    : await prisma.payment.groupBy({ by: ["currency", "status"], where: paymentWhere, _count: { _all: true }, _sum: { amount: true } });
  const count = groups.reduce((sum, row) => sum + row._count._all, 0);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(requestedPage, pages);
  const skip = (page - 1) * pageSize;
  const invoices = !invalidRange && kind === "invoice" ? await prisma.invoice.findMany({
    where: invoiceWhere, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], skip, take: pageSize,
    select: { id: true, number: true, planName: true, amount: true, currency: true, status: true, issuedAt: true, dueAt: true },
  }) : [];
  const payments = !invalidRange && kind === "payment" ? await prisma.payment.findMany({
    where: paymentWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip, take: pageSize,
    select: { id: true, reference: true, providerReference: true, provider: true, amount: true, currency: true, status: true, createdAt: true, paidAt: true },
  }) : [];
  // Decimal stays exact in the display; currencies and statuses are never added together.
  const amount = (value: { toFixed: (digits: number) => string }, currency: string) => `${value.toFixed(2)} ${currency}`;
  const url = (next: number) => {
    const search = new URLSearchParams({ historyScope: scope, historyKind: kind, historyStatus: status, historySearch: q, historyFrom: from?.toISOString().slice(0, 10) ?? "", historyTo: to?.toISOString().slice(0, 10) ?? "", historyPage: String(next) });
    if (typeof params.manualApproval === "string") search.set("manualApproval", params.manualApproval);
    return `/billing?${search}#billing-history`;
  };
  const controlClass = "min-h-11 w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-surface px-2 text-sm text-dtsc-ink";
  return (
    <ModuleSection id="billing-history" presentation="inline" density="compact" title={t("history")} description={t("historyDateNote")} className="rounded-none border-x-0 border-t-0 bg-transparent px-0">
      <form action="/billing#billing-history" method="get" className="grid min-w-0 gap-3 sm:grid-cols-2">
        {typeof params.manualApproval === "string" ? <input type="hidden" name="manualApproval" value={params.manualApproval} /> : null}
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historyKind")}<select className={controlClass} name="historyKind" defaultValue={kind}><option value="invoice">{t("invoiceCount")}</option><option value="payment">{t("payments")}</option></select></label>
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historyScope")}<select className={controlClass} name="historyScope" defaultValue={scope}><option value="personal">{t("personal")}</option>{organizationId ? <option value="organization">{t("organizationPlans")}</option> : null}</select></label>
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historySearch")}<input className={controlClass} name="historySearch" type="search" maxLength={100} defaultValue={q} /></label>
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historyStatus")}<select className={controlClass} name="historyStatus" defaultValue={status}><option value="">{t("allStatuses")}</option>{Array.from(new Set([...invoiceStates, ...paymentStates])).map(s => <option key={s} value={s}>{t("status_" + s)}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historyFrom")}<input className={controlClass} name="historyFrom" type="date" defaultValue={from?.toISOString().slice(0, 10) ?? ""} /></label>
        <label className="grid min-w-0 gap-1 text-xs text-dtsc-muted">{t("historyTo")}<input className={controlClass} name="historyTo" type="date" defaultValue={to?.toISOString().slice(0, 10) ?? ""} /></label>
        <div data-responsive-actions className="flex min-w-0 flex-wrap gap-2 sm:col-span-2"><Button type="submit">{t("applyFilters")}</Button><Button asChild variant="outline"><Link href={`/billing?historyScope=${scope}&historyKind=${kind}#billing-history`}>{t("resetFilters")}</Link></Button></div>
      </form>
      {params.historyScope === "organization" && !organizationAllowed ? <p role="status" className="mt-2 text-sm text-dtsc-muted">{t("historyScopeUnavailable")}</p> : null}
      {rawStatus && !status ? <p role="status" className="mt-2 text-sm text-dtsc-muted">{t("historyStatusUnavailable")}</p> : null}
      {invalidRange ? <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-300">{t("invalidRange")}</p> : <>
        <p className="my-3 text-sm font-semibold text-dtsc-ink">{t("filteredCount")} : {count.toLocaleString(intl)}</p>
        {groups.length ? <div className="mb-3 min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
          {groups.map(row => <div key={row.currency + ":" + row.status} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2 text-sm"><StatusBadge tone={tone(row.status)}>{t("status_" + row.status)}</StatusBadge><span className="tabular-nums text-dtsc-muted">{row._count._all.toLocaleString(intl)}</span><span className="font-semibold tabular-nums text-dtsc-ink">{row._sum.amount ? amount(row._sum.amount, row.currency) : "—"}</span></div>)}
          <p className="py-2 text-xs text-dtsc-muted">{t("subtotalNote")}</p>
        </div> : null}
        {invoices.length || payments.length ? <BusinessList ariaLabel={t("history")}>
          {invoices.map(row => <BusinessListItem key={row.id} title={row.number} description={`${row.planName} · ${amount(row.amount, row.currency)}`} meta={`${date(row.issuedAt)}${row.dueAt ? " · " + t("expiry") + " " + date(row.dueAt) : ""}`} status={<StatusBadge tone={tone(row.status)}>{t("status_" + row.status)}</StatusBadge>} actions={<Button asChild variant="outline" size="sm"><Link href={`/api/invoices/${row.id}/pdf`} target="_blank" rel="noreferrer">{t("openInvoice")}</Link></Button>} />)}
          {payments.map(row => <BusinessListItem key={row.id} title={row.reference} description={`${amount(row.amount, row.currency)} · ${row.provider}`} meta={`${date(row.createdAt)}${row.paidAt ? " · " + t("status_PAID") + " " + date(row.paidAt) : ""}${row.providerReference ? " · " + row.providerReference : ""}`} status={<StatusBadge tone={tone(row.status)}>{t("status_" + row.status)}</StatusBadge>} />)}
        </BusinessList> : <EmptyState compact title={t("noHistory")} />}
        {pages > 1 ? <nav aria-label={t("historyPagination")} className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
          {page > 1 ? <Button asChild variant="outline"><Link href={url(page - 1)}>{t("previous")}</Link></Button> : null}
          <span className="text-sm text-dtsc-muted">{page} / {pages}</span>
          {page < Math.min(pages, 1000) ? <Button asChild variant="outline"><Link href={url(page + 1)}>{t("next")}</Link></Button> : null}
          {pages > 1000 ? <p className="text-xs text-dtsc-muted">{t("refineHistory")}</p> : null}
        </nav> : null}
      </>}
    </ModuleSection>
  );
}
