import {randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {isNonprofitProjectType} from "@/lib/enterprise/sector-experience";

const id=z.string().trim().min(1).max(191);
const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>{
  const parsed=new Date(value+"T00:00:00.000Z");
  return Number.isFinite(parsed.getTime())&&value>="1900-01-01"&&value<="9999-12-31"&&formatEnterpriseBusinessDate(parsed,"UTC")===value;
});
export const ngoIndicatorSummaryPeriodSchema=z.object({periodStart:date.optional(),periodEnd:date.optional()}).strict().refine(v=>(!v.periodStart&&!v.periodEnd)||!!(v.periodStart&&v.periodEnd&&v.periodStart<=v.periodEnd),{message:"NGO_INDICATOR_INPUT_INVALID"});
type SummaryPeriod=z.infer<typeof ngoIndicatorSummaryPeriodSchema>;
export const ngoIndicatorSchema=z.object({
  action:z.literal("SET_PROJECT_INDICATOR"),indicatorId:id.nullable(),revision:z.number().int().nonnegative(),
  metric:z.enum(["VERIFIED_INTERVENTIONS","DISTINCT_SERVED_PROFILES"]),periodStart:date,periodEnd:date,
  target:z.number().int().positive().max(1000000000),status:z.enum(["ACTIVE","ARCHIVED"]),
}).strict().superRefine((v,ctx)=>{
  if(v.periodEnd<v.periodStart||(!v.indicatorId&&(v.revision!==0||v.status!=="ACTIVE"))||(v.indicatorId&&v.revision===0))ctx.addIssue({code:z.ZodIssueCode.custom,path:["periodEnd"],message:"NGO_INDICATOR_INPUT_INVALID"});
});
async function projectContext(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,write:boolean){
  const access=await assertBeneficiaryAccess(tx,organizationId,userId,write?"manage":"read");
  const project=await tx.enterpriseProject.findFirst({where:{organizationId,id:projectId},select:{id:true,projectType:true,archivedAt:true,status:true}});
  if(!project||!isNonprofitProjectType(project.projectType))throw new EnterpriseDomainError("NGO_INDICATOR_PROJECT_INVALID",404);
  return {access,project};
}
const interventionKinds=["AWARENESS","TRAINING","ACCOMPANIMENT","REFERRAL","FOLLOW_UP"] as const;
// A distribution counts as delivered only if its immutable physical issue
// matches its recorded coordinates, quantity and source. No names or item
// quantities are exposed by the aggregate, and units are never added together.
async function projectDistributionSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,period:SummaryPeriod){
  const rights=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"});
  if(!rights.canRead)return null;
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  const range=period.periodStart&&period.periodEnd?Prisma.sql`AND (d."decidedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})::date BETWEEN ${period.periodStart}::date AND ${period.periodEnd}::date`:Prisma.empty;
  const rows=await tx.$queryRaw<{confirmed:number;inconsistent:number;distinctProfiles:number}[]>(Prisma.sql`
    WITH scoped AS (
      SELECT e."beneficiaryId", (m."id" IS NOT NULL
        AND m."movementType"='NGO_DISTRIBUTION_OUT' AND m."direction"='OUT'
        AND m."sourceEntityType"='EnterpriseNgoDistribution' AND m."sourceEntityId"=d."id"
        AND m."idempotencyKey"='ngo-distribution:'||d."id"
        AND m."inventoryItemId"=d."inventoryItemId" AND m."warehouseId"=d."warehouseId"
        AND m."stockLotId" IS NOT DISTINCT FROM d."stockLotId"
        AND m."storageLocationId" IS NOT DISTINCT FROM d."storageLocationId"
        AND m."quantity"=d."quantity" AND m."createdByUserId"=d."decidedByUserId") AS valid
      FROM "EnterpriseNgoDistribution" d
      JOIN "EnterpriseNgoBeneficiaryEnrollment" e ON e."organizationId"=d."organizationId" AND e."id"=d."enrollmentId"
      LEFT JOIN "EnterpriseStockMovement" m ON m."organizationId"=d."organizationId" AND m."id"=d."stockMovementId"
      WHERE d."organizationId"=${organizationId} AND e."projectId"=${projectId}
        AND d."status"='DISTRIBUTED' ${range}
    )
    SELECT COUNT(*) FILTER(WHERE valid IS TRUE)::int AS confirmed,
      COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS inconsistent,
      COUNT(DISTINCT "beneficiaryId") FILTER(WHERE valid IS TRUE)::int AS "distinctProfiles"
    FROM scoped
  `);
  return rows[0];
}
// Project-wide, non-nominative output counts. Independent of objective pagination/status.
async function projectOutputSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,summaryPeriod:SummaryPeriod){
  const range=summaryPeriod.periodStart&&summaryPeriod.periodEnd?{occurredOn:{gte:new Date(summaryPeriod.periodStart+"T00:00:00.000Z"),lte:new Date(summaryPeriod.periodEnd+"T00:00:00.000Z")}}:{};
  const scope={organizationId,...range,enrollment:{organizationId,projectId}};
  const [groups,distinctServedProfiles,distributions]=await Promise.all([
    tx.enterpriseNgoFieldIntervention.groupBy({by:["kind","status"],where:scope,_count:{_all:true}}),
    tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,enrollments:{some:{organizationId,projectId,interventions:{some:{organizationId,...range,status:"VERIFIED"}}}}}}),
    projectDistributionSummary(tx,organizationId,userId,projectId,summaryPeriod),
  ]);
  const count=(status:string,kind?:string)=>groups.filter(g=>g.status===status&&(!kind||g.kind===kind)).reduce((n,g)=>n+g._count._all,0);
  const byKind=interventionKinds.map(kind=>({kind,reported:count("REPORTED",kind),verified:count("VERIFIED",kind),voided:count("VOIDED",kind)}));
  return {metrics:{reported:count("REPORTED"),verified:count("VERIFIED"),voided:count("VOIDED"),distinctServedProfiles},byKind,distributions,summaryPeriod:{periodStart:summaryPeriod.periodStart??null,periodEnd:summaryPeriod.periodEnd??null}};
}
export async function getProjectOutputSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,period:SummaryPeriod={}){
  await projectContext(tx,organizationId,userId,projectId,false);
  return projectOutputSummary(tx,organizationId,userId,projectId,ngoIndicatorSummaryPeriodSchema.parse(period));
}
export function projectOutputCsv(summary:Awaited<ReturnType<typeof getProjectOutputSummary>>,locale:"fr"|"en"){
  const tr=(fr:string,en:string)=>locale==="en"?en:fr;
  const labels={AWARENESS:tr("Sensibilisation","Awareness"),TRAINING:tr("Formation","Training"),ACCOMPANIMENT:tr("Accompagnement","Accompaniment"),REFERRAL:tr("Orientation","Referral"),FOLLOW_UP:tr("Suivi","Follow-up")};
  const dates=summary.summaryPeriod;
  const safeDate=(value:string|null)=>value&&/^\d{4}-\d{2}-\d{2}$/.test(value)?value:"";
  const rows=[
    [tr("Début de période","Period start"),safeDate(dates.periodStart)],
    [tr("Fin de période","Period end"),safeDate(dates.periodEnd)],
    [tr("Périmètre","Scope"),dates.periodStart&&dates.periodEnd?tr("Période inclusive","Inclusive period"):tr("Tout l’historique","All history")],
    [tr("Type d’intervention","Intervention type"),tr("À vérifier","Awaiting verification"),tr("Vérifiées","Verified"),tr("Annulées","Voided")],
    ...summary.byKind.map(row=>[labels[row.kind],row.reported,row.verified,row.voided]),
    [tr("Total","Total"),summary.metrics.reported,summary.metrics.verified,summary.metrics.voided],
    [tr("Dossiers distincts accompagnés","Distinct served records"),summary.metrics.distinctServedProfiles],
    [tr("Les dossiers distincts ne sont pas une mesure d’impact. Statuts actuels.","Distinct records are not an impact measure. Current statuses.")],
    ...(summary.distributions?[
      [tr("Distributions concordantes","Consistent deliveries"),summary.distributions.confirmed],
      [tr("Distributions à vérifier","Deliveries to review"),summary.distributions.inconsistent],
      [tr("Dossiers distincts ayant reçu des biens","Distinct recipient records"),summary.distributions.distinctProfiles],
      [tr("Distributions selon la date de confirmation locale ; ne pas additionner les dossiers aux interventions.","Deliveries by local confirmation date; do not add recipient records to intervention records.")],
    ]:[])
  ];
  return "\uFEFF"+rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(";")).join("\r\n")+"\r\n";
}
export async function listProjectIndicators(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,page:number,status:string,period:SummaryPeriod={}){
  const summaryPeriod=ngoIndicatorSummaryPeriodSchema.parse(period);
  const {access,project}=await projectContext(tx,organizationId,userId,projectId,false);
  const where={organizationId,projectId,...(status?{status}:{})};
  const [rows,total]=await Promise.all([tx.enterpriseNgoProjectIndicator.findMany({where,orderBy:[{periodStart:"desc"},{id:"asc"}],skip:(page-1)*20,take:20,select:{id:true,reference:true,metric:true,periodStart:true,periodEnd:true,target:true,status:true,revision:true}}),tx.enterpriseNgoProjectIndicator.count({where})]);
  const items=await Promise.all(rows.map(async row=>{
    const intervention={organizationId,status:"VERIFIED",occurredOn:{gte:row.periodStart,lte:row.periodEnd}};
    const actual=row.metric==="VERIFIED_INTERVENTIONS"?await tx.enterpriseNgoFieldIntervention.count({where:{...intervention,enrollment:{organizationId,projectId}}}):await tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,enrollments:{some:{organizationId,projectId,interventions:{some:intervention}}}}});
    return {...row,periodStart:formatEnterpriseBusinessDate(row.periodStart,"UTC"),periodEnd:formatEnterpriseBusinessDate(row.periodEnd,"UTC"),actual,progressPercent:Math.round(actual/row.target*10000)/100};
  }));
  const summary=await projectOutputSummary(tx,organizationId,userId,projectId,summaryPeriod);
  return {items,pagination:{page,pageSize:20,total,pageCount:Math.max(1,Math.ceil(total/20))},...summary,canWrite:access.canManage&&!project.archivedAt,canManage:access.canManage&&!project.archivedAt};
}
export async function setProjectIndicator(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,input:z.infer<typeof ngoIndicatorSchema>){
  const {project}=await projectContext(tx,organizationId,userId,projectId,true);
  if(project.archivedAt)throw new EnterpriseDomainError("NGO_INDICATOR_PROJECT_INVALID",409);
  const periodStart=new Date(input.periodStart+"T00:00:00.000Z"),periodEnd=new Date(input.periodEnd+"T00:00:00.000Z");
  const scope={organizationId,projectId,metric:input.metric,periodStart,periodEnd};
  const existing=input.indicatorId?await tx.enterpriseNgoProjectIndicator.findFirst({where:{organizationId,projectId,id:input.indicatorId}}):null;
  if(input.indicatorId&&!existing)throw new EnterpriseDomainError("NGO_INDICATOR_NOT_FOUND",404);
  if((existing?.revision??0)!==input.revision)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
  if(existing&&(existing.metric!==input.metric||existing.periodStart.getTime()!==periodStart.getTime()||existing.periodEnd.getTime()!==periodEnd.getTime()))throw new EnterpriseDomainError("NGO_INDICATOR_PERIOD_IMMUTABLE",409);
  if(existing?.target===input.target&&existing.status===input.status)return {id:existing.id,revision:existing.revision};
  let indicatorId:string;
  if(existing){
    const changed=await tx.enterpriseNgoProjectIndicator.updateMany({where:{organizationId,projectId,id:existing.id,revision:input.revision},data:{target:input.target,status:input.status,revision:{increment:1},updatedByUserId:userId}});
    if(changed.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
    indicatorId=existing.id;
  }else{
    if(await tx.enterpriseNgoProjectIndicator.findUnique({where:{organizationId_projectId_metric_periodStart_periodEnd:scope},select:{id:true}}))throw new EnterpriseDomainError("NGO_INDICATOR_DUPLICATE",409);
    const created=await tx.enterpriseNgoProjectIndicator.create({data:{...scope,reference:"IND-"+randomUUID().toUpperCase(),target:input.target,createdByUserId:userId},select:{id:true}});
    indicatorId=created.id;
  }
  await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_INDICATOR_SET",entity:"EnterpriseNgoProjectIndicator",entityId:indicatorId,beforeJson:{target:existing?.target??null,status:existing?.status??null},afterJson:{projectId,metric:input.metric,periodStart:input.periodStart,periodEnd:input.periodEnd,target:input.target,status:input.status,revision:input.revision+1}}});
  return {id:indicatorId,revision:input.revision+1};
}
