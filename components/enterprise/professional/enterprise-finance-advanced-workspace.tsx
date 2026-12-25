"use client";

import { EnterpriseFinanceAssetsWorkspace } from "@/components/enterprise/professional/enterprise-finance-assets-workspace";
import { EnterpriseFinanceCloseWorkspace } from "@/components/enterprise/professional/enterprise-finance-close-workspace";
import { EnterpriseFinanceStatementsWorkspace } from "@/components/enterprise/professional/enterprise-finance-statements-workspace";
import { EnterpriseFinanceTaxWorkspace } from "@/components/enterprise/professional/enterprise-finance-tax-workspace";
import type { EnterpriseModuleDefinition } from "@/lib/enterprise/module-registry";

export type FinanceWorkspaceProps = {
  organizationId: string;
  organizationName: string;
  organizationLogoUrl?: string | null;
  definition: EnterpriseModuleDefinition;
  locale?: string | null;
  canCreate: boolean;
  canSubmit: boolean;
  canWrite: boolean;
  canApprove: boolean;
  canManage: boolean;
};

const SCREENS = {
  "FINANCE_TAX": EnterpriseFinanceTaxWorkspace,
  "FINANCE_CLOSE": EnterpriseFinanceCloseWorkspace,
  "FINANCE_STATEMENTS": EnterpriseFinanceStatementsWorkspace,
  "FINANCE_ASSETS": EnterpriseFinanceAssetsWorkspace,
};

/** Taxes, close, statements and assets: each one has its own screen, with its own steps. */
export function EnterpriseFinanceAdvancedWorkspace(props: FinanceWorkspaceProps) {
  const Screen = SCREENS[props.definition.code as keyof typeof SCREENS];
  return Screen ? <Screen {...props} /> : null;
}
