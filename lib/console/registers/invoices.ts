import { InvoiceStatus, type Prisma } from "@prisma/client";
import { requireAdminBlockAccess, requireConsoleCapability } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { consoleInterval } from "@/lib/console/console-filters";
import { buildConsolePagination, normalizeConsoleSearch, parseConsolePagination } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const block = await requireAdminBlockAccess("hrCfo");
  if (block.response) return block.response;
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.HR_CFO_INVOICES_READ);
  if (access.response) return access.response;
  const params = new URL(req.url).searchParams;
  const { page, take } = parseConsolePagination({ page: params.get("page"), pageSize: 12 });
  const status = Object.values(InvoiceStatus).find(value => value === params.get("status"));
  const search = normalizeConsoleSearch(params.get("search"));
  const term = { contains: search, mode: "insensitive" as const };
  const day = (name: string, time: string) => params.get(name) ? params.get(name) + "T" + time + "+01:00" : undefined;
  const where: Prisma.InvoiceWhereInput = {
    category: "HR_CFO_TRANSACTION",
    issuedAt: consoleInterval(day("start","00:00:00"), day("end","23:59:59.999")),
    ...(search ? { OR: [
      { id: term }, { number: term }, { planName: term }, { currency: term },
      { user: { OR: [{ email: term }, { name: term }] } },
      { hrcfoTransaction: { OR: [{ id: term }, { title: term }] } },
      ...(/^\d{1,8}([.,]\d{1,2})?$/.test(search) ? [{ amount: search.replace(",",".") }] : []),
    ] } : {}),
  };
  const groups = await prisma.invoice.groupBy({ by: ["status"], where, _count: true });
  const counts = Object.fromEntries(groups.map(group => [group.status, group._count]));
  const total = groups.reduce((sum, group) => sum + group._count, 0);
  const pagination = buildConsolePagination(status ? counts[status] || 0 : total, page, take);
  const invoices = await prisma.invoice.findMany({
    where: { ...where, status }, orderBy: [{ issuedAt: "desc" }, { id: "desc" }], take, skip: (pagination.page - 1) * take,
    select: { id: true, number: true, planName: true, currency: true, status: true, amount: true, issuedAt: true,
      user: { select: { name: true, email: true } }, hrcfoTransaction: { select: { id: true, title: true } } },
  });
  return Response.json({ pagination, counts, total, invoices: invoices.map(({ user, hrcfoTransaction, amount, ...item }) => ({
    ...item, amount: Number(amount), beneficiary: user.name || user.email,
    transactionReference: hrcfoTransaction?.title || hrcfoTransaction?.id || null,
  })) });
}
