import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ensureDefaultSystemAccountingBaselineTx } from "@/lib/enterprise/accounting/chart-template-application-service";
import { assertEnterpriseCurrencyActiveTx, listEnterpriseCurrencies } from "@/lib/enterprise/accounting/currency-service";
import { EnterpriseAccountingError } from "@/lib/enterprise/accounting/errors";
import { assertActiveClientOrganization, publishFinanceEvent } from "@/lib/enterprise/accounting/helpers";
import { assertFunctionalCurrencyMutable } from "@/lib/enterprise/accounting/currency";
import {
  getEnterpriseFinanceReadiness,
  resolveEnterpriseFinanceReadiness,
  type ResolveFinanceReadinessOptions,
} from "@/lib/enterprise/accounting/finance-readiness-service";
import type { financeConfigurationSchema } from "@/lib/enterprise/accounting/schemas";
import type { z } from "zod";

type FinanceConfigurationInput = z.infer<typeof financeConfigurationSchema>;
type PostingReadinessRequirements = Pick<ResolveFinanceReadinessOptions, "requiredMappingKeys" | "requiredJournalTypes" | "asOf">;

// Global posting prerequisites are configuration invariants. Fiscal year/period
// availability is deliberately date-specific and is validated by getPostingPeriod()
// so a closed accounting date returns FINANCE_PERIOD_CLOSED rather than a generic
// configuration error. Retail preflight also calls getPostingPeriod before sale effects.
const POSTING_GLOBAL_BLOCKERS = new Set([
  "NGO_ACCOUNTING_FRAMEWORK_REQUIRED",
  "FUNCTIONAL_CURRENCY_REQUIRED",
  "CHART_REQUIRED",
  "ACTIVE_CHART_REQUIRED",
  "CHART_ACCOUNTS_REQUIRED",
  "TEMPLATE_LINEAGE_REQUIRED",
  "TEMPLATE_SEMANTIC_COVERAGE_REQUIRED",
  "ORGANIZATION_MAPPINGS_REQUIRED",
  "JOURNALS_REQUIRED",
]);

export async function getFinanceReadiness(organizationId: string) {
  const [readiness, configuredCurrencies] = await Promise.all([
    getEnterpriseFinanceReadiness(organizationId, { mode: "SETUP" }),
    listEnterpriseCurrencies(organizationId),
  ]);
  const currencyOptions = configuredCurrencies.map((currency) => ({
    code: currency.code,
    name: currency.name,
    symbol: currency.symbol,
    precision: currency.precision,
    configured: true,
  }));
  const knownCodes = new Set(currencyOptions.map((currency) => currency.code));
  for (const code of [readiness.configuration?.functionalCurrencyCode, readiness.configuration?.presentationCurrencyCode]) {
    if (code && !knownCodes.has(code)) currencyOptions.push({ code, name: code, symbol: null, precision: 2, configured: false });
  }
  currencyOptions.sort((left, right) => left.code.localeCompare(right.code));
  return {
    version: readiness.version,
    configuration: readiness.configuration,
    currencies: currencyOptions,
    chart: readiness.chart,
    diagnostics: readiness.diagnostics,
    blockers: readiness.blockers.map((diagnostic) => diagnostic.code),
    warnings: readiness.warnings.map((diagnostic) => diagnostic.code),
    status: readiness.ready ? "READY" : "INCOMPLETE",
    ready: readiness.ready,
  };
}

export async function assertFinanceReady(
  tx: Prisma.TransactionClient,
  organizationId: string,
  requirements: PostingReadinessRequirements = {},
) {
  const readiness = await resolveEnterpriseFinanceReadiness(tx, organizationId, {
    mode: "POSTING",
    ...requirements,
  });
  const globalBlockers = readiness.blockers.filter((diagnostic) => POSTING_GLOBAL_BLOCKERS.has(diagnostic.code));
  if (!readiness.configuration || globalBlockers.length > 0) {
    throw new EnterpriseAccountingError("FINANCE_CONFIGURATION_NOT_READY", 409, {
      blockers: globalBlockers.map((diagnostic) => diagnostic.code),
      missingMappings: readiness.missingMappings,
      missingJournalTypes: readiness.missingJournalTypes,
    });
  }
  return readiness.configuration;
}

