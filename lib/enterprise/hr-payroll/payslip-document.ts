import type { Prisma } from "@prisma/client";
import type { ProfessionalReportExportModel } from "@/lib/reporting/professional-export";
import { renderProfessionalPdfBytes } from "@/lib/reporting/professional-pdf-v2";
import { prisma } from "@/lib/prisma";

const select = {
  id: true, payslipNumber: true, generatedAt: true, currency: true,
  grossAmount: true, deductionAmount: true, netAmount: true,
  payrollItem: { select: {
    baseGrossAmount: true, bonusAmount: true, bonusReason: true, deductionAmount: true, deductionReason: true,
    employee: { select: { id: true, displayName: true, employeeNumber: true } },
    payrollRun: { select: { reference: true, approvedAt: true, payrollPeriod: { select: { name: true, periodStart: true, periodEnd: true, payDate: true } } } },
  } },
} satisfies Prisma.EnterprisePayslipSelect;

/** A payslip exists once its payroll is approved. `where` says whose it may be: the route decides, the document never widens it. */
export function findPayslip(organizationId: string, payslipId: string, where: Prisma.EnterprisePayrollItemWhereInput) {
  return prisma.enterprisePayslip.findFirst({
    where: { id: payslipId, organizationId, status: "GENERATED", payrollItem: { is: { AND: [{ organizationId, payrollRun: { is: { organizationId, status: "APPROVED", archivedAt: null } } }, where] } } },
    select,
  });
}
type Payslip = NonNullable<Awaited<ReturnType<typeof findPayslip>>>;

/** The payslip as its employer issues it: the name of the company first, and the reason of each bonus or deduction beside its amount. */
export async function payslipPdf(organizationId: string, payslip: Payslip, lang: string | null) {
  const en = lang === "en";
  const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  const { payrollItem } = payslip;
  const period = payrollItem.payrollRun.payrollPeriod;
  const money = (amount: { toString(): string }) => `${amount.toString()} ${payslip.currency}`;
  const date = (day: Date | null) => day ? new Intl.DateTimeFormat(en ? "en-GB" : "fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" }).format(day) : "—";
  const because = (label: string, reason: string | null) => reason ? `${label} (${reason})` : label;
  const model: ProfessionalReportExportModel = {
    title: en ? "Payslip" : "Bulletin de paie",
    subtitle: `${payrollItem.employee.displayName} · ${payrollItem.employee.employeeNumber} · ${payslip.payslipNumber}`,
    organizationName: organization?.name || "",
    generatedLabel: `${en ? "Generated" : "Généré"} : ${date(payslip.generatedAt)}`,
    filenameBase: `payslip-${payslip.payslipNumber}`,
    accentHex: "#075985",
    filters: [
      { label: en ? "Period" : "Période", value: `${date(period.periodStart)} - ${date(period.periodEnd)}` },
      { label: en ? "Payroll approval" : "Approbation paie", value: date(payrollItem.payrollRun.approvedAt) },
    ],
    kpis: [
      { label: en ? "Gross" : "Brut", value: money(payslip.grossAmount) },
      { label: en ? "Deductions" : "Retenues", value: money(payslip.deductionAmount) },
      { label: en ? "Net payable" : "Net à payer", value: money(payslip.netAmount) },
      { label: en ? "Scheduled payday" : "Date prévue de paie", value: date(period.payDate) },
    ],
    columns: [{ key: "item", label: en ? "Component" : "Rubrique" }, { key: "amount", label: en ? "Amount" : "Montant" }],
    rows: [
      { item: en ? "Contractual base" : "Base contractuelle", amount: money(payrollItem.baseGrossAmount) },
      { item: because(en ? "Bonuses" : "Primes", payrollItem.bonusReason), amount: money(payrollItem.bonusAmount) },
      { item: en ? "Gross" : "Brut", amount: money(payslip.grossAmount) },
      { item: because(en ? "Deductions" : "Retenues", payrollItem.deductionReason), amount: money(payrollItem.deductionAmount) },
      { item: en ? "Net payable" : "Net à payer", amount: money(payslip.netAmount) },
    ],
    chart: [],
    insights: [{ title: en ? "Important" : "Information importante", body: en
      ? "Approved payroll is not evidence that a financial payment has been executed."
      : "Une paie approuvée ne constitue pas une preuve de décaissement financier." }],
  };
  const pdf = renderProfessionalPdfBytes(model);
  const buffer = new ArrayBuffer(pdf.byteLength);
  new Uint8Array(buffer).set(pdf);
  const safeName = payslip.payslipNumber.replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
  return new Response(buffer, { status: 200, headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="payslip-${safeName}.pdf"`,
    "Cache-Control": "private, no-store, max-age=0",
    "X-Content-Type-Options": "nosniff",
  } });
}
