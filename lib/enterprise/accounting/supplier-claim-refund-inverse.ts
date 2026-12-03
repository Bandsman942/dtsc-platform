import { Prisma } from "@prisma/client";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { getPostingPeriod } from "@/lib/enterprise/accounting/periods";
import { formatEnterpriseBusinessDate, getEnterpriseBusinessContext } from "@/lib/enterprise/business-context";
import { isValidEnterpriseActivityCivilDate } from "@/lib/enterprise/enterprise-activity-civil-date";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";
import {
  assertSupplierClaimRefundAssignedApprovalTx,
  lockSupplierClaimRefundTx,
  proveSupplierClaimRefundInverseSourceTx,
  readSupplierClaimRefundEvidenceTx,
  SUPPLIER_RETURN_REFUND_TYPE,
} from "@/lib/enterprise/accounting/supplier-return-claim-refunds";

const conflict = (): never => {
  throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_EVIDENCE_REQUIRED", 409);
};

export type SupplierClaimRefundInverseInput = {
  paymentId: string;
  revision: number;
  reason: string;
  accountingDate: string;
};

/**
 * Locked, read-only preparation for a correction of an erroneous bank refund.
 * NOT an authorization, NOT a withdrawal from the bank, and NOT a public API.
 * The future caller must enforce Finance Payments manage entitlement and
 * membership before entering one serializable mutation transaction. The proof
 * must never be reused outside that transaction.
 */
export async function prepareSupplierClaimRefundInverseTx(
  tx: Prisma.TransactionClient,
  organizationId: string,
  actorUserId: string,
  input: SupplierClaimRefundInverseInput,
) {
  if (!organizationId || !actorUserId || !input.paymentId ||
      !Number.isInteger(input.revision) || input.revision < 1 ||
      !isValidEnterpriseActivityCivilDate(input.accountingDate) ||
      input.reason.trim().length < 8 || input.reason.length > 500) return conflict();
  const accountingDate = new Date(input.accountingDate + "T00:00:00.000Z");
  const business = await getEnterpriseBusinessContext(tx, organizationId);
  if (input.accountingDate > formatEnterpriseBusinessDate(new Date(), business.timezone)) return conflict();

  // Same ordering as canonical payment confirmation: payment -> claim -> bank.
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "EnterprisePayment"
    WHERE id = ${input.paymentId} AND "organizationId" = ${organizationId} FOR UPDATE`);
  const payment = await tx.enterprisePayment.findFirst({
    where: { organizationId, id: input.paymentId },
  });
  if (!payment) throw new EnterpriseAccountingError("PAYMENT_NOT_FOUND", 404);
  if (payment.organizationId !== organizationId || payment.paymentType !== SUPPLIER_RETURN_REFUND_TYPE ||
      payment.status !== "CONFIRMED" || payment.revision !== input.revision ||
      !payment.supplierReturnClaimId || !payment.financialAccountId || !payment.reference?.trim() ||
      !payment.idempotencyKey || payment.cashSessionId || payment.employeeId || payment.payrollRunId ||
      payment.expenseId || payment.paymentMethodId || payment.currencyCode !== business.functionalCurrencyCode ||
      payment.paymentDate > accountingDate) return conflict();

  await lockSupplierClaimRefundTx(tx, organizationId, payment.supplierReturnClaimId);
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "EnterpriseFinancialAccount"
    WHERE id = ${payment.financialAccountId} AND "organizationId" = ${organizationId} FOR UPDATE`);
  await assertSupplierClaimRefundAssignedApprovalTx(tx, organizationId, payment);
  const evidence = await readSupplierClaimRefundEvidenceTx(tx, organizationId, payment.supplierReturnClaimId);
  const source = await proveSupplierClaimRefundInverseSourceTx(tx, organizationId, actorUserId,
    payment, evidence.claim, evidence.invoice);
  const { bank, movement, entry } = source;
  if (bank.organizationId !== organizationId || bank.id !== payment.financialAccountId ||
      bank.accountType !== "BANK" || bank.status !== "ACTIVE" || bank.archivedAt ||
      bank.currencyCode !== payment.currencyCode || !bank.operationalBalance.isFinite() ||
      (bank.siteId && bank.siteId !== evidence.siteId) ||
      movement.organizationId !== organizationId || movement.paymentId !== payment.id ||
      movement.reconciliationStatus !== "UNRECONCILED" || movement.createdByUserId !== payment.confirmedByUserId ||
      movement.reference !== payment.reference ||
      entry.organizationId !== organizationId || entry.sourceEntityType !== "EnterprisePayment" ||
      entry.sourceEntityId !== payment.id || entry.postedByUserId !== payment.confirmedByUserId ||
      entry.lines.some(line => line.organizationId !== organizationId ||
        line.projectId || line.departmentId || line.siteId || line.assetId || line.inventoryItemId || line.analyticReference))
    return conflict();
  const scope = await retailFinanceReadSiteScope(organizationId, actorUserId, "COLLECT_PAYMENT", tx);
  if (scope !== null && (!evidence.siteId || !scope.includes(evidence.siteId) ||
      !bank.siteId || !scope.includes(bank.siteId)))
    throw new EnterpriseAccountingError("SUPPLIER_RETURN_REFUND_ACCESS_FORBIDDEN", 403);
  const period = await getPostingPeriod(tx, organizationId, accountingDate);
  if (period.status !== "OPEN" || !evidence.claim.settlementClaimAmount ||
      evidence.refunded.lt(payment.amount)) return conflict();

  // Release only the exact original receipt, preserving other settlements and
  // reservations. There is no independently persisted supplier claim balance.
  const remainingAfter = evidence.remaining.plus(payment.amount);
  const availableAfter = evidence.available.plus(payment.amount);
  const refundedAfter = evidence.refunded.minus(payment.amount);
  if (remainingAfter.gt(evidence.claim.settlementClaimAmount) || availableAfter.lt(0) ||
      !remainingAfter.minus(evidence.reserved).equals(availableAfter) ||
      !evidence.claim.settlementClaimAmount.minus(refundedAfter).minus(evidence.compensated).equals(remainingAfter))
    return conflict();
  return { payment, evidence, source, accountingDate, periodId: period.id,
    remainingAfter, availableAfter, refundedAfter,
    bankOperationalBalanceAfter: bank.operationalBalance.minus(payment.amount) };
}
