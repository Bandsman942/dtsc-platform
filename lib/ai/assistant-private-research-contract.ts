import { z } from "zod";

export const privateResearchEndpoint = "/api/chat/v2?operation=research-private";
const retailFilter = z.strictObject({
  periodDays: z.number().int().min(1).max(366).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/).optional(),
  siteId: z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(),
}).superRefine((value,ctx)=>{
  if((value.from===undefined)!==(value.to===undefined))ctx.addIssue({code:"custom",path:["from"],message:"Both dates are required."});
  if(value.from&&value.to){
    if(value.periodDays!==undefined)ctx.addIssue({code:"custom",path:["periodDays"],message:"Choose dates or relative period."});
    if(value.from>value.to||Date.parse(value.to)-Date.parse(value.from)>365*86400000)ctx.addIssue({code:"custom",path:["to"],message:"Invalid date range."});
  }
});
const noFilters = z.strictObject({});
const financePeriod=z.strictObject({periodDays:z.number().int().min(1).max(366).optional()});
const cashFilter=financePeriod.extend({siteId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional()});
const receivablesFilter=z.strictObject({siteId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional()});
export const privateResearchFreshOnly=(code:string,siteId?:string)=>["FINANCE_CASH_READ","FINANCE_TREASURY_READ","FINANCE_ASSETS_READ","FINANCE_PAYMENTS_READ","FINANCE_INVENTORY_READ"].includes(code)||(code==="FINANCE_RECEIVABLES_READ"&&Boolean(siteId));
export const privateResearchStepSchema = z.discriminatedUnion("toolCode", [
  z.strictObject({ toolCode: z.literal("FINANCE_RECEIVABLES_READ"), filters: receivablesFilter }),
  z.strictObject({toolCode:z.literal("FINANCE_TREASURY_READ"),filters:financePeriod}),
  z.strictObject({toolCode:z.literal("FINANCE_ASSETS_READ"),filters:noFilters}),
  z.strictObject({toolCode:z.literal("FINANCE_PAYMENTS_READ"),filters:financePeriod}),
  z.strictObject({toolCode:z.literal("FINANCE_CASH_READ"),filters:cashFilter}),
  z.strictObject({toolCode:z.literal("FINANCE_INVENTORY_READ"),filters:noFilters}),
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
  persist: z.boolean().optional(),
  steps: z.array(privateResearchStepSchema).min(1).max(3).refine(steps => new Set(steps.map(step => step.toolCode)).size === steps.length),
}).refine(value=>!value.persist||!value.steps.some(step=>privateResearchFreshOnly(step.toolCode,"siteId" in step.filters?step.filters.siteId:undefined)),{path:["persist"],message:"Fresh-only sources cannot be checkpointed."});
export type PrivateResearchStep = z.infer<typeof privateResearchStepSchema>;
const money = z.string().regex(/^-?\d+(?:\.\d+)?$/).max(80).nullable();
const count = z.number().int().nonnegative();
const currency = z.string().regex(/^[A-Z]{3}$/);
const time = z.iso.datetime();
const group = <T extends z.ZodRawShape>(amounts: T) => z.object({ currencyCode: currency, _sum: z.object(amounts), _count: z.object({ _all: count }) });
const range = { periodStart: time, periodEnd: time, siteId: z.string().nullable(), currencyCode: currency.nullable() };
const cashSessionAnalytics=z.object({metrics:z.object({total:count,open:count,pending:count}).refine(v=>v.open+v.pending<=v.total),totals:z.array(z.object({currencyCode:currency,metric:z.enum(["inbound","outbound","cashClosingShortage","cashClosingSurplus"]),amount:money})).max(400).refine(v=>new Set(v.map(r=>r.currencyCode+":"+r.metric)).size===v.length)});
const schemas = {
  FINANCE_CASH_READ:z.object({scope:z.enum(["ORGANIZATION","AUTHORIZED_SITES"]),siteId:z.string().nullable(),periodStart:time,periodEnd:time,sessionAnalytics:cashSessionAnalytics,provenance:z.object({sources:z.tuple([z.literal("EnterpriseCashSession"),z.literal("EnterpriseCashMovement")]),dateField:z.literal("openedAt"),aggregateScope:z.literal("ALL_FILTERED_ROWS"),movementMeaning:z.literal("ALL_MOVEMENTS_OF_SELECTED_SESSIONS"),varianceStatus:z.literal("CLOSED"),closingBalancesAreSnapshots:z.literal(true)})}).refine(v=>v.periodStart<=v.periodEnd&&(!v.siteId||v.scope==="AUTHORIZED_SITES")),
  FINANCE_PAYMENTS_READ:z.object({scope:z.enum(["ORGANIZATION","AUTHORIZED_ACCOUNTS"]),periodStart:time,periodEnd:time,totals:z.array(group({amount:money}).extend({direction:z.enum(["INBOUND","OUTBOUND"])})).max(200),provenance:z.object({source:z.literal("EnterprisePayment"),aggregateScope:z.literal("ALL_FILTERED_ROWS"),aggregateStatuses:z.tuple([z.literal("CONFIRMED"),z.literal("RECONCILED")]),dateField:z.literal("paymentDate")})}),
  FINANCE_INVENTORY_READ:z.discriminatedUnion("scope",[z.object({scope:z.literal("AUTHORIZED_CURRENT_WAREHOUSE_COST_LAYERS"),totals:z.array(z.object({currencyCode:currency,value:money,layerCount:count})).max(100),provenance:z.object({source:z.literal("EnterpriseInventoryCostLayer"),aggregateScope:z.literal("ALL_FILTERED_ROWS"),valuationBasis:z.literal("CURRENT_LAYER_PROJECTION"),excluded:z.tuple([z.literal("UNASSIGNED_WAREHOUSES"),z.literal("IN_TRANSIT"),z.literal("HISTORICAL_VALUATION")])})}),z.object({scope:z.literal("ORGANIZATION_ACCOUNTING_VALUATION"),asOf:time,totals:z.array(z.object({currencyCode:currency,value:money,valuationBasis:z.enum(["VERIFIED_HISTORY","CURRENT_LAYER_PROJECTION"])})).max(100),provenance:z.object({source:z.literal("EnterpriseInventoryCostLayer/AccountingHistory"),aggregateScope:z.literal("ALL_FILTERED_ROWS"),valuationBasis:z.literal("MIXED_OR_VERIFIED_PER_CURRENCY")})})]),
  FINANCE_TREASURY_READ:z.object({scope:z.enum(["ORGANIZATION","AUTHORIZED_PAYMENT_LINKED_TREASURY_ONLY"]),flow:z.object({periodStart:time,periodEnd:time,totals:z.array(group({amount:money}).extend({direction:z.enum(["INBOUND","OUTBOUND"])})).max(200)}),provenance:z.object({source:z.enum(["EnterpriseTreasuryTransaction","EnterpriseTreasuryTransaction/EnterprisePayment"]),aggregateScope:z.literal("ALL_FILTERED_ROWS"),excluded:z.array(z.enum(["ACCOUNT_BALANCES","TRANSFERS","FUNDING","UNLINKED_TRANSACTIONS"])).optional()})}),
  FINANCE_ASSETS_READ:z.object({scope:z.enum(["ORGANIZATION_ACCOUNTING_REGISTER","AUTHORIZED_CURRENT_ASSET_SITES"]),totals:z.array(group({originalCost:money,residualValue:money})).max(100),provenance:z.object({source:z.enum(["EnterpriseAssetAccountingProfile","EnterpriseAssetAccountingProfile/EnterpriseAsset"]),aggregateScope:z.literal("ALL_FILTERED_ROWS"),siteBasis:z.literal("CURRENT_ASSIGNMENT_NOT_HISTORICAL").optional(),archivedAssetsExcluded:z.boolean().optional()})}),
  FINANCE_RECEIVABLES_READ: z.object({ scope: z.enum(["ORGANIZATION", "AUTHORIZED_CHECKOUT_SITES_ONLY"]), siteId:z.string().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/).optional(), totals: z.array(group({ outstandingAmount: money })).max(100), provenance: z.object({ source: z.literal("EnterpriseReceivable"), aggregateScope: z.literal("ALL_FILTERED_ROWS"), status: z.literal("OPEN"), positiveOutstandingOnly: z.literal(true) }) }).refine(v=>!v.siteId||v.scope==="AUTHORIZED_CHECKOUT_SITES_ONLY"),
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
