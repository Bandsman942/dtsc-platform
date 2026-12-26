import { consolePaymentWhere } from "@/lib/console/console-filters";
import { consolePaymentItem, paymentInclude } from "@/lib/console/console-payments";
import { PaymentStatus } from "@prisma/client";
import { requireConsoleCapability } from "@/lib/admin-api";
import { writeAuditLog } from "@/lib/audit";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";
import { CONSOLE_EXPORT_MAX_ROWS, createCsvResponse, parseExportPeriod } from "@/lib/console/console-export";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request) {
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.AUDIT_EXPORT);
  if (access.response) return access.response;
  const readAccess = await requireConsoleCapability(CONSOLE_CAPABILITIES.SUBSCRIPTIONS_READ);
  if (readAccess.response) return readAccess.response;
  const url = new URL(req.url);
  const filters = Object.fromEntries(url.searchParams);
  const period = url.searchParams.has("start") || url.searchParams.has("end") ? parseExportPeriod(url) : undefined;
  if (period === null) return Response.json({ error: "Invalid period", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  const statusRaw = url.searchParams.get("status");
  const status = statusRaw && Object.values(PaymentStatus).includes(statusRaw as PaymentStatus) ? statusRaw as PaymentStatus : undefined;
  const payments = await prisma.payment.findMany({
    where: { ...consolePaymentWhere({ ...filters, paymentStatus: status }), ...(period ? { createdAt: { gte: period.start, lte: period.end } } : {}) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    include: paymentInclude,
    take: CONSOLE_EXPORT_MAX_ROWS + 1,
  });
  await writeAuditLog({ userId: access.session.userId, action: "CONSOLE_PAYMENTS_EXPORTED", entity: "Payment", reasonCode: access.reasonCode, riskLevel: "HIGH", request: req, metadata: { start: period?.start.toISOString() || filters.from, end: period?.end.toISOString() || filters.until, status: status || null, rows: payments.length, truncated: payments.length > CONSOLE_EXPORT_MAX_ROWS } });
  return createCsvResponse({
    filename: `dtsc-payments-${new Date().toISOString().slice(0, 10)}.csv`,
    headers: ["Date", "Reference", "Client", "Email", "Plan", "Montant", "Devise", "Statut", "Provider", "Entreprise"],
    rows: payments.map((payment) => {
      const item = consolePaymentItem(payment);
      return [payment.createdAt, item.reference, item.payerName, item.payerEmail, item.planName || "", item.amount, item.currency, item.status, item.provider, item.organization?.name || ""];
    }),
  });
}
