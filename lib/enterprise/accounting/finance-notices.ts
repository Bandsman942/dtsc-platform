import type { Prisma } from "@prisma/client";
import { enterpriseApprovalTargetDeepLink } from "@/lib/enterprise/approval-targets";
import { deterministicNotificationId } from "@/lib/notifications";
import { enqueueWebPushNotification } from "@/lib/push/queue";

type Subject = { fr: string; en: string; feminine?: boolean; number: (tx: Prisma.TransactionClient, organizationId: string, id: string) => Promise<string | null | undefined> };

/** What each decision bears on, in the words of its screen. */
const SUBJECTS: Record<string, Subject> = {
  EnterpriseAccountTransfer: { fr: "Transfert", en: "Transfer", number: async (tx, organizationId, id) => (await tx.enterpriseAccountTransfer.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterpriseFundingOperation: { fr: "Entrée de fonds", en: "Funding", feminine: true, number: async (tx, organizationId, id) => (await tx.enterpriseFundingOperation.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterpriseJournalEntry: { fr: "Écriture", en: "Journal entry", feminine: true, number: async (tx, organizationId, id) => (await tx.enterpriseJournalEntry.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterprisePayment: { fr: "Paiement", en: "Payment", number: async (tx, organizationId, id) => (await tx.enterprisePayment.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterpriseSupplierInvoiceReview: { fr: "Facture fournisseur", en: "Supplier invoice", feminine: true, number: supplierInvoiceNumber },
  EnterpriseSupplierInvoiceApproval: { fr: "Facture fournisseur", en: "Supplier invoice", feminine: true, number: supplierInvoiceNumber },
  EnterpriseFinancialClose: { fr: "Clôture", en: "Financial close", feminine: true, number: async (tx, organizationId, id) => (await tx.enterpriseFinancialClose.findFirst({ where: { id, organizationId }, select: { fiscalPeriod: { select: { code: true } } } }))?.fiscalPeriod.code },
  EnterpriseCashSession: { fr: "Clôture de caisse", en: "Cash closing", feminine: true, number: async (tx, organizationId, id) => (await tx.enterpriseCashSession.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterpriseReconciliationSession: { fr: "Rapprochement", en: "Reconciliation", number: async (tx, organizationId, id) => (await tx.enterpriseReconciliationSession.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterprisePeriodicAccountingTemplate: { fr: "Modèle périodique", en: "Periodic template", number: async (tx, organizationId, id) => (await tx.enterprisePeriodicAccountingTemplate.findFirst({ where: { id, organizationId }, select: { code: true } }))?.code },
  EnterpriseTaxRule: { fr: "Règle fiscale", en: "Tax rule", feminine: true, number: async (tx, organizationId, id) => (await tx.enterpriseTaxRule.findFirst({ where: { id, organizationId }, select: { taxCode: { select: { code: true } } } }))?.taxCode.code },
  // Its number only: an amount or a term of a contract of employment never leaves its record.
  EnterpriseEmploymentContract: { fr: "Contrat de travail", en: "Employment contract", number: async (tx, organizationId, id) => (await tx.enterpriseEmploymentContract.findFirst({ where: { id, organizationId }, select: { reference: true } }))?.reference },
  EnterpriseOpeningBalanceApproval: { fr: "Soldes d’ouverture", en: "Opening balances", number: async () => null },
  EnterpriseSalesCreditNoteApproval: { fr: "Avoir client", en: "Customer credit note", number: async (tx, organizationId, id) => (await tx.enterpriseSalesCreditNote.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
  EnterpriseSupplierCreditNoteApproval: { fr: "Avoir fournisseur", en: "Supplier credit note", number: async (tx, organizationId, id) => (await tx.enterpriseSupplierCreditNote.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number },
};

async function supplierInvoiceNumber(tx: Prisma.TransactionClient, organizationId: string, id: string) {
  return (await tx.enterpriseSupplierInvoice.findFirst({ where: { id, organizationId }, select: { number: true } }))?.number;
}

/** A customer invoice tells its author from its own routes, which know the point of sale it comes from. */
export const financeRefusalIsTold = (targetEntityType: string) => targetEntityType in SUBJECTS;

/** Two records are decided in their own screen, without a request for approval. */
const OWN_SCREENS: Record<string, (id: string) => string> = {
  EnterprisePeriodicAccountingTemplate: (id) => `/enterprise-modules/FINANCE_ACCOUNTING/periodic-accounting?template=${encodeURIComponent(id)}`,
  EnterpriseTaxRule: (id) => `/enterprise-modules/FINANCE_TAX?tab=rules&rule=${encodeURIComponent(id)}`,
};

/** `approvalId`: the decision this notice tells, so that it is told once. */
type Notice = { organizationId: string; approvalId: string; targetEntityType: string; targetEntityId: string; recipientUserId: string };

async function send(tx: Prisma.TransactionClient, notice: Notice, kind: "decide" | "refused", reason?: string | null) {
  const subject = SUBJECTS[notice.targetEntityType];
  if (!subject) return null;
  const [number, recipient] = await Promise.all([
    subject.number(tx, notice.organizationId, notice.targetEntityId),
    tx.user.findUnique({ where: { id: notice.recipientUserId }, select: { locale: true } }),
  ]);
  const en = recipient?.locale === "en";
  const name = [en ? subject.en : subject.fr, number].filter(Boolean).join(" ");
  const id = deterministicNotificationId(`finance-${kind}:${notice.approvalId}`);
  const notification = await tx.notification.create({
    data: {
      // One decision, one notice: the same approval can never tell the same person twice.
      id,
      userId: notice.recipientUserId,
      organizationId: notice.organizationId,
      type: "ENTERPRISE_APPROVAL",
      title: kind === "decide" ? (en ? `${name} to approve` : `${name} à valider`) : en ? `${name} rejected` : `${name} : ${subject.feminine ? "refusée" : "refusé"}`,
      body: kind === "decide"
        ? (en ? "It waits for your decision." : "Votre décision est attendue.")
        : reason?.trim() || (en ? "Open the record to read the decision." : "Ouvrez la fiche pour lire la décision."),
      targetUrl: OWN_SCREENS[notice.targetEntityType]?.(notice.targetEntityId) ?? enterpriseApprovalTargetDeepLink(notice.targetEntityType, notice.targetEntityId, notice.approvalId),
    },
  });
  await enqueueWebPushNotification(tx, { notificationId: notification.id, organizationId: notice.organizationId });
  return notification.id;
}

/** The person a decision was given to, told in the transaction that gives it. */
export const tellFinanceApprover = (tx: Prisma.TransactionClient, notice: Notice) => send(tx, notice, "decide");

/** The author of a refused record, with the reason, wherever the decision was taken from. */
export async function tellFinanceAuthor(tx: Prisma.TransactionClient, notice: Notice & { actorUserId: string; reason?: string | null }) {
  if (notice.recipientUserId === notice.actorUserId) return null;
  return send(tx, notice, "refused", notice.reason);
}
