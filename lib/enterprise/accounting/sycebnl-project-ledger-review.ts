import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {getSycebnlMigrationReview} from "@/lib/enterprise/accounting/sycebnl-migration-review";
import {getSycebnlReferenceAccount} from "@/lib/enterprise/accounting/sycebnl-reference";

const snapshotSchema=z.object({preview:z.object({lines:z.array(z.object({accountId:z.string(),currency:z.string(),targetCode:z.string(),status:z.literal("PROPOSED")})).max(2000)}),source:z.object({totals:z.array(z.object({currency:z.string(),opening:z.string(),debit:z.string(),credit:z.string(),closing:z.string()})).max(2000)})});
const key=(accountId:string,currency:string)=>JSON.stringify([accountId,currency]);
const Limit=2000;
// No project allocation inferred from contracts or funding plans. Project
// coordinates come solely from historical journal lines. A missing dimension
// is a separate explicit bucket; unresolved references disclose no foreign ID.
export async function getSycebnlProjectLedgerReview(tx:Prisma.TransactionClient,organizationId:string,userId:string,reviewId:string){
 const dossier=await getSycebnlMigrationReview(tx,organizationId,userId,reviewId);
 if(dossier.stale||dossier.status==="RETURNED")throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 const parsed=snapshotSchema.safeParse(dossier.snapshotJson);
 if(!parsed.success)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const frozen=parsed.data;
 const mappings=new Map(frozen.preview.lines.map(row=>[key(row.accountId,row.currency),row.targetCode]));
 if(mappings.size!==frozen.preview.lines.length)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const start=new Date(dossier.dateFrom+"T00:00:00.000Z"),end=new Date(dossier.dateTo+"T23:59:59.999Z");
 const raw=await tx.$queryRaw<{scope:string;projectReference:string|null;accountId:string;sourceCode:string;currency:string;opening:Prisma.Decimal;debit:Prisma.Decimal;credit:Prisma.Decimal;periodLines:number}[]>(Prisma.sql`
 SELECT CASE WHEN l."projectId" IS NULL THEN 'UNASSIGNED' WHEN p.id IS NULL THEN 'UNRESOLVED' ELSE 'PROJECT' END AS scope,
 p.reference AS "projectReference",a.id AS "accountId",a.code AS "sourceCode",e."functionalCurrencyCode" AS currency,
 COALESCE(SUM(l.debit-l.credit) FILTER(WHERE e."accountingDate"<${start}),0) AS opening,
 COALESCE(SUM(l.debit) FILTER(WHERE e."accountingDate">=${start}),0) AS debit,
 COALESCE(SUM(l.credit) FILTER(WHERE e."accountingDate">=${start}),0) AS credit,
 COUNT(*) FILTER(WHERE e."accountingDate">=${start})::int AS "periodLines"
 FROM "EnterpriseJournalEntry" e
 JOIN "EnterpriseJournalLine" l ON l."organizationId"=e."organizationId" AND l."journalEntryId"=e.id
 JOIN "EnterpriseLedgerAccount" a ON a."organizationId"=l."organizationId" AND a.id=l."ledgerAccountId"
 LEFT JOIN "EnterpriseProject" p ON p."organizationId"=l."organizationId" AND p.id=l."projectId"
 WHERE e."organizationId"=${organizationId} AND e.status IN ('POSTED','REVERSED') AND e."accountingDate"<=${end}
 GROUP BY scope,p.reference,a.id,a.code,e."functionalCurrencyCode"
 HAVING COALESCE(SUM(l.debit-l.credit) FILTER(WHERE e."accountingDate"<${start}),0)<>0 OR COUNT(*) FILTER(WHERE e."accountingDate">=${start})>0
 ORDER BY scope,p.reference NULLS LAST,e."functionalCurrencyCode",a.code,a.id LIMIT ${Limit+1}`);
 if(raw.length>Limit)throw new EnterpriseAccountingError("SYCEBNL_LEDGER_REVIEW_LIMIT",409);
 const Decimal=Prisma.Decimal.clone({precision:64});
 const totals=new Map<string,{opening:Prisma.Decimal;debit:Prisma.Decimal;credit:Prisma.Decimal}>();
 const rows=raw.map(row=>{
  const targetCode=mappings.get(key(row.accountId,row.currency))??null;
  const target=targetCode?getSycebnlReferenceAccount(targetCode):null;
  if(targetCode&&!target)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
  const total=totals.get(row.currency)??{opening:new Decimal(0),debit:new Decimal(0),credit:new Decimal(0)};
  total.opening=total.opening.plus(row.opening);total.debit=total.debit.plus(row.debit);total.credit=total.credit.plus(row.credit);totals.set(row.currency,total);
  return {scope:row.scope,projectReference:row.projectReference,sourceCode:row.sourceCode,currency:row.currency,targetCode,targetLabelFr:target?.labelFr??null,opening:row.opening.toFixed(6),debit:row.debit.toFixed(6),credit:row.credit.toFixed(6),closing:new Decimal(row.opening).plus(row.debit).minus(row.credit).toFixed(6),periodLines:row.periodLines};
 });
 // A global zero can conceal offsetting prior-period project balances. Such
 // rows remain visible without a fabricated mapping and with explicit zero
 // totals for any currency omitted by the aggregate ledger.
 const currencies=new Set([...totals.keys(),...frozen.source.totals.map(row=>row.currency)]);
 const reconciliations=[...currencies].sort().map(currency=>{
  const actual=totals.get(currency)??{opening:new Decimal(0),debit:new Decimal(0),credit:new Decimal(0)};
  const expected=frozen.source.totals.find(row=>row.currency===currency);
  const opening=actual.opening.toFixed(6),debit=actual.debit.toFixed(6),credit=actual.credit.toFixed(6),closing=actual.opening.plus(actual.debit).minus(actual.credit).toFixed(6);
  return {currency,opening,debit,credit,closing,reconciled:actual.opening.eq(expected?.opening??0)&&actual.debit.eq(expected?.debit??0)&&actual.credit.eq(expected?.credit??0)&&new Decimal(closing).eq(expected?.closing??0)};
 });
 if(reconciliations.some(row=>!row.reconciled))throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 return {kind:"PROJECT_LEDGER_WORKING_REVIEW" as const,reviewId,sourceFingerprint:dossier.sourceFingerprint,dateFrom:dossier.dateFrom,dateTo:dossier.dateTo,regulatory:false as const,postable:false as const,rows,reconciliations,missingMappingRows:rows.filter(row=>!row.targetCode).length,unresolvedProjectRows:rows.filter(row=>row.scope==="UNRESOLVED").length};
}
