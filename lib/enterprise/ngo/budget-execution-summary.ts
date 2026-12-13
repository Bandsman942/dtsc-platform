import {Prisma} from "@prisma/client";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {NONPROFIT_PROJECT_TYPES} from "@/lib/enterprise/sector-experience";

type Scope={projectId:string}|{programId:string};
export type NgoBudgetExecutionSummary={
 scope:"CURRENT_BUDGET_VERSIONS_ALL_PERIODS";
 status:"AVAILABLE"|"LIMIT_EXCEEDED";
 rows:{budgetId:string;reference:string;title:string;status:string;scenario:string;version:number;archived:boolean;currency:string;periodStart:string;periodEnd:string;lineCount:number;projectCount:number;anomalyLines:number;planned:string;remainingCommitments:string|null;approvedExpenses:string|null;available:string|null}[];
};
// Authorization of the project/program itself remains with the caller.
// One row per budget version: never add alternative scenarios/versions, and
// never combine amounts in different currencies or infer cash from approval.
export async function getNgoBudgetExecutionSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,scope:Scope):Promise<NgoBudgetExecutionSummary|null>{
 const rights=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"});
 if(!rights.canRead)return null;
 const filter="projectId" in scope?Prisma.sql`p.id=${scope.projectId}`:Prisma.sql`p."programId"=${scope.programId}`;
 const rows=await tx.$queryRaw<{budgetId:string;reference:string;title:string;status:string;scenario:string;version:number;archived:boolean;currency:string;periodStart:string;periodEnd:string;lineCount:number;projectCount:number;anomalyLines:number;planned:Prisma.Decimal;remaining:Prisma.Decimal;actual:Prisma.Decimal;available:Prisma.Decimal}[]>(Prisma.sql`
 WITH scoped AS (
  SELECT l.id,l."projectId",l."budgetId",l."plannedAmount",b.currency
  FROM "EnterpriseBudgetLine" l
  JOIN "EnterpriseProject" p ON p."organizationId"=l."organizationId" AND p.id=l."projectId"
  JOIN "EnterpriseBudget" b ON b."organizationId"=l."organizationId" AND b.id=l."budgetId"
  WHERE l."organizationId"=${organizationId} AND ${filter} AND p."projectType" IN (${Prisma.join([...NONPROFIT_PROJECT_TYPES])})
 ), commitments AS (
  SELECT c."budgetLineId",GREATEST(SUM(c."committedAmount"-c."realizedAmount"-c."releasedAmount"),0) AS remaining,
   BOOL_OR(c."committedAmount"<0 OR c."realizedAmount"<0 OR c."releasedAmount"<0 OR c."realizedAmount"+c."releasedAmount">c."committedAmount") AS anomaly
  FROM "EnterpriseBudgetCommitment" c JOIN scoped l ON l.id=c."budgetLineId"
  WHERE c."organizationId"=${organizationId} GROUP BY c."budgetLineId"
 ), expenses AS (
  SELECT e."budgetLineId",COALESCE(SUM(e.amount) FILTER(WHERE e.currency=l.currency),0) AS actual,
   BOOL_OR(e.currency<>l.currency OR e.amount<0) AS anomaly
  FROM "EnterpriseExpense" e JOIN scoped l ON l.id=e."budgetLineId"
  WHERE e."organizationId"=${organizationId} AND e.status='APPROVED' AND e."archivedAt" IS NULL GROUP BY e."budgetLineId"
 ), positions AS (
  SELECT l.*,COALESCE(c.remaining,0) AS remaining,COALESCE(e.actual,0) AS actual,
   (l."plannedAmount"<0 OR COALESCE(c.anomaly,false) OR COALESCE(e.anomaly,false)) AS anomaly
  FROM scoped l LEFT JOIN commitments c ON c."budgetLineId"=l.id LEFT JOIN expenses e ON e."budgetLineId"=l.id
 )
 SELECT b.id AS "budgetId",b.reference,b.title,b.status,b."scenarioCode" AS scenario,b."versionNumber" AS version,
  (b."archivedAt" IS NOT NULL) AS archived,b.currency,to_char(b."periodStart",'YYYY-MM-DD') AS "periodStart",to_char(b."periodEnd",'YYYY-MM-DD') AS "periodEnd",
  COUNT(*)::int AS "lineCount",COUNT(DISTINCT l."projectId")::int AS "projectCount",COUNT(*) FILTER(WHERE l.anomaly)::int AS "anomalyLines",
  SUM(l."plannedAmount") AS planned,SUM(l.remaining) AS remaining,SUM(l.actual) AS actual,SUM(l."plannedAmount"-l.remaining-l.actual) AS available
 FROM positions l JOIN "EnterpriseBudget" b ON b."organizationId"=${organizationId} AND b.id=l."budgetId"
 GROUP BY b.id,b.reference,b.title,b.status,b."scenarioCode",b."versionNumber",b."archivedAt",b.currency,b."periodStart",b."periodEnd"
 ORDER BY b."periodStart" DESC,b.reference,b.id LIMIT 201`);
 if(rows.length>200)return {scope:"CURRENT_BUDGET_VERSIONS_ALL_PERIODS",status:"LIMIT_EXCEEDED",rows:[]};
 return {scope:"CURRENT_BUDGET_VERSIONS_ALL_PERIODS",status:"AVAILABLE",rows:rows.map(({remaining,actual,available,...row})=>({...row,planned:row.planned.toFixed(2),
  remainingCommitments:row.anomalyLines?null:remaining.toFixed(2),approvedExpenses:row.anomalyLines?null:actual.toFixed(2),available:row.anomalyLines?null:available.toFixed(2)}))};
}
