import { z } from "zod";

export const privateResearchEndpoint = "/api/chat/v2?operation=research-private";
const retailFilter = z.strictObject({
  periodDays: z.number().int().min(1).max(366).optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).optional(),
  siteId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
});
const noFilters = z.strictObject({});
export const privateResearchStepSchema = z.discriminatedUnion("toolCode", [
  z.strictObject({ toolCode: z.literal("FINANCE_RECEIVABLES_READ"), filters: noFilters }),
  z.strictObject({ toolCode: z.literal("ERP_RETAIL_POS_READ"), filters: retailFilter }),
  z.strictObject({ toolCode: z.literal("ERP_MOBILE_MONEY_READ"), filters: retailFilter }),
  z.strictObject({ toolCode: z.literal("ERP_TELCO_READ"), filters: retailFilter }),
  z.strictObject({ toolCode: z.literal("ERP_RETAIL_CLOSE_READ"), filters: retailFilter }),
  z.strictObject({ toolCode: z.literal("ERP_HR_AGGREGATES_READ"), filters: noFilters }),
]);
export const privateResearchInput = z.strictObject({
  scope: z.literal("enterprise"),
  messageId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  privateOnly: z.literal(true),
  steps: z.array(privateResearchStepSchema).min(1).max(3).refine(steps => new Set(steps.map(step => step.toolCode)).size === steps.length),
});
export type PrivateResearchStep = z.infer<typeof privateResearchStepSchema>;
const money = z.string().regex(/^-?\d+(?:\.\d+)?$/).max(80).nullable();
const count = z.number().int().nonnegative();
const currency = z.string().regex(/^[A-Z]{3}$/);
const time = z.iso.datetime();
const group = <T extends z.ZodRawShape>(amounts: T) => z.object({ currencyCode: currency, _sum: z.object(amounts), _count: z.object({ _all: count }) });
const range = { periodStart: time, periodEnd: time, siteId: z.string().nullable(), currencyCode: currency.nullable() };
const schemas = {
  FINANCE_RECEIVABLES_READ: z.object({ scope: z.enum(["ORGANIZATION", "AUTHORIZED_CHECKOUT_SITES_ONLY"]), totals: z.array(group({ outstandingAmount: money })).max(100), provenance: z.object({ source: z.literal("EnterpriseReceivable"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), status: z.literal("OPEN"), positiveOutstandingOnly: z.literal(true) }) }),
  ERP_RETAIL_POS_READ: z.object({ ...range, timezone: z.string().nullable(), totalsByCurrency: z.array(group({ grandTotal: money })).max(100), provenance: z.object({ source: z.literal("RETAIL_POS_CLASSIC_SALES"), status: z.literal("COMPLETED"), aggregateScope: z.literal("ALL_FILTERED_ROWS") }) }),
  ERP_MOBILE_MONEY_READ: z.object({ ...range, timezone: z.string().nullable(), scope: z.enum(["AUTHORIZED_CASH_ACCOUNTS", "ORGANIZATION"]), totalsByCurrency: z.array(group({ principalAmount: money, customerFeeAmount: money, providerCommissionAmount: money, cashEffectAmount: money, floatEffectAmount: money })).max(100), provenance: z.object({ source: z.literal("EnterpriseMobileMoneyTransaction"), dateField: z.literal("occurredAt"), status: z.literal("CONFIRMED"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), monetaryMeaning: z.literal("PRINCIPAL_NOT_REVENUE"), excludesFxTransfers: z.literal(true) }) }),
  ERP_TELCO_READ: z.object({ ...range, timezone: z.string().nullable(), scope: z.enum(["AUTHORIZED_TENDER_ACCOUNTS", "ORGANIZATION"]), totalsByCurrency: z.array(group({ saleAmount: money, operatorCost: money, marginAmount: money })).max(100), provenance: z.object({ source: z.literal("EnterpriseTelcoTopup"), dateField: z.literal("occurredAt"), status: z.literal("SUCCESS"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), monetaryMeaning: z.literal("TELCO_OPERATION_VALUES_NOT_POSTED_REVENUE") }) }),
  ERP_RETAIL_CLOSE_READ: z.object({ ...range, scope: z.enum(["AUTHORIZED_SITES", "ORGANIZATION"]), total: count, statusCounts: z.array(z.object({ status: z.string().regex(/^[A-Z_]+$/).max(40), _count: z.object({ _all: count }) })).max(30), approvedDiscrepancies: z.array(z.object({ currencyCode: currency, accountType: z.string().regex(/^[A-Z_]+$/).max(40), metric: z.enum(["SHORTAGE", "SURPLUS"]), amount: money, lineCount: count })).max(300), provenance: z.object({ sources: z.tuple([z.literal("EnterpriseRetailDailyClose"), z.literal("EnterpriseRetailDailyCloseLine")]), dateField: z.literal("businessDate"), dateConvention: z.literal("UTC_REGISTER"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), discrepancyStatus: z.literal("APPROVED"), monetaryMeaning: z.literal("CLOSE_LINE_VARIANCES_NOT_LEDGER_POSTINGS"), closingBalancesAreSnapshots: z.literal(true) }) }),
  ERP_HR_AGGREGATES_READ: z.object({ active: count.nullable(), withoutActiveContract: count.nullable(), withActiveContract: count.nullable(), suppressed: z.boolean(), minimumCohort: z.literal(5), provenance: z.object({ source: z.literal("EnterpriseEmployee/EnterpriseEmploymentContract"), scope: z.literal("ORGANIZATION_CURRENT_ACTIVE_UNARCHIVED"), contractDefinition: z.literal("ACTIVE_UNARCHIVED_STATUS"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), nullMeaning: z.literal("PRIVACY_SUPPRESSED") }) }),
};
const resultSchema = z.object({ toolName: z.string(), status: z.enum(["AVAILABLE", "EMPTY"]), asOf: time, data: z.unknown() });
/** Explicit aggregate-only projection; strip unknown properties at every level.
 * Do not return model-generated text, record details or credentials.
 */
export function privateResearchEvidence(toolCode: PrivateResearchStep["toolCode"], result: unknown) {
  const raw = resultSchema.safeParse(result);
  if (!raw.success || raw.data.toolName !== toolCode) return null;
  const data = schemas[toolCode].safeParse(raw.data.data);
  if (!data.success) return null;
  return { toolCode, readerStatus: raw.data.status, asOf: raw.data.asOf, data: data.data };
}
