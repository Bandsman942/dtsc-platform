import {getNgoFundingPortfolioSummary} from "@/lib/enterprise/ngo/funding-portfolio-summary";
import {getNgoBudgetExecutionSummary} from "@/lib/enterprise/ngo/budget-execution-summary";
import {ngoFieldFeedbackSummary} from "@/lib/enterprise/ngo/field-feedback";
import {ngoFieldIssueLabel} from "@/lib/enterprise/ngo/field-feedback-policy";
import {randomUUID} from "node:crypto";
import {Prisma} from "@prisma/client";
import {z} from "zod";
import {EnterpriseDomainError} from "@/lib/enterprise/common/errors";
import {assertBeneficiaryAccess} from "@/lib/enterprise/ngo/beneficiaries";
import {formatEnterpriseBusinessDate,getEnterpriseBusinessContext} from "@/lib/enterprise/business-context";
import {resolveEnterpriseModuleCapabilities} from "@/lib/enterprise/module-access";
import {isNonprofitProjectType,NONPROFIT_PROJECT_TYPES} from "@/lib/enterprise/sector-experience";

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
export const ngoIndicatorFrameworkSchema=z.object({
 action:z.literal("SET_PROJECT_INDICATOR_FRAMEWORK"),indicatorId:id,revision:z.number().int().positive(),
 outputStatement:z.string().trim().min(5).max(500),expectedOutcome:z.string().trim().min(5).max(500),
 assumptions:z.string().trim().min(5).max(1000),reason:z.string().trim().min(5).max(500),
 baseline:z.object({periodStart:date,periodEnd:date}).strict().refine(v=>v.periodStart<=v.periodEnd).nullable(),
}).strict();
const frameworkFields={outputStatement:true,expectedOutcome:true,assumptions:true,baselinePeriodStart:true,baselinePeriodEnd:true,baselineValue:true,baselineCapturedAt:true} satisfies Prisma.EnterpriseNgoProjectIndicatorSelect;
type FrameworkFields={outputStatement:string|null;expectedOutcome:string|null;assumptions:string|null;baselinePeriodStart:Date|null;baselinePeriodEnd:Date|null;baselineValue:number|null;baselineCapturedAt:Date|null};
export type NgoIndicatorBaseline={periodStart:string;periodEnd:string;value:number;capturedAt:string};
function baselineProjection(row:FrameworkFields):NgoIndicatorBaseline|null{
 if(row.baselinePeriodStart===null&&row.baselinePeriodEnd===null&&row.baselineValue===null&&row.baselineCapturedAt===null)return null;
 if(!row.baselinePeriodStart||!row.baselinePeriodEnd||row.baselineValue===null||!row.baselineCapturedAt)throw new EnterpriseDomainError("NGO_INDICATOR_BASELINE_INVALID",409);
 return {periodStart:formatEnterpriseBusinessDate(row.baselinePeriodStart,"UTC"),periodEnd:formatEnterpriseBusinessDate(row.baselinePeriodEnd,"UTC"),value:row.baselineValue,capturedAt:row.baselineCapturedAt.toISOString()};
}
function frameworkProjection(row:FrameworkFields){
 return {outputStatement:row.outputStatement,expectedOutcome:row.expectedOutcome,assumptions:row.assumptions,baseline:baselineProjection(row)};
}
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
type OutputScope={projectId:string;programId?:never}|{programId:string;projectId?:never};
function outputEnrollmentScope(organizationId:string,scope:OutputScope):Prisma.EnterpriseNgoBeneficiaryEnrollmentWhereInput {
  return scope.projectId!==undefined?{organizationId,projectId:scope.projectId}:{organizationId,project:{organizationId,programId:scope.programId,projectType:{in:[...NONPROFIT_PROJECT_TYPES]}}};
}
async function distributionSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,scope:OutputScope,period:SummaryPeriod){
  const rights=await resolveEnterpriseModuleCapabilities({db:tx,organizationId,userId,moduleCode:"INVENTORY_LOGISTICS"});
  if(!rights.canRead)return null;
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  const range=period.periodStart&&period.periodEnd?Prisma.sql`AND (d."decidedAt" AT TIME ZONE 'UTC' AT TIME ZONE ${timezone})::date BETWEEN ${period.periodStart}::date AND ${period.periodEnd}::date`:Prisma.empty;
  const projectFilter=scope.projectId!==undefined?Prisma.sql`e."projectId"=${scope.projectId}`:Prisma.sql`p."programId"=${scope.programId} AND p."projectType" IN (${Prisma.join([...NONPROFIT_PROJECT_TYPES])})`;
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
      JOIN "EnterpriseProject" p ON p."organizationId"=e."organizationId" AND p."id"=e."projectId"
      LEFT JOIN "EnterpriseStockMovement" m ON m."organizationId"=d."organizationId" AND m."id"=d."stockMovementId"
      WHERE d."organizationId"=${organizationId} AND ${projectFilter}
        AND d."status"='DISTRIBUTED' ${range}
    )
    SELECT COUNT(*) FILTER(WHERE valid IS TRUE)::int AS confirmed,
      COUNT(*) FILTER(WHERE valid IS NOT TRUE)::int AS inconsistent,
      COUNT(DISTINCT "beneficiaryId") FILTER(WHERE valid IS TRUE)::int AS "distinctProfiles"
    FROM scoped
  `);
  return rows[0];
}
// The same exact, tenant-scoped actuals feed both the paginated editor and the report.
// A bounded set of target IDs is read in one SQL statement, not one request per target.
async function indicatorActuals(tx:Prisma.TransactionClient,organizationId:string,ids:readonly string[]){
 if(!ids.length)return new Map<string,number>();
 const rows=await tx.$queryRaw<{id:string;actual:number}[]>(Prisma.sql`
  SELECT i.id, CASE WHEN i.metric='VERIFIED_INTERVENTIONS' THEN COUNT(f.id)::int
    ELSE COUNT(DISTINCT CASE WHEN f.id IS NOT NULL THEN e."beneficiaryId" END)::int END AS actual
  FROM "EnterpriseNgoProjectIndicator" i
  LEFT JOIN "EnterpriseNgoBeneficiaryEnrollment" e ON e."organizationId"=i."organizationId" AND e."projectId"=i."projectId"
  LEFT JOIN "EnterpriseNgoFieldIntervention" f ON f."organizationId"=e."organizationId" AND f."enrollmentId"=e.id
    AND f.status='VERIFIED' AND f."occurredOn" BETWEEN i."periodStart" AND i."periodEnd"
  WHERE i."organizationId"=${organizationId} AND i.id IN (${Prisma.join([...ids])})
  GROUP BY i.id,i.metric
 `);
 return new Map(rows.map(row=>[row.id,row.actual]));
}
function requireActual(actuals:Map<string,number>,id:string){
 const actual=actuals.get(id);
 if(actual===undefined)throw new EnterpriseDomainError("NGO_INDICATOR_NOT_FOUND",409);
 return actual;
}
export type NgoTargetProgressRow={reference:string;projectReference:string;metric:string;periodStart:string;periodEnd:string;target:number;actual:number;progressPercent:number;baseline:NgoIndicatorBaseline|null;frameworkComplete:boolean};
export type NgoTargetProgressSummary={status:"READY";rows:NgoTargetProgressRow[]}|{status:"LIMIT_EXCEEDED";rows:[]};
// Counts only the fully included active targets. No narrative or identifying
// beneficiary data is returned; missing baselines are never treated as zero.
export function getNgoTargetQuality(summary:NgoTargetProgressSummary){
 if(summary.status!=="READY")return null;
 const rows=summary.rows;
 return {total:rows.length,frameworkComplete:rows.filter(row=>row.frameworkComplete).length,baselineAvailable:rows.filter(row=>row.baseline!==null).length,
  readyForReview:rows.filter(row=>row.frameworkComplete&&row.baseline!==null).length,
  missingFramework:rows.filter(row=>!row.frameworkComplete).length,missingBaseline:rows.filter(row=>row.baseline===null).length};
}
const targetSummaryLimit=200;
async function targetProgressSummary(tx:Prisma.TransactionClient,organizationId:string,scope:OutputScope,period:SummaryPeriod):Promise<NgoTargetProgressSummary>{
 const projectFilter=scope.projectId!==undefined?{projectId:scope.projectId}:{project:{organizationId,programId:scope.programId,projectType:{in:[...NONPROFIT_PROJECT_TYPES]}}};
 // Only fully included active target periods; a partial interval is not a proportional target.
 const range=period.periodStart&&period.periodEnd?{periodStart:{gte:new Date(period.periodStart+"T00:00:00.000Z")},periodEnd:{lte:new Date(period.periodEnd+"T00:00:00.000Z")}}:{};
 const rows=await tx.enterpriseNgoProjectIndicator.findMany({
  where:{organizationId,status:"ACTIVE",...projectFilter,...range},
  select:{id:true,reference:true,metric:true,periodStart:true,periodEnd:true,target:true,...frameworkFields,project:{select:{reference:true}}},
  orderBy:[{periodStart:"asc"},{reference:"asc"},{id:"asc"}],take:targetSummaryLimit+1,
 });
 if(rows.length>targetSummaryLimit)return {status:"LIMIT_EXCEEDED",rows:[]};
 const actuals=await indicatorActuals(tx,organizationId,rows.map(row=>row.id));
 return {status:"READY",rows:rows.map(row=>{
  const actual=requireActual(actuals,row.id);
  return {reference:row.reference,projectReference:row.project.reference,metric:row.metric,periodStart:formatEnterpriseBusinessDate(row.periodStart,"UTC"),periodEnd:formatEnterpriseBusinessDate(row.periodEnd,"UTC"),target:row.target,actual,progressPercent:Math.round(actual/row.target*10000)/100,baseline:baselineProjection(row),frameworkComplete:!!(row.outputStatement?.trim()&&row.expectedOutcome?.trim()&&row.assumptions?.trim())};
 })};
}
// Scope-wide, non-nominative counts; deduplicate profiles across projects in SQL.
async function outputSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,outputScope:OutputScope,summaryPeriod:SummaryPeriod){
  const range=summaryPeriod.periodStart&&summaryPeriod.periodEnd?{occurredOn:{gte:new Date(summaryPeriod.periodStart+"T00:00:00.000Z"),lte:new Date(summaryPeriod.periodEnd+"T00:00:00.000Z")}}:{};
  const enrollment=outputEnrollmentScope(organizationId,outputScope);
  const scope={organizationId,...range,enrollment};
  const [groups,distinctServedProfiles,distributions,fieldFeedback,budgetExecution,fundingPortfolio,targetProgress]=await Promise.all([
    tx.enterpriseNgoFieldIntervention.groupBy({by:["kind","status"],where:scope,_count:{_all:true}}),
    tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,enrollments:{some:{...enrollment,interventions:{some:{organizationId,...range,status:"VERIFIED"}}}}}}),
    distributionSummary(tx,organizationId,userId,outputScope,summaryPeriod),
    ngoFieldFeedbackSummary(tx,organizationId,outputScope.projectId!==undefined?{projectId:outputScope.projectId}:{programId:outputScope.programId!}),
    getNgoBudgetExecutionSummary(tx,organizationId,userId,outputScope.projectId!==undefined?{projectId:outputScope.projectId}:{programId:outputScope.programId!}),
    getNgoFundingPortfolioSummary(tx,organizationId,userId,outputScope.projectId!==undefined?{projectId:outputScope.projectId}:{programId:outputScope.programId!}),
    targetProgressSummary(tx,organizationId,outputScope,summaryPeriod),
  ]);
  const count=(status:string,kind?:string)=>groups.filter(g=>g.status===status&&(!kind||g.kind===kind)).reduce((n,g)=>n+g._count._all,0);
  const byKind=interventionKinds.map(kind=>({kind,reported:count("REPORTED",kind),verified:count("VERIFIED",kind),voided:count("VOIDED",kind)}));
  return {metrics:{reported:count("REPORTED"),verified:count("VERIFIED"),voided:count("VOIDED"),distinctServedProfiles},byKind,distributions,fieldFeedback,budgetExecution,fundingPortfolio,targetProgress,summaryPeriod:{periodStart:summaryPeriod.periodStart??null,periodEnd:summaryPeriod.periodEnd??null}};
}
export async function getProjectOutputSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,period:SummaryPeriod={}){
  await projectContext(tx,organizationId,userId,projectId,false);
  return outputSummary(tx,organizationId,userId,{projectId},ngoIndicatorSummaryPeriodSchema.parse(period));
}
/** Uses current program membership, includes archived projects for historical
 * completeness, and excludes direct enrollments without a verified service.
 * This is a live aggregate, not a frozen donor report or impact measurement. */
export async function getProgramOutputSummary(tx:Prisma.TransactionClient,organizationId:string,userId:string,programId:string,period:SummaryPeriod={}){
  await assertBeneficiaryAccess(tx,organizationId,userId,"read");
  const program=await tx.enterpriseNgoProgram.findFirst({where:{organizationId,id:programId},select:{id:true}});
  if(!program)throw new EnterpriseDomainError("NGO_PROGRAM_NOT_FOUND",404);
  const where={organizationId,programId,projectType:{in:[...NONPROFIT_PROJECT_TYPES]}};
  const [summary,projectCount,archivedProjectCount]=await Promise.all([
    outputSummary(tx,organizationId,userId,{programId},ngoIndicatorSummaryPeriodSchema.parse(period)),
    tx.enterpriseProject.count({where}),
    tx.enterpriseProject.count({where:{...where,archivedAt:{not:null}}}),
  ]);
  return {...summary,projectCount,archivedProjectCount};
}
export function programOutputCsv(summary:Awaited<ReturnType<typeof getProgramOutputSummary>>,locale:"fr"|"en"){
  const fr=locale==="fr";
  const heading=[
    [fr?"Bilan des réalisations du programme":"Program output summary"],
    [fr?"Projets actuellement rattachés (archives incluses)":"Currently linked projects (including archived)",summary.projectCount],
    [fr?"Projets archivés inclus":"Archived projects included",summary.archivedProjectCount],
    [fr?"Périmètre actuel, non figé. Les inscriptions directes sans service vérifié ne sont pas des réalisations.":"Current scope, not frozen. Direct enrollments without verified service are not outputs."],
  ];
  return "\uFEFF"+heading.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(";")).join("\r\n")+"\r\n"+projectOutputCsv(summary,locale).slice(1);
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
    [tr("Interventions non annulées (à vérifier + vérifiées)","Non-voided interventions (pending + verified)"),summary.metrics.reported+summary.metrics.verified],
    [tr("Part vérifiée des interventions non annulées (%)","Verified share of non-voided interventions (%)"),summary.metrics.reported+summary.metrics.verified>0?(100*summary.metrics.verified/(summary.metrics.reported+summary.metrics.verified)).toFixed(2):""],
    [tr("Interventions non annulées restant à vérifier","Non-voided interventions awaiting review"),summary.metrics.reported],
    [tr("Dossiers distincts accompagnés","Distinct served records"),summary.metrics.distinctServedProfiles],
    [tr("Les dossiers distincts ne sont pas une mesure d’impact. Statuts actuels.","Distinct records are not an impact measure. Current statuses.")],
    ...(summary.distributions?[
      [tr("Distributions concordantes","Consistent deliveries"),summary.distributions.confirmed],
      [tr("Distributions à vérifier","Deliveries to review"),summary.distributions.inconsistent],
      [tr("Dossiers distincts ayant reçu des biens","Distinct recipient records"),summary.distributions.distinctProfiles],
      [tr("Distributions selon la date de confirmation locale ; ne pas additionner les dossiers aux interventions.","Deliveries by local confirmation date; do not add recipient records to intervention records.")],
    ]:[[tr("Bilan des distributions non accessible avec les droits Stock.","Distribution summary unavailable with Inventory permissions.")]]),
    [tr("Retours terrain — statuts actuels, tout l’historique, indépendants de la période","Field feedback — current statuses, all history, independent of period")],
    [tr("Catégorie","Category"),tr("Ouverts","Open"),tr("Résolus","Resolved"),tr("Clôturés","Closed"),tr("Autres statuts","Other statuses")],
    ...summary.fieldFeedback.rows.map(row=>[ngoFieldIssueLabel(row.kind,locale),row.open,row.resolved,row.closed,row.other]),
  ];
  rows.push([tr("Objectifs actifs — périodes entières incluses, sans addition des cibles","Active targets — fully included periods, no target summation")]);
  if(summary.targetProgress.status==="LIMIT_EXCEEDED")rows.push([tr("Plus de 200 objectifs : réduisez la période","More than 200 targets: narrow the period")]);
  else{
    const safeText=(value:string)=>/^[\s]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
    const quality=getNgoTargetQuality(summary.targetProgress);
    if(quality)rows.push(
      [tr("Objectifs actifs dans le périmètre","Active targets in scope"),quality.total],
      [tr("Cadre de résultats renseigné","Results framework complete"),quality.frameworkComplete],
      [tr("Référence initiale disponible","Baseline available"),quality.baselineAvailable],
      [tr("Cadre et référence disponibles pour revue","Framework and baseline available for review"),quality.readyForReview],
      [tr("Cadre manquant","Missing framework"),quality.missingFramework],
      [tr("Référence initiale manquante","Missing baseline"),quality.missingBaseline],
      [tr("Contrôle de complétude documentaire, pas une validation d’impact.","Documentary completeness check, not impact validation.")]);
    rows.push([tr("Projet","Project"),tr("Référence","Reference"),tr("Indicateur","Indicator"),tr("Début","Start"),tr("Fin","End"),tr("Cible","Target"),tr("Réalisé","Actual"),tr("Progression (%)","Progress (%)"),tr("Référence initiale : début","Baseline start"),tr("Référence initiale : fin","Baseline end"),tr("Valeur initiale figée","Captured baseline"),tr("Capture UTC","Capture UTC"),tr("Cadre renseigné","Framework complete")]);
    for(const row of summary.targetProgress.rows)rows.push([safeText(row.projectReference),safeText(row.reference),row.metric==="VERIFIED_INTERVENTIONS"?tr("Interventions vérifiées","Verified interventions"):tr("Dossiers distincts accompagnés","Distinct served records"),row.periodStart,row.periodEnd,row.target,row.actual,row.progressPercent,row.baseline?.periodStart??"",row.baseline?.periodEnd??"",row.baseline?.value??"",row.baseline?.capturedAt??"",row.frameworkComplete?tr("Oui","Yes"):tr("Non","No")]);
    rows.push([tr("Référence initiale capturée sur une période antérieure avec les données vérifiées à la capture. Ne pas additionner à la cible ni au réalisé; les durées peuvent différer. Aucune mesure causale.","Baseline captured from verified data in a prior period at capture time. Do not add to target or actual; period lengths can differ. No causal measurement.")]);
  }
  rows.push([tr("Exécution budgétaire — toutes périodes, par version, sans cumul des scénarios","Budget execution — all periods, per version, no scenario totals")]);
  if(!summary.budgetExecution)rows.push([tr("Accès Finance Budget requis","Finance Budget access required")]);
  else if(summary.budgetExecution.status==="LIMIT_EXCEEDED")rows.push([tr("Plus de 200 versions, résultat non disponible","More than 200 versions, result unavailable")]);
  else{
    rows.push(["reference","title","status","scenario","version","archived","currency","period_start","period_end","line_count","project_count","anomaly_lines","planned","remaining_commitments","approved_expenses","available"]);
    const safeText=(value:string)=>/^[\s]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
    for(const row of summary.budgetExecution.rows)rows.push([safeText(row.reference),safeText(row.title),safeText(row.status),safeText(row.scenario),row.version,row.archived?"1":"0",safeText(row.currency),row.periodStart,row.periodEnd,row.lineCount,row.projectCount,row.anomalyLines,row.planned,row.remainingCommitments??"",row.approvedExpenses??"",row.available??""]);
  }
  rows.push([tr("Portefeuille de financements — ventilations actuelles toutes périodes, pas un solde de fonds","Funding portfolio — current allocations all periods, not a fund balance")]);
  if(!summary.fundingPortfolio)rows.push([tr("Accès Contrats et Finance Budget requis","Contracts and Finance Budget access required")]);
  else if(summary.fundingPortfolio.status==="LIMIT_EXCEEDED")rows.push([tr("Plus de 200 conventions, résultat non disponible","More than 200 agreements, result unavailable")]);
  else{
    const safeText=(value:string)=>/^[\s]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
    rows.push(["reference","title","status","archived","restriction","currency","projects","anomaly_projects","project_allocations","budget_allocations","not_allocated_to_lines","attributions_count","attributions_anomalies","consistent_attributions","remaining_budget_allocation","whole_agreement_linked_credits","whole_agreement_matched_credits","whole_agreement_returns","whole_agreement_documentary_net","bank_anomalies","bank_over_ceiling","canonical_verified_credits","canonical_verified_returns","canonical_verified_net","canonical_verified_lines","canonical_unverified_lines"]);
    for(const row of summary.fundingPortfolio.rows)rows.push([safeText(row.reference),safeText(row.title),safeText(row.status),row.archived?"1":"0",safeText(row.restriction??""),safeText(row.currency??""),row.projects,row.anomalyProjects,row.allocated??"",row.budgetAllocated??"",row.notAllocatedToLines??"",row.expenseAttribution?.count??"",row.expenseAttribution?.anomalyCount??"",row.expenseAttribution?.consistent??"",row.expenseAttribution?.remainingBudgetAllocation??"",row.bankEvidence?.linked??"",row.bankEvidence?.matched??"",row.bankEvidence?.returned??"",row.bankEvidence?.net??"",row.bankEvidence?.anomalies??"",row.bankEvidence?String(row.bankEvidence.overCeiling):"",row.canonicalBankProof?.qualifiedCredits??"",row.canonicalBankProof?.qualifiedReturns??"",row.canonicalBankProof?.qualifiedNet??"",row.canonicalBankProof?.qualifiedLines??"",row.canonicalBankProof?.unqualifiedLines??""]);
  }
  return "\uFEFF"+rows.map(row=>row.map(value=>'"'+String(value).replace(/"/g,'""')+'"').join(";")).join("\r\n")+"\r\n";
}
export async function listProjectIndicators(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,page:number,status:string,period:SummaryPeriod={}){
  const summaryPeriod=ngoIndicatorSummaryPeriodSchema.parse(period);
  const {access,project}=await projectContext(tx,organizationId,userId,projectId,false);
  const where={organizationId,projectId,...(status?{status}:{})};
  const [rows,total]=await Promise.all([tx.enterpriseNgoProjectIndicator.findMany({where,orderBy:[{periodStart:"desc"},{id:"asc"}],skip:(page-1)*20,take:20,select:{id:true,reference:true,metric:true,periodStart:true,periodEnd:true,target:true,status:true,revision:true,...frameworkFields}}),tx.enterpriseNgoProjectIndicator.count({where})]);
  const actuals=await indicatorActuals(tx,organizationId,rows.map(row=>row.id));
  const items=rows.map(row=>{
    const actual=requireActual(actuals,row.id);
    const {outputStatement,expectedOutcome,assumptions,baselinePeriodStart,baselinePeriodEnd,baselineValue,baselineCapturedAt,...identity}=row;
    return {...identity,framework:frameworkProjection({outputStatement,expectedOutcome,assumptions,baselinePeriodStart,baselinePeriodEnd,baselineValue,baselineCapturedAt}),periodStart:formatEnterpriseBusinessDate(row.periodStart,"UTC"),periodEnd:formatEnterpriseBusinessDate(row.periodEnd,"UTC"),actual,progressPercent:Math.round(actual/row.target*10000)/100};
  });
  const summary=await outputSummary(tx,organizationId,userId,{projectId},summaryPeriod);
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

/** Document the intended result chain, not an observed outcome. The baseline
 * is an explicit snapshot of a prior period using the same canonical metric.
 * No user-provided actual, baseline amount or outcome assertion is accepted. */
export async function setProjectIndicatorFramework(tx:Prisma.TransactionClient,organizationId:string,userId:string,projectId:string,input:z.infer<typeof ngoIndicatorFrameworkSchema>){
 const {project}=await projectContext(tx,organizationId,userId,projectId,true);
 if(project.archivedAt)throw new EnterpriseDomainError("NGO_INDICATOR_PROJECT_INVALID",409);
 const row=await tx.enterpriseNgoProjectIndicator.findFirst({where:{organizationId,projectId,id:input.indicatorId}});
 if(!row)throw new EnterpriseDomainError("NGO_INDICATOR_NOT_FOUND",404);
 if(row.revision!==input.revision||row.status!=="ACTIVE")throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const capturedAt=new Date();
 let baseline: NgoIndicatorBaseline|null=null;
 if(input.baseline){
  const {timezone}=await getEnterpriseBusinessContext(tx,organizationId);
  const today=formatEnterpriseBusinessDate(capturedAt,timezone);
  if(input.baseline.periodEnd>=formatEnterpriseBusinessDate(row.periodStart,"UTC")||input.baseline.periodEnd>=today)throw new EnterpriseDomainError("NGO_INDICATOR_BASELINE_INVALID",409);
  const dateRange={gte:new Date(input.baseline.periodStart+"T00:00:00.000Z"),lte:new Date(input.baseline.periodEnd+"T00:00:00.000Z")};
  const enrollment={organizationId,projectId};
  const scope={organizationId,status:"VERIFIED",occurredOn:dateRange};
  const value=row.metric==="VERIFIED_INTERVENTIONS"
   ?await tx.enterpriseNgoFieldIntervention.count({where:{...scope,enrollment}})
   :await tx.enterpriseNgoBeneficiaryProfile.count({where:{organizationId,enrollments:{some:{...enrollment,interventions:{some:scope}}}}});
  baseline={...input.baseline,value,capturedAt:capturedAt.toISOString()};
 }
 const values={outputStatement:input.outputStatement,expectedOutcome:input.expectedOutcome,assumptions:input.assumptions,
  baselinePeriodStart:baseline?new Date(baseline.periodStart+"T00:00:00.000Z"):null,
  baselinePeriodEnd:baseline?new Date(baseline.periodEnd+"T00:00:00.000Z"):null,
  baselineValue:baseline?.value??null,baselineCapturedAt:baseline?capturedAt:null};
 const updated=await tx.enterpriseNgoProjectIndicator.updateMany({where:{organizationId,projectId,id:row.id,revision:input.revision,status:"ACTIVE"},data:{...values,revision:{increment:1},updatedByUserId:userId}});
 if(updated.count!==1)throw new EnterpriseDomainError("REVISION_CONFLICT",409);
 const framework=frameworkProjection(values);
 await tx.auditLog.create({data:{organizationId,userId,action:"ENTERPRISE_NGO_INDICATOR_FRAMEWORK_SET",entity:"EnterpriseNgoProjectIndicator",entityId:row.id,beforeJson:{...frameworkProjection(row),revision:row.revision},afterJson:{...framework,revision:row.revision+1,reason:input.reason}}});
 return {id:row.id,revision:row.revision+1,framework};
}