export async function upsertFinanceConfiguration(
  organizationId: string,
  actorUserId: string,
  input: FinanceConfigurationInput,
) {
  return prisma.$transaction(async (tx) => {
    await assertActiveClientOrganization(tx, organizationId);
    const existing = await tx.enterpriseFinanceConfiguration.findUnique({ where: { organizationId } });
    if (!existing || existing.functionalCurrencyCode !== input.functionalCurrencyCode) {
      await assertEnterpriseCurrencyActiveTx(tx, organizationId, input.functionalCurrencyCode);
    }
    if (input.presentationCurrencyCode && (!existing || existing.presentationCurrencyCode !== input.presentationCurrencyCode)) {
      await assertEnterpriseCurrencyActiveTx(tx, organizationId, input.presentationCurrencyCode);
    }
    if (existing && existing.functionalCurrencyCode !== input.functionalCurrencyCode) {
      await assertFunctionalCurrencyMutable(tx, organizationId);
    }
    if (existing && input.revision && existing.revision !== input.revision) {
      throw new EnterpriseAccountingError("FINANCE_CONFIGURATION_REVISION_CONFLICT", 409, { currentRevision: existing.revision });
    }
    if(existing&&(existing.functionalCurrencyCode!==input.functionalCurrencyCode||
      existing.inventoryValuationMethod!==input.inventoryValuationMethod||
      existing.automaticPostingEnabled!==input.automaticPostingEnabled)){
      const {assertNoPendingHistoricalFxReconciliationTx}=await import("@/lib/enterprise/accounting/supplier-return-credit-reconciliation");
      await assertNoPendingHistoricalFxReconciliationTx(tx,organizationId);
    }
    const configuration = await tx.enterpriseFinanceConfiguration.upsert({
      where: { organizationId },
      update: {
        functionalCurrencyCode: input.functionalCurrencyCode,
        presentationCurrencyCode: input.presentationCurrencyCode || null,
        inventoryValuationMethod: input.inventoryValuationMethod,
        reconciliationTolerance: new Prisma.Decimal(input.reconciliationTolerance),
        numberingPolicyJson: input.numberingPolicyJson as Prisma.InputJsonValue | undefined,
        taxPolicyJson: input.taxPolicyJson as Prisma.InputJsonValue | undefined,
        defaultAccountsJson: input.defaultAccountsJson as Prisma.InputJsonValue | undefined,
        closePolicyJson: input.closePolicyJson as Prisma.InputJsonValue | undefined,
        approvalThresholdsJson: input.approvalThresholdsJson as Prisma.InputJsonValue | undefined,
        automaticPostingEnabled: input.automaticPostingEnabled,
        updatedByUserId: actorUserId,
        revision: { increment: 1 },
      },
      create: {
        organizationId,
        functionalCurrencyCode: input.functionalCurrencyCode,
        presentationCurrencyCode: input.presentationCurrencyCode || null,
        inventoryValuationMethod: input.inventoryValuationMethod,
        reconciliationTolerance: new Prisma.Decimal(input.reconciliationTolerance),
        numberingPolicyJson: input.numberingPolicyJson as Prisma.InputJsonValue | undefined,
        taxPolicyJson: input.taxPolicyJson as Prisma.InputJsonValue | undefined,
        defaultAccountsJson: input.defaultAccountsJson as Prisma.InputJsonValue | undefined,
        closePolicyJson: input.closePolicyJson as Prisma.InputJsonValue | undefined,
        approvalThresholdsJson: input.approvalThresholdsJson as Prisma.InputJsonValue | undefined,
        automaticPostingEnabled: input.automaticPostingEnabled,
        createdByUserId: actorUserId,
      },
    });

    // Finance setup is available below the Accounting commercial tier. Prepare
    // the immutable accounting substrate now so operational BUSINESS modules can
    // post continuously, while module entitlements still govern visibility.
    await ensureDefaultSystemAccountingBaselineTx(tx, organizationId, actorUserId);

    await publishFinanceEvent(tx, {
      organizationId,
      entityType: "EnterpriseFinanceConfiguration",
      entityId: configuration.id,
      eventType: existing ? "FINANCE_CONFIGURATION_UPDATED" : "FINANCE_CONFIGURATION_CREATED",
      summary: "Financial configuration saved",
      actorUserId,
      metadataJson: { functionalCurrencyCode: configuration.functionalCurrencyCode },
    });
    return configuration;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function refreshFinanceReadiness(organizationId: string, actorUserId: string) {
  const readiness = await getEnterpriseFinanceReadiness(organizationId, { mode: "POSTING" });
  if (!readiness.configuration) throw new EnterpriseAccountingError("FINANCE_CONFIGURATION_REQUIRED", 409);
  const nextStatus = readiness.ready ? "READY" : "INCOMPLETE";
  const shouldLockCurrency = readiness.ready && !readiness.configuration.lockedFunctionalCurrencyAt;
  if (readiness.configuration.readinessStatus === nextStatus && !shouldLockCurrency) return readiness.configuration;
  return prisma.enterpriseFinanceConfiguration.update({
    where: { organizationId },
    data: {
      readinessStatus: nextStatus,
      updatedByUserId: actorUserId,
      revision: { increment: 1 },
      ...(shouldLockCurrency ? { lockedFunctionalCurrencyAt: new Date() } : {}),
    },
  });
}
