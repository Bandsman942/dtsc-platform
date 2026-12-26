/** Central, intentionally narrow policy for payment state transitions. */
export const PAYMENT_STEP_UP_ACTIONS = ["APPROVE", "CONFIRM", "RECONCILE", "REVERSE", "REVERSE_SUPPLIER_REFUND"] as const;
export function requiresPaymentStepUp(action: string): boolean {
  return PAYMENT_STEP_UP_ACTIONS.some(candidate => candidate === action);
}

/**
 * A decision keeps its identity check wherever it is taken from. The screens of payroll, transfers and cash ask for it;
 * the queue of Validations used to let the same decision through without it (#1431).
 */
export function requiresApprovalStepUp(targetEntityType: string, action: string): boolean {
  if (action !== "APPROVE" && action !== "REJECT") return false;
  if (targetEntityType === "EnterprisePayrollRun" || targetEntityType === "EnterpriseCashSession") return true;
  return targetEntityType === "EnterpriseAccountTransfer" && requiresPaymentStepUp(action);
}
