import {createHash} from "node:crypto";
import {Prisma} from "@prisma/client";
import {EnterpriseAccountingError} from "@/lib/enterprise/accounting/errors";
import {isValidEnterpriseActivityCivilDate} from "@/lib/enterprise/enterprise-activity-civil-date";
import {getSycebnlReferenceAccount,SYCEBNL_REFERENCE_METADATA} from "@/lib/enterprise/accounting/sycebnl-reference";

// Read-only historical ledger bridge. The journal's functional currency is
// authoritative. A matching number is documentary evidence, never a mapping.
export async function getSycebnlLedgerReview(tx:Prisma.TransactionClient,organizationId:string,dateFrom:string,dateTo:string){
 if(!isValidEnterpriseActivityCivilDate(dateFrom)||!isValidEnterpriseActivityCivilDate(dateTo)||dateFrom>dateTo||dateFrom<"1900-01-01")throw new EnterpriseAccountingError("FINANCE_DATE_RANGE_INVALID",400);
 const start=new Date(dateFrom+"T00:00:00.000Z"),end=new Date(dateTo+"T23:59:59.999Z");
 if(end.getTime()-start.getTime()>366*86400000)throw new EnterpriseAccountingError("FINANCE_DATE_RANGE_INVALID",400);
 const org=await tx.organization.findFirst({where:{id:organizationId,sectorCode:"NGO_ASBL",organizationType:"CLIENT",status:"ACTIVE",deletedAt:null},select:{id:true}});
 if(!org)throw new EnterpriseAccountingError("NGO_ACCOUNTING_FRAMEWORK_REQUIRED",403);
 const raw=await tx.$queryRaw<{accountId:string;code:string;nameFr:string;nameEn:string;chartCode:string;templateCode:string|null;currency:string;opening:Prisma.Decimal;debit:Prisma.Decimal;credit:Prisma.Decimal;resultDebit:Prisma.Decimal;resultCredit:Prisma.Decimal;lineCount:number}[]>(Prisma.sql`
 SELECT a.id AS "accountId",a.code,a."nameFr",a."nameEn",c.code AS "chartCode",c."templateCode",
 e."functionalCurrencyCode" AS currency,
 COALESCE(SUM(l.debit-l.credit) FILTER(WHERE e."accountingDate"<${start}),0) AS opening,
 COALESCE(SUM(l.debit) FILTER(WHERE e."accountingDate">=${start}),0) AS debit,
 COALESCE(SUM(l.credit) FILTER(WHERE e."accountingDate">=${start}),0) AS credit,
 COALESCE(SUM(l.debit) FILTER(WHERE e."accountingDate">=${start} AND COALESCE(e."postingEvent",'') NOT IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED') AND COALESCE(original."postingEvent",'') NOT IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED')),0) AS "resultDebit",
 COALESCE(SUM(l.credit) FILTER(WHERE e."accountingDate">=${start} AND COALESCE(e."postingEvent",'') NOT IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED') AND COALESCE(original."postingEvent",'') NOT IN ('YEAR_END_CLOSED','OPENING_BALANCE_POSTED')),0) AS "resultCredit",
 COUNT(*) FILTER(WHERE e."accountingDate">=${start})::int AS "lineCount"
 FROM "EnterpriseJournalEntry" e
 LEFT JOIN "EnterpriseJournalEntry" original ON original."organizationId"=e."organizationId" AND original.id=e."reversalOfEntryId"
 JOIN "EnterpriseJournalLine" l ON l."organizationId"=e."organizationId" AND l."journalEntryId"=e.id
 JOIN "EnterpriseLedgerAccount" a ON a."organizationId"=l."organizationId" AND a.id=l."ledgerAccountId"
 JOIN "EnterpriseChartOfAccounts" c ON c."organizationId"=a."organizationId" AND c.id=a."chartId"
 WHERE e."organizationId"=${organizationId} AND e.status IN ('POSTED','REVERSED') AND e."accountingDate"<=${end}
 GROUP BY a.id,a.code,a."nameFr",a."nameEn",c.code,c."templateCode",e."functionalCurrencyCode"
 HAVING COALESCE(SUM(l.debit-l.credit) FILTER(WHERE e."accountingDate"<${start}),0)<>0
 OR COUNT(*) FILTER(WHERE e."accountingDate">=${start})>0
 ORDER BY e."functionalCurrencyCode",a.code,a.id LIMIT 2001`);
 if(raw.length>2000)throw new EnterpriseAccountingError("SYCEBNL_LEDGER_REVIEW_LIMIT",409);
 const ExactDecimal=Prisma.Decimal.clone({precision:64});
 const groups=new Map<string,{opening:Prisma.Decimal;debit:Prisma.Decimal;credit:Prisma.Decimal;accounts:number}>();
 const rows=raw.map(row=>{
  const candidate=getSycebnlReferenceAccount(row.code);
  const totals=groups.get(row.currency)??{opening:new ExactDecimal(0),debit:new ExactDecimal(0),credit:new ExactDecimal(0),accounts:0};
  totals.opening=totals.opening.plus(row.opening);totals.debit=totals.debit.plus(row.debit);totals.credit=totals.credit.plus(row.credit);totals.accounts++;groups.set(row.currency,totals);
  return {...row,opening:row.opening.toFixed(6),debit:row.debit.toFixed(6),credit:row.credit.toFixed(6),resultDebit:row.resultDebit.toFixed(6),resultCredit:row.resultCredit.toFixed(6),closing:new ExactDecimal(row.opening).plus(row.debit).minus(row.credit).toFixed(6),
   candidate:candidate?{code:candidate.code,labelFr:candidate.labelFr,page:candidate.pdfPage,hierarchyStatus:candidate.hierarchyStatus,hasCandidateChildren:candidate.hasCandidateChildren}:null,
   mappingStatus:"REVIEW_REQUIRED" as const};
 });
 const sourceFingerprint=createHash("sha256").update(JSON.stringify({organizationId,dateFrom,dateTo,reference:SYCEBNL_REFERENCE_METADATA.reference,revision:SYCEBNL_REFERENCE_METADATA.transcriptionRevision,rows})).digest("hex");
 return {sourceFingerprint,kind:"HISTORICAL_LEDGER_REVIEW" as const,postable:false as const,regulatory:false as const,dateFrom,dateTo,reference:SYCEBNL_REFERENCE_METADATA.reference,revision:SYCEBNL_REFERENCE_METADATA.transcriptionRevision,
  rows,reviewMetrics:{identicalCodeCount:rows.filter(row=>row.candidate!==null).length,noIdenticalCodeCount:rows.filter(row=>row.candidate===null).length,approvedMappingCount:0},totals:[...groups].map(([currency,t])=>({currency,accounts:t.accounts,opening:t.opening.toFixed(6),debit:t.debit.toFixed(6),credit:t.credit.toFixed(6),closing:t.opening.plus(t.debit).minus(t.credit).toFixed(6),balancedOpening:t.opening.eq(0),balancedMovements:t.debit.eq(t.credit),balancedClosing:t.opening.plus(t.debit).minus(t.credit).eq(0)}))};
}
