import {Prisma} from "@prisma/client";
// Whole-convention evidence, never apportioned to projects. Grouped SQL
// uses the same positive, same-currency and matched evidence requirements.
export type NgoConventionBankEvidence={linked:string|null;matched:string|null;returned:string|null;net:string|null;anomalies:number;overCeiling:boolean};
export async function getNgoConventionBankEvidence(tx:Prisma.TransactionClient,organizationId:string,contractIds:readonly string[]){
 if(!contractIds.length)return new Map<string,NgoConventionBankEvidence>();
 if(contractIds.length>200)throw new Error("NGO_BANK_EVIDENCE_SCOPE_LIMIT");
 const rows=await tx.$queryRaw<{id:string;linked:Prisma.Decimal;matched:Prisma.Decimal;returned:Prisma.Decimal;net:Prisma.Decimal;anomalies:number;overCeiling:boolean}[]>(Prisma.sql`
 WITH contracts AS (
  SELECT id,currency,"indicativeAmount" FROM "EnterpriseContract" WHERE "organizationId"=${organizationId} AND id IN (${Prisma.join(contractIds)})
 ), credits AS (
  SELECT x."contractId",l.credit,
    (c.currency IS NOT NULL AND l."currencyCode"=c.currency AND l.credit>0 AND l.debit=0 AND NOT EXISTS(SELECT 1 FROM "EnterpriseNgoBankReturnLink" y WHERE y."organizationId"=l."organizationId" AND y."bankStatementLineId"=l.id AND y.status='LINKED')) AS valid,
    (l."reconciliationStatus"='MATCHED' AND s.status='RECONCILED') AS matched
  FROM "EnterpriseNgoBankCreditLink" x JOIN contracts c ON c.id=x."contractId"
  JOIN "EnterpriseBankStatementLine" l ON l."organizationId"=x."organizationId" AND l.id=x."bankStatementLineId"
  JOIN "EnterpriseBankStatement" s ON s."organizationId"=l."organizationId" AND s.id=l."bankStatementId"
  WHERE x."organizationId"=${organizationId} AND x.status='LINKED'
 ), returns AS (
  SELECT x."contractId",l.debit,
    (c.currency IS NOT NULL AND l."currencyCode"=c.currency AND l.debit>0 AND l.credit=0 AND l."reconciliationStatus"='MATCHED' AND s.status='RECONCILED'
     AND NOT EXISTS(SELECT 1 FROM "EnterpriseNgoBankCreditLink" y WHERE y."organizationId"=l."organizationId" AND y."bankStatementLineId"=l.id AND y.status='LINKED')) AS valid
  FROM "EnterpriseNgoBankReturnLink" x JOIN contracts c ON c.id=x."contractId"
  JOIN "EnterpriseBankStatementLine" l ON l."organizationId"=x."organizationId" AND l.id=x."bankStatementLineId"
  JOIN "EnterpriseBankStatement" s ON s."organizationId"=l."organizationId" AND s.id=l."bankStatementId"
  WHERE x."organizationId"=${organizationId} AND x.status='LINKED'
 ), ca AS (
  SELECT "contractId",COALESCE(SUM(credit) FILTER(WHERE valid),0) AS linked,COALESCE(SUM(credit) FILTER(WHERE valid AND matched),0) AS matched,COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS anomalies FROM credits GROUP BY "contractId"
 ), ra AS (
  SELECT "contractId",COALESCE(SUM(debit) FILTER(WHERE valid),0) AS returned,COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS anomalies FROM returns GROUP BY "contractId"
 )
 SELECT c.id,COALESCE(a.linked,0) AS linked,COALESCE(a.matched,0) AS matched,COALESCE(b.returned,0) AS returned,COALESCE(a.matched,0)-COALESCE(b.returned,0) AS net,
  (COALESCE(a.anomalies,0)+COALESCE(b.anomalies,0)+CASE WHEN c.currency IS NULL OR c.currency !~ '^[A-Z]{3}$' THEN 1 ELSE 0 END)::int AS anomalies,
  ((c."indicativeAmount" IS NOT NULL AND COALESCE(a.linked,0)>c."indicativeAmount") OR COALESCE(b.returned,0)>COALESCE(a.matched,0)) AS "overCeiling"
 FROM contracts c LEFT JOIN ca a ON a."contractId"=c.id LEFT JOIN ra b ON b."contractId"=c.id`);
 return new Map(rows.map(row=>{const valid=row.anomalies===0&&!row.overCeiling;return [row.id,{linked:valid?row.linked.toFixed(6):null,matched:valid?row.matched.toFixed(6):null,returned:valid?row.returned.toFixed(6):null,net:valid?row.net.toFixed(6):null,anomalies:row.anomalies,overCeiling:row.overCeiling}];}));
}
