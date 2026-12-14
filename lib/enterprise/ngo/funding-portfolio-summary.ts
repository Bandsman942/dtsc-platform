import {getNgoConventionBankEvidence,type NgoConventionBankEvidence} from "@/lib/enterprise/ngo/convention-bank-evidence";
import {Prisma} from "@prisma/client";
import {qualifyNgoConventionReconciliations,type NgoCanonicalBankProof} from "@/lib/enterprise/ngo/bank-reconciliation-proof";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {NONPROFIT_PROJECT_TYPES} from "@/lib/enterprise/sector-experience";
import {NGO_FUNDING_AGREEMENT_TYPES} from "@/lib/enterprise/ngo/funding-tranches";

type Scope={projectId:string}|{programId:string};
export type NgoFundingPortfolioSummary={
 status:"AVAILABLE"|"LIMIT_EXCEEDED";
 scope:"CURRENT_ALLOCATIONS_ALL_PERIODS";
 rows:{contractId:string;reference:string;title:string;status:string;archived:boolean;restriction:string|null;currency:string|null;projects:number;anomalyProjects:number;allocated:string|null;budgetAllocated:string|null;notAllocatedToLines:string|null;bankEvidence:NgoConventionBankEvidence|null;canonicalBankProof:NgoCanonicalBankProof|null;expenseAttribution:{count:number;anomalyCount:number;consistent:string|null;remainingBudgetAllocation:string|null}|null}[];
};
// Caller authorizes the project/program. Detailed expense attribution requires
// the same finance-manager boundary as the existing convention analysis.
// Allocations are plans, not cash receipts or legally earned grant income.
export async function getNgoFundingPortfolioSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,scope:Scope):Promise<NgoFundingPortfolioSummary|null>{
 const [contracts,finance,bank]=await Promise.all([
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"CONTRACTS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BUDGETS"}),
  resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"FINANCE_BANK"}),
 ]);
 if(!contracts.canRead||!finance.canRead)return null;
 const filter="projectId" in scope?Prisma.sql`p.id=${scope.projectId}`:Prisma.sql`p."programId"=${scope.programId}`;
 const base=Prisma.sql`
 WITH parents AS (
  SELECT a."contractId",a."projectId",a.amount,p.currency AS "projectCurrency"
  FROM "EnterpriseNgoProjectAllocation" a
  JOIN "EnterpriseProject" p ON p."organizationId"=a."organizationId" AND p.id=a."projectId"
  WHERE a."organizationId"=${organizationId} AND ${filter} AND p."projectType" IN (${Prisma.join([...NONPROFIT_PROJECT_TYPES])})
 ), children AS (
  SELECT a."contractId",a."projectId",SUM(a.amount) AS amount,
   BOOL_OR(a.amount<0 OR l."projectId" IS DISTINCT FROM a."projectId" OR b.currency IS DISTINCT FROM c.currency) AS anomaly
  FROM "EnterpriseNgoBudgetAllocation" a
  JOIN parents p ON p."contractId"=a."contractId" AND p."projectId"=a."projectId"
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=a."organizationId" AND l.id=a."budgetLineId"
  JOIN "EnterpriseBudget" b ON b."organizationId"=l."organizationId" AND b.id=l."budgetId"
  JOIN "EnterpriseContract" c ON c."organizationId"=a."organizationId" AND c.id=a."contractId"
  WHERE a."organizationId"=${organizationId} GROUP BY a."contractId",a."projectId"
 ), positions AS (
  SELECT p.*,COALESCE(ch.amount,0) AS "childAmount",
   (p.amount<0 OR COALESCE(ch.amount,0)>p.amount OR COALESCE(ch.anomaly,false)
    OR (p."projectCurrency" IS NOT NULL AND p."projectCurrency" IS DISTINCT FROM c.currency)
    OR c.currency IS NULL OR c.currency !~ '^[A-Z]{3}$'
    OR c."ngoRestrictionType" IS NULL OR c."ngoRestrictionType" NOT IN ('RESTRICTED','UNRESTRICTED')) AS anomaly
  FROM parents p JOIN "EnterpriseContract" c ON c."organizationId"=${organizationId} AND c.id=p."contractId"
  LEFT JOIN children ch ON ch."contractId"=p."contractId" AND ch."projectId"=p."projectId"
  WHERE p.amount<>0 OR COALESCE(ch.amount,0)<>0 OR COALESCE(ch.anomaly,false)
 )`;
 const raw=await tx.$queryRaw<{contractId:string;reference:string;title:string;status:string;archived:boolean;restriction:string|null;currency:string|null;projects:number;anomalyProjects:number;allocated:Prisma.Decimal;budgetAllocated:Prisma.Decimal;remaining:Prisma.Decimal}[]>(Prisma.sql`${base}
 SELECT c.id AS "contractId",c.reference,c.title,c.status,(c."archivedAt" IS NOT NULL) AS archived,c."ngoRestrictionType" AS restriction,c.currency,
  COUNT(*)::int AS projects,COUNT(*) FILTER(WHERE p.anomaly)::int AS "anomalyProjects",
  SUM(p.amount) AS allocated,SUM(p."childAmount") AS "budgetAllocated",SUM(p.amount-p."childAmount") AS remaining
 FROM positions p JOIN "EnterpriseContract" c ON c."organizationId"=${organizationId} AND c.id=p."contractId"
 WHERE c."contractType" IN (${Prisma.join([...NGO_FUNDING_AGREEMENT_TYPES])})
 GROUP BY c.id,c.reference,c.title,c.status,c."archivedAt",c."ngoRestrictionType",c.currency
 ORDER BY c.reference,c.id LIMIT 201`);
 if(raw.length>200)return {status:"LIMIT_EXCEEDED",scope:"CURRENT_ALLOCATIONS_ALL_PERIODS",rows:[]};
 const metrics=finance.canManage&&raw.length?await tx.$queryRaw<{contractId:string;count:number;anomalyCount:number;consistent:Prisma.Decimal}[]>(Prisma.sql`${base},
 checks AS (
  SELECT a."contractId",a.amount,
   (e.status='APPROVED' AND e."archivedAt" IS NULL AND e."budgetLineId" IS NOT DISTINCT FROM a."budgetLineId"
    AND e.currency=a."currencyCode" AND e.amount=a."sourceAmount" AND a.amount>0
    AND shares.used<=e.amount AND shares.incompatible=0 AND l."projectId" IS NOT DISTINCT FROM a."projectId"
    AND b.currency=a."currencyCode" AND c.currency=a."currencyCode" AND ba.amount>=allocationShares.used
    AND e."expenseDate"::date BETWEEN b."periodStart"::date AND b."periodEnd"::date
    AND (c."startDate" IS NULL OR e."expenseDate"::date>=c."startDate"::date)
    AND (c."endDate" IS NULL OR e."expenseDate"::date<=c."endDate"::date)) AS valid
  FROM "EnterpriseNgoExpenseAttribution" a
  JOIN parents p ON p."contractId"=a."contractId" AND p."projectId"=a."projectId"
  JOIN "EnterpriseExpense" e ON e."organizationId"=a."organizationId" AND e.id=a."expenseId"
  JOIN "EnterpriseBudgetLine" l ON l."organizationId"=a."organizationId" AND l.id=a."budgetLineId"
  JOIN "EnterpriseBudget" b ON b."organizationId"=l."organizationId" AND b.id=l."budgetId"
  JOIN "EnterpriseContract" c ON c."organizationId"=a."organizationId" AND c.id=a."contractId"
  LEFT JOIN "EnterpriseNgoBudgetAllocation" ba ON ba."organizationId"=a."organizationId" AND ba."contractId"=a."contractId" AND ba."projectId"=a."projectId" AND ba."budgetLineId"=a."budgetLineId"
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.amount),0) AS used,COUNT(*) FILTER(WHERE s."sourceAmount"<>e.amount OR s."currencyCode"<>e.currency OR s."budgetLineId"<>a."budgetLineId" OR s."projectId"<>a."projectId") AS incompatible
    FROM "EnterpriseNgoExpenseAttribution" s WHERE s."organizationId"=a."organizationId" AND s."expenseId"=a."expenseId" AND s.status='LINKED'
  ) shares
  CROSS JOIN LATERAL (
    SELECT COALESCE(SUM(s.amount),0) AS used FROM "EnterpriseNgoExpenseAttribution" s
    WHERE s."organizationId"=a."organizationId" AND s."contractId"=a."contractId" AND s."projectId"=a."projectId" AND s."budgetLineId"=a."budgetLineId" AND s.status='LINKED'
  ) allocationShares
  WHERE a."organizationId"=${organizationId} AND a.status='LINKED' AND a."contractId" IN (${Prisma.join(raw.map(row=>row.contractId))})
 )
 SELECT "contractId",COUNT(*)::int AS count,COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS "anomalyCount",COALESCE(SUM(amount) FILTER(WHERE valid IS TRUE),0) AS consistent
 FROM checks GROUP BY "contractId"`):[];
 const map=new Map(metrics.map(row=>[row.contractId,row]));
 const ids=raw.map(row=>row.contractId);
 const [bankEvidence,canonicalProof]=bank.canRead?await Promise.all([
  getNgoConventionBankEvidence(tx,organizationId,ids),
  qualifyNgoConventionReconciliations(tx,organizationId,ids),
 ]):[null,null] as const;
 return {status:"AVAILABLE",scope:"CURRENT_ALLOCATIONS_ALL_PERIODS",rows:raw.map(({allocated,budgetAllocated,remaining,...row})=>{
  const m=map.get(row.contractId),ok=row.anomalyProjects===0;
  const consistent=m?.consistent??new Prisma.Decimal(0),anomalyCount=m?.anomalyCount??0;
  const documentary=bankEvidence?.get(row.contractId)??null;
  const proof=canonicalProof?.get(row.contractId)??null;
  // Withhold qualified values when documentary attribution has anomalies or
  // exceeds its ceiling. No apparent net is a balance available for spending.
  const canonicalBankProof=documentary&&!documentary.anomalies&&!documentary.overCeiling?proof:null;
  return {...row,bankEvidence:documentary,canonicalBankProof,allocated:ok?allocated.toFixed(2):null,budgetAllocated:ok?budgetAllocated.toFixed(2):null,notAllocatedToLines:ok?remaining.toFixed(2):null,
   expenseAttribution:finance.canManage?{count:m?.count??0,anomalyCount,consistent:ok&&anomalyCount===0?consistent.toFixed(2):null,
    remainingBudgetAllocation:ok&&anomalyCount===0?budgetAllocated.minus(consistent).toFixed(2):null}:null};
 })};
}
