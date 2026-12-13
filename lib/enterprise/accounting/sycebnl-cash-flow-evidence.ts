import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {getSycebnlLedgerReview} from "@/lib/enterprise/accounting/sycebnl-ledger-review";
import {getSycebnlMigrationReview} from "@/lib/enterprise/accounting/sycebnl-migration-review";
import {buildSycebnlReclassificationPreview} from "@/lib/enterprise/accounting/sycebnl-reclassification-preview";
import {isWorkingCashAccount,type CashFlowEvidence} from "@/lib/enterprise/accounting/sycebnl-association-cash-flow-review";
const stored=z.object({preview:z.object({lines:z.array(z.object({accountId:z.string(),currency:z.string(),targetCode:z.string(),reason:z.string()})).max(2000)})});
// Called only within the authenticated accounting-manage route, repeatable-read.
// The frozen crosswalk supplies proposed account coordinates, not approved mappings.
export async function getSycebnlCashFlowEvidence(tx:Prisma.TransactionClient,organizationId:string,userId:string,reviewId:string):Promise<CashFlowEvidence>{
 const dossier=await getSycebnlMigrationReview(tx,organizationId,userId,reviewId);
 if(dossier.stale||dossier.status==="RETURNED")throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_SOURCE_CHANGED",409);
 const current=await getSycebnlLedgerReview(tx,organizationId,dossier.dateFrom,dossier.dateTo);
 const frozen=stored.safeParse(dossier.snapshotJson);
 if(!frozen.success)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const preview=buildSycebnlReclassificationPreview({reference:current.reference,revision:current.revision,rows:current.rows,choices:frozen.data.preview.lines});
 if(!preview.allRowsProposed)throw new EnterpriseAccountingError("SYCEBNL_MIGRATION_REVIEW_INCOMPLETE",409);
 const cash=preview.lines.filter(row=>isWorkingCashAccount(row.targetCode));
 const Decimal=Prisma.Decimal.clone({precision:64});
 const positions=new Map<string,{opening:Prisma.Decimal;debit:Prisma.Decimal;credit:Prisma.Decimal;closing:Prisma.Decimal}>();
 for(const row of cash){
  const p=positions.get(row.currency)??{opening:new Decimal(0),debit:new Decimal(0),credit:new Decimal(0),closing:new Decimal(0)};
  p.opening=p.opening.plus(row.opening);p.debit=p.debit.plus(row.debit);p.credit=p.credit.plus(row.credit);p.closing=p.closing.plus(row.closing);positions.set(row.currency,p);
 }
 const start=new Date(dossier.dateFrom+"T00:00:00.000Z"),end=new Date(dossier.dateTo+"T23:59:59.999Z");
 const raw=cash.length?await tx.$queryRaw<{id:string;number:string;date:string;currency:string;debit:Prisma.Decimal;credit:Prisma.Decimal;nonActivity:boolean;postingEvent:string|null;reversalOfEntryId:string|null}[]>(Prisma.sql`
 WITH selected("accountId",currency) AS (VALUES ${Prisma.join(cash.map(row=>Prisma.sql`(${row.accountId}::text,${row.currency}::text)`))})
 SELECT e.id,e.number,to_char(e."accountingDate",'YYYY-MM-DD') AS date,e."functionalCurrencyCode" AS currency,
  SUM(l.debit) AS debit,SUM(l.credit) AS credit,
  (COALESCE(e."postingEvent",'') IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED') OR COALESCE(o."postingEvent",'') IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED')) AS "nonActivity",
  e."postingEvent",e."reversalOfEntryId"
 FROM "EnterpriseJournalEntry" e
 JOIN "EnterpriseJournalLine" l ON l."organizationId"=e."organizationId" AND l."journalEntryId"=e.id
 JOIN selected s ON s."accountId"=l."ledgerAccountId" AND s.currency=e."functionalCurrencyCode"
 LEFT JOIN "EnterpriseJournalEntry" o ON o."organizationId"=e."organizationId" AND o.id=e."reversalOfEntryId"
 WHERE e."organizationId"=${organizationId} AND e.status IN ('POSTED','REVERSED') AND e."accountingDate" BETWEEN ${start} AND ${end}
 GROUP BY e.id,e.number,e."accountingDate",e."functionalCurrencyCode",e."postingEvent",e."reversalOfEntryId",o."postingEvent"
 HAVING SUM(l.debit)<>0 OR SUM(l.credit)<>0
 ORDER BY e."accountingDate",e.id LIMIT 2001`):[];
 if(raw.length>2000)throw new EnterpriseAccountingError("SYCEBNL_CASH_FLOW_LIMIT",409);
 return {reviewId,sourceFingerprint:current.sourceFingerprint,dateFrom:dossier.dateFrom,dateTo:dossier.dateTo,
  positions:[...positions].map(([currency,p])=>({currency,opening:p.opening.toFixed(6),debit:p.debit.toFixed(6),credit:p.credit.toFixed(6),closing:p.closing.toFixed(6)})),
  entries:raw.map(row=>({...row,debit:row.debit.toFixed(6),credit:row.credit.toFixed(6)}))};
}
