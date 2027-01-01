import { Prisma } from "@prisma/client";
import type { ActivityEntityType } from "@/components/activities/activity-types";
import type { Scope } from "@/lib/activities-context";
import type { ActivityFilters, ActivityView } from "@/lib/activities-workspace";

const sql = Prisma.sql;
const none = sql`NULL::text`;
type Source = {
  from: Prisma.Sql; access: Prisma.Sql; date?: Prisma.Sql; title?: Prisma.Sql;
  owner?: Prisma.Sql; context?: Prisma.Sql; body?: Prisma.Sql; priority?: Prisma.Sql;
  progress?: Prisma.Sql; extra?: Prisma.Sql;
};

// SQL fragments are constants. All identities and filter values are bound parameters.
// Only a minimal index is materialised. Detailed fields are retrieved on explicit focus.
export function activitySources(scope:Scope, f:ActivityFilters, focus?: string) {
  const e=scope.id, u=scope.userId, position=scope.position;
  const team=f.scope==="team" || Boolean(focus) || f.view==="reviews";
  const oversee=team && scope.executive;
  const ceo=team && position==="CEO";
  const legal=ceo || (team && ["LA","LEGAL_ADVISOR"].includes(position));
  const project=oversee || (team && position==="MPO");
  const tech=oversee || (team && position==="CTO");
  const fragments:Prisma.Sql[]=[];
  function add(kind:ActivityEntityType, views: ActivityView[], s:Source) {
    if(focus ? focus!==kind : f.view!=="all" && !views.includes(f.view)) return;
    fragments.push(sql`SELECT ${kind}::text AS kind, a.id, ${s.title??sql`a.title`} AS title,
      a.status, a."updatedAt" AS modified, ${s.date??sql`NULL::timestamp`} AS scheduled,
      ${s.owner??none} AS owner, ${s.context??none} AS context,
      ${s.priority??none} AS priority, ${s.progress??sql`NULL::int`} AS progress,
      ${focus && s.body ? s.body : none} AS body, ${s.extra??sql`'{}'::jsonb`} AS extra
      FROM ${s.from} WHERE (${s.access})`);
  }
  const participant=(field:Prisma.Sql)=>sql`${e}=ANY(regexp_split_to_array(COALESCE(${field},''),'[^A-Za-z0-9_-]+'))`;
  const own=sql`a."assigneeEmployeeId"=${e} OR a."responsibleEmployeeId"=${e}`;
  const taskRead=sql`${oversee} OR ${own} OR a."createdById"=${u}`;
  const canReview=sql`${scope.review} AND a."assigneeEmployeeId" IS DISTINCT FROM ${e}
    AND (a."assigneeEmployeeId" IS NOT NULL OR a."responsibleEmployeeId" IS DISTINCT FROM ${e})
    AND NOT EXISTS (SELECT 1 FROM "OperationalStatusTransition" tr
      WHERE tr."objectType"='TASK' AND tr."objectId"=a.id AND tr."toStatus"='PENDING_VALIDATION'
      AND tr."actorUserId"=${u} AND tr."createdAt"=(SELECT max(latest."createdAt") FROM "OperationalStatusTransition" latest
      WHERE latest."objectType"='TASK' AND latest."objectId"=a.id AND latest."toStatus"='PENDING_VALIDATION'))`;
  const prereq=sql`${oversee} OR p."assigneeEmployeeId"=${e} OR p."responsibleEmployeeId"=${e} OR p."createdById"=${u}`;
  add("TASK",["day","tasks","reviews","calendar","reports"],{
    from:sql`"CooTask" a LEFT JOIN "CooTask" p ON a."prerequisiteId"=p.id`,
    access:f.view==="reviews" && !focus ? sql`(${taskRead}) AND a.status='PENDING_VALIDATION' AND ${canReview}`:taskRead,
    date:sql`a."plannedDate"`,owner:sql`coalesce(a."assigneeName",a."responsibleName")`,
    context:sql`concat_ws(' · ',a."departmentName",a."deadlineTime",nullif(a."responsibleName",a."assigneeName"))`,
    body:sql`concat_ws(E'\n',a.description,a."managerComment",a."assigneeComment")`,priority:sql`a.priority`,progress:sql`a.progress`,
    extra:sql`jsonb_build_object('reason',a."blockerReason",'minutes',a."estimatedMinutes",
      'canExecute',${scope.manage} OR ${own},'canReview',${canReview},'canPlan',${scope.review}::boolean,
      'waiting',p.id IS NOT NULL AND p.status <> 'VALIDATED',
      'prerequisite',CASE WHEN ${prereq} THEN p.title END,
      'prerequisiteId',CASE WHEN ${prereq} THEN p.id END,
      'closed',a."closedAt",'source',a."sourceMeetingId")`,
  });
  if (!focus && ["day","reports","tasks"].includes(f.view)) return fragments;
  const operational:ActivityView[]=["projects"];
  add("OPERATION", operational, {from:sql`"CooOperation" a`,
    access:sql`${oversee} OR a."leadEmployeeId"=${e} OR ${participant(sql`a.collaborators`)} OR a."createdById"=${u}`,
    context:sql`a."pilotDepartmentName"`,owner:sql`a."leadEmployeeName"`,date:sql`a."dueDate"`,
    body:sql`concat_ws(E'\n',a.description,a.objectives,a.deliverables)`,priority:sql`a.priority`,progress:sql`a.progress`});
  add("BLOCKER",operational,{from:sql`"CooBlocker" a`,
    access:sql`${oversee} OR a."responsibleEmployeeId"=${e} OR a."createdById"=${u}`,
    context:sql`a."departmentName"`,owner:sql`a."responsibleName"`,date:sql`a."declaredAt"`,
    body:sql`concat_ws(E'\n',a.description,a.impact,a."correctiveAction")`,priority:sql`a.severity`});
  add("MEETING",["calendar"],{from:sql`"CooMeeting" a`,
    access:sql`${oversee} OR a."reportOwnerEmployeeId"=${e} OR ${participant(sql`a.participants`)} OR a."createdById"=${u}`,
    context:sql`concat_ws(' · ',a."meetingTime",a."departmentName")`,owner:sql`a."reportOwnerName"`,date:sql`a."meetingDate"`,
    body:sql`concat_ws(E'\n',a.agenda,a.decisions,a.minutes)`});
  add("DEPARTMENT_REQUEST",["requests"],{from:sql`"CooDepartmentRequest" a`,
    access:sql`${oversee} OR a."requesterEmployeeId"=${e} OR a."targetResponsibleEmployeeId"=${e}`,
    title:sql`a.subject`,owner:sql`a."targetResponsibleName"`,context:sql`concat_ws(' → ',a."requesterDepartmentName",a."targetDepartmentName")`,
    body:sql`concat_ws(E'\n',a.description,a."expectedResponse",a.comment)`,priority:sql`a.priority`,date:sql`a."dueDate"`});
  add("COLLAB_REQUEST",["requests","reviews","calendar"],{from:sql`"CollaboratorRequest" a`,
    access:!focus && f.view==="reviews" ? sql`a."targetEmployeeId"=${e} AND a."requestType"='VALIDATION'
      AND a.status IN ('SUBMITTED','IN_PROGRESS','WAITING_RESPONSE')`:sql`a."requesterEmployeeId"=${e} OR a."targetEmployeeId"=${e}`,
    owner:sql`a."targetName"`,context:sql`a."requesterName"`,date:sql`a."dueDate"`,priority:sql`a.priority`,body:sql`a.message`,
    extra:focus ? sql`jsonb_build_object('requestMessage',a.message,'requestResponse',a.response,'requesterName',a."requesterName",
      'targetName',a."targetName",'canRespond',a."targetEmployeeId"=${e},'attachments',a.attachments)`:undefined});
  add("REPORT",["procedures"],{from:sql`"CooOperationalReport" a`,
    access:sql`${oversee} OR a."employeeId"=${e} OR a."recipientEmployeeId"=${e}`,date:sql`a."periodEnd"`,
    context:sql`a."employeeName"`,owner:sql`a."recipientName"`,body:sql`concat_ws(E'\n',a.content,a.recommendations,a."mainBlockers")`,priority:sql`a.priority`});
  add("WORKFLOW",["procedures"],{from:sql`"CooWorkflow" a JOIN "CooWorkflowShare" s ON s."workflowId"=a.id`,
    access:sql`s."employeeId"=${e}`,title:sql`a.name`,context:sql`a."departmentName"`,date:sql`s."createdAt"`,
    body:sql`concat_ws(E'\n',s.instruction,a.steps,a.description)`});
  add("RECURRING",["procedures"],{from:sql`"CooRecurringTask" a`,access:sql`${oversee} OR ${own}`,
    owner:sql`a."assigneeName"`,date:sql`a."startDate"`,context:sql`a."departmentName"`,body:sql`a."taskTemplate"`,extra:sql`jsonb_build_object('frequency',a.frequency)`});
  add("CEO_OBJECTIVE",operational,{from:sql`"CeoObjective" a`,access:sql`${ceo} OR a."responsibleEmployeeId"=${e}`,
    owner:sql`a."responsibleName"`,priority:sql`a.priority`,date:sql`a."periodEnd"`,progress:sql`a.progress`,body:sql`concat_ws(E'\n',a.description,a.comments)`});
  add("CEO_SUPERVISION",operational,{from:sql`"CeoSupervisionLog" a`,access:sql`${ceo} OR a."employeeId"=${e} OR a."followUpResponsibleId"=${e}`,
    owner:sql`a."followUpResponsibleName"`,priority:sql`a.priority`,date:sql`a."logDate"`,body:sql`concat_ws(E'\n',a.description,a."expectedAction",a.comments)`});
  const mpo=sql`${project} OR ${e} IN (m."responsibleMpoId",m."ctoEmployeeId",m."cooEmployeeId",m."hrCfoEmployeeId",m."scoEmployeeId",m."ceoEmployeeId")`;
  add("MPO_PROJECT",operational,{from:sql`"MpoProject" a`,
    access:sql`${project} OR ${e} IN (a."responsibleMpoId",a."ctoEmployeeId",a."cooEmployeeId",a."hrCfoEmployeeId",a."scoEmployeeId",a."ceoEmployeeId") OR ${participant(sql`a.collaborators`)}`,
    owner:sql`a."responsibleMpoName"`,priority:sql`a.priority`,date:sql`a."dueDate"`,body:sql`concat_ws(E'\n',a."needDescription",a."expectedDeliverables",a.comments)`});
  add("MPO_RECORD",operational,{from:sql`"MpoProjectRecord" a LEFT JOIN "MpoProject" m ON m.id=a."projectId"`,
    access:sql`${mpo} OR ${e} IN (a."responsibleEmployeeId",a."targetEmployeeId")`,context:sql`m.title`,owner:sql`a."responsibleName"`,
    priority:sql`a.priority`,date:sql`a."dueDate"`,progress:sql`a.progress`,body:sql`concat_ws(E'\n',a.description,a.content,a.notes)`});
  add("CTO_PROJECT",operational,{from:sql`"CtoTechnicalProject" a LEFT JOIN "MpoProject" m ON m.id=a."mpoProjectId"`,
    access:sql`${tech} OR a."responsibleCtoId"=${e} OR ${participant(sql`a."technicalCollaborators"`)} OR ${e} IN (m."responsibleMpoId",m."ctoEmployeeId",m."scoEmployeeId",m."ceoEmployeeId")`,
    context:sql`m.title`,owner:sql`a."responsibleCtoName"`,priority:sql`a.priority`,date:sql`a."dueDate"`,body:sql`concat_ws(E'\n',a."technicalObjective",a."functionalSummary",a.comments)`});
  add("CTO_RECORD",operational,{from:sql`"CtoTechnicalRecord" a LEFT JOIN "CtoTechnicalProject" m ON m.id=a."technicalProjectId"`,
    access:sql`${tech} OR ${e} IN (a."responsibleEmployeeId",a."assigneeEmployeeId",m."responsibleCtoId") OR ${participant(sql`m."technicalCollaborators"`)}`,
    context:sql`m.title`,owner:sql`a."responsibleName"`,priority:sql`a.priority`,date:sql`a."dueDate"`,progress:sql`a.progress`,body:sql`concat_ws(E'\n',a.description,a.content,a.notes)`});
  if(oversee || position==="SCO") {
    const access=sql`TRUE`;
    add("SCO_PURCHASE_REQUEST",operational,{from:sql`"ScoPurchaseRequest" a`,access,owner:sql`a."requesterName"`,date:sql`a."neededBy"`,priority:sql`a.urgency`,body:sql`concat_ws(E'\n',a.justification,a.notes)`});
    add("SCO_VENDOR",operational,{from:sql`"ScoVendor" a`,access,title:sql`a.name`,context:sql`a.category`,priority:sql`a.criticality`,body:sql`concat_ws(E'\n',a."productsServices",a.notes)`});
    add("SCO_ASSET",operational,{from:sql`"ScoAsset" a`,access,title:sql`concat_ws(' · ',a.tag,a.name)`,owner:sql`a."assignedTo"`,context:sql`a."departmentName"`,body:sql`concat_ws(E'\n',a.notes,a."maintenanceHistory",a."assignmentHistory")`});
    add("SCO_INVENTORY",operational,{from:sql`"ScoInventoryItem" a`,access,title:sql`a.name`,owner:sql`a."ownerName"`,context:sql`concat_ws(' ',a.quantity,a.unit,a.location)`,body:sql`a.notes`});
    add("SCO_LOGISTICS",operational,{from:sql`"ScoLogisticsEvent" a`,access,date:sql`a."eventDate"`,owner:sql`a."ownerName"`,context:sql`a.location`,body:sql`concat_ws(E'\n',a.notes,a."logisticsNeeds",a."requiredMaterial")`});
  }
  const author=sql`${legal} OR a."createdById"=${u}`;
  add("LEGAL_CASE",operational,{from:sql`"LegalCase" a`,access:sql`${author} OR ${e} IN (a."requesterEmployeeId",a."responsibleLegalId")`,owner:sql`a."responsibleLegalName"`,date:sql`a."dueDate"`,priority:sql`a.priority`,body:sql`concat_ws(E'\n',a.description,a."legalDecision",a.comments)`});
  add("LEGAL_CONTRACT",operational,{from:sql`"LegalContract" a`,access:sql`${author} OR a."internalResponsibleId"=${e}`,context:sql`a.counterparty`,date:sql`a."endDate"`,body:sql`concat_ws(E'\n',a."legalValidation",a.comments)`,extra:focus?sql`jsonb_build_object('href',a."documentUrl")`:undefined});
  add("LEGAL_TEMPLATE",["procedures"],{from:sql`"LegalTemplate" a`,access:sql`${legal} OR a."authorId"=${e}`,title:sql`a.name`,owner:sql`a."authorName"`,body:sql`concat_ws(E'\n',a.description,a.content,a.comments)`});
  add("LEGAL_RISK",operational,{from:sql`"LegalRisk" a`,access:sql`${author} OR a."responsibleEmployeeId"=${e}`,date:sql`a."dueDate"`,priority:sql`a."riskLevel"`,body:sql`concat_ws(E'\n',a.description,a."potentialImpact",a."correctiveMeasure")`});
  add("LEGAL_DOCUMENT",operational,{from:sql`"LegalDocument" a`,access:sql`${legal} OR (a."confidentialityLevel"='INTERNAL_PUBLIC' AND a."createdById"=${u})`,date:sql`a."expirationDate"`,body:sql`a.comments`,extra:focus?sql`jsonb_build_object('href',a."fileUrl")`:undefined});
  add("LEGAL_DISPUTE",operational,{from:sql`"LegalDispute" a`,access:sql`${author} OR a."followUpResponsibleId"=${e}`,date:sql`a."dueDate"`,context:sql`a.counterparty`,priority:sql`a."riskLevel"`,body:sql`concat_ws(E'\n',a.description,a."nextAction",a.comments)`});
  add("LEGAL_REQUEST",operational,{from:sql`"LegalRequest" a`,access:sql`${author} OR a."requesterEmployeeId"=${e}`,title:sql`a.subject`,date:sql`a."desiredDueDate"`,priority:sql`a.priority`,body:sql`concat_ws(E'\n',a.description,a."legalResponse",a.comments)`,extra:focus?sql`jsonb_build_object('href',a."documentUrl")`:undefined});
  add("LEGAL_REPORT",["procedures"],{from:sql`"LegalReport" a`,access:sql`${legal} OR a."responsibleLegalId"=${e}`,date:sql`a."periodEnd"`,priority:sql`a.priority`,body:sql`concat_ws(E'\n',a.content,a.recommendations)`,extra:focus?sql`jsonb_build_object('href',a."attachmentUrl")`:undefined});
  return fragments;
}
