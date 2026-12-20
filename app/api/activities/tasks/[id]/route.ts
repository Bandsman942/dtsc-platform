import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { activityScope } from "@/lib/activities-context";
import { allowedTaskSteps, liveStates } from "@/lib/activities-workspace";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { activitiesNotificationTarget } from "@/lib/notification-targets";
import { notifyUsers } from "@/lib/notifications";
import { getOperationalActor, resolveOperationalObjectAccess } from "@/lib/operational-access";
import { syncDerivedOperationalProgress, validateOperationalClosure } from "@/lib/operational-progress";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

type Params = { params: Promise<{ id: string }> };
const change = z.object({
  revision:z.string().datetime(),
  status:z.enum(["IN_PROGRESS","BLOCKED","COMPLETED","PENDING_VALIDATION","REJECTED","VALIDATED"]),
  blockerReason:z.string().trim().max(1000).optional(),
  assigneeComment:z.string().trim().max(1500).optional(),
}).strict();
const planning = z.object({
  revision:z.string().datetime(),
  estimatedMinutes:z.number().int().positive().max(525600).nullable(),
  prerequisiteId:z.string().regex(/^[\w-]{1,160}$/).nullable(),
}).strict();
const payload=z.union([change,planning]);

export async function PATCH(req:Request,{params}:Params) {
  const startedAt=Date.now();
  if(!isSameOriginRequest(req)) return NextResponse.json({error:"Forbidden"},{status:403});
  const user=await getCurrentUser();
  if(!user) return NextResponse.json({error:"Unauthorized"},{status:401});
  const reject=async (statusCode:number,error:string)=>{
    await writeApiLog({request:req,statusCode,userId:user.id,startedAt,metadata:{error}});
    return NextResponse.json({error},{status:statusCode});
  };
  const limit=await rateLimit(getRateLimitKey(req,`activity-task-transition:${user.id}`),180,3600);
  if(!limit.ok) return reject(429,"RATE_LIMIT");
  const scope=await activityScope(user);
  if(!scope) return reject(403,"Forbidden");
  const {id}=await params;
  const parsed=payload.safeParse(await req.json().catch(()=>null));
  if(!parsed.success) return reject(400,"INVALID_TASK");
  const data=parsed.data;
  const actor=await getOperationalActor(user);
  const access=await resolveOperationalObjectAccess({actor,objectType:"TASK",objectId:id,action:"status"});
  // Seul le collaborateur assigné ou responsable peut exécuter hors délégation et supervision.
  if(!access.allowed) return reject(403,"Forbidden");
  const task=await prisma.cooTask.findUnique({where:{id}});
  if(!task || (!scope.executive && ![task.assigneeEmployeeId,task.responsibleEmployeeId].includes(scope.id)
      && task.createdById!==user.id)) return reject(403,"Forbidden");
  const canExecute=scope.manage || [task.assigneeEmployeeId,task.responsibleEmployeeId].includes(scope.id);
  const next="status" in data ? data.status:null;
  const decision=next==="VALIDATED" || next==="REJECTED";
  const reason="status" in data ? data.blockerReason || data.assigneeComment : undefined;
  const canReview=scope.review && (task.assigneeEmployeeId??task.responsibleEmployeeId)!==scope.id;
  if(task.updatedAt.toISOString()!==data.revision) return reject(409,"CONCURRENT_UPDATE");
  if(next && !allowedTaskSteps(task.status,canExecute,canReview).includes(next)) return reject(403,"INVALID_STEP");
  if(!next && (!scope.review || !liveStates.includes(task.status))) return reject(403,"Forbidden");
  if((next==="BLOCKED" || next==="REJECTED") && !reason) return reject(400,"REASON_REQUIRED");
  try {
    const result=await prisma.$transaction(async tx=>{
      const where={id,updatedAt:task.updatedAt,status:task.status};
      if(!("status" in data)){
        if(data.prerequisiteId){
          // UNION (distinct) terminates even if an imported graph already contains a cycle.
          const [check]=await tx.$queryRaw<{cycle:boolean;exists:boolean}[]>`WITH RECURSIVE chain AS (
            SELECT id,"prerequisiteId" FROM "CooTask" WHERE id=${data.prerequisiteId}
            UNION SELECT a.id,a."prerequisiteId" FROM "CooTask" a JOIN chain c ON a.id=c."prerequisiteId"
          ) SELECT EXISTS(SELECT 1 FROM chain WHERE id=${id}) AS cycle, EXISTS(SELECT 1 FROM chain) AS "exists"`;
          if(!check.exists || check.cycle) return "INVALID_DEPENDENCY";
        }
        const saved=await tx.cooTask.updateMany({where,data:{estimatedMinutes:data.estimatedMinutes,prerequisiteId:data.prerequisiteId}});
        return saved.count===1 ? null : "CONCURRENT_UPDATE";
      }
      if(decision) {
        const submitted=await tx.operationalStatusTransition.findFirst({
          where:{objectType:"TASK",objectId:id,toStatus:"PENDING_VALIDATION"},orderBy:[{createdAt:"desc"},{id:"desc"}],
        });
        if(submitted?.actorUserId===user.id) return "SELF_REVIEW";
      }
      const status=data.status;
      if(task.prerequisiteId && status!=="BLOCKED" && status!=="REJECTED"){
        const dependency=await tx.cooTask.findUnique({where:{id:task.prerequisiteId},select:{status:true}});
        if(dependency?.status!=="VALIDATED") return "DEPENDENCY_PENDING";
      }
      if(await validateOperationalClosure("TASK",id,status,tx)) return "CHECKLIST_INCOMPLETE";
      const saved=await tx.cooTask.updateMany({where,data:{
        status,blockerReason:status==="BLOCKED"?reason:null,
        managerComment:status==="REJECTED"?reason:undefined,
        assigneeComment:!decision?data.assigneeComment:undefined,
        closedAt:status==="COMPLETED" || status==="VALIDATED"?new Date():null,
      }});
      if(saved.count!==1) return "CONCURRENT_UPDATE";
      const progress=await syncDerivedOperationalProgress("TASK",id,tx);
      // OperationalStatusTransition is also the source for the task history.
      await tx.operationalStatusTransition.create({data:{
        objectType:"TASK",objectId:id,fromStatus:task.status,toStatus:status,actorUserId:user.id,
        actorEmployeeId:scope.id,reason:reason||null,metadataJson:{progress:progress.progress,checklistCompleted:progress.completed,checklistTotal:progress.total},
      }});
      if(status==="BLOCKED" && reason) await tx.cooBlocker.create({data:{
        title:`Blocage · ${task.title}`,description:reason,sourceType:"TASK",taskId:id,operationId:task.operationId,
        departmentId:task.departmentId,departmentName:task.departmentName,
        responsibleEmployeeId:task.responsibleEmployeeId||task.assigneeEmployeeId,
        responsibleName:task.responsibleName||task.assigneeName,
        severity:task.priority==="CRITICAL"?"CRITICAL":"MEDIUM",impact:"Exécution interrompue",
        correctiveAction:"Analyse par le responsable",status:"OPEN",declaredAt:new Date(),createdById:user.id,
      }});
      return null;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    if(result) return reject(result==="SELF_REVIEW"?403:409,result);
  } catch(error) {
    if(error instanceof Prisma.PrismaClientKnownRequestError && error.code==="P2034") return reject(409,"CONCURRENT_UPDATE");
    throw error;
  }
  await writeAuditLog({userId:user.id,request:req,entity:"CooTask",entityId:id,
    action:next?"COO_TASK_STATUS_CHANGED":"COO_TASK_PLAN_CHANGED",
    metadata:"status" in data?{fromStatus:task.status,toStatus:next}:{estimatedMinutes:data.estimatedMinutes,prerequisiteId:data.prerequisiteId}});
  await writeApiLog({request:req,statusCode:200,userId:user.id,startedAt,metadata:{taskId:id,status:next}});
  if(next){
    const ids=[task.assigneeEmployeeId,task.responsibleEmployeeId].filter((v):v is string=>!!v);
    const employees=await prisma.hrcfoEmployee.findMany({where:{status:{not:"EXITED"},OR:[
      {id:{in:ids}},...(next==="PENDING_VALIDATION"?[{position:{code:"COO"}},{positionId:null,positionCode:"COO"}]:[]),
    ]},select:{userId:true}});
    const userIds=[...new Set([...employees.map(e=>e.userId),task.createdById].filter((v):v is string=>!!v&&v!==user.id))];
    await notifyUsers({userIds,title:"Activités DTSC",body:"Une tâche a été mise à jour.",type:"COO_TASK",
      targetUrl:activitiesNotificationTarget("TASK",id)}).catch(()=>console.warn("Activity notification unavailable"));
  }
  return NextResponse.json({ok:true});
}

export async function GET(req:Request,{params}:Params) {
  const user=await getCurrentUser();
  if(!user || !(await activityScope(user))?.review) return NextResponse.json({error:"Forbidden"},{status:403});
  if(!(await rateLimit(getRateLimitKey(req,`task-planning:${user.id}`),120,60)).ok) return NextResponse.json({error:"RATE_LIMIT"},{status:429});
  const {id}=await params;
  const task=await prisma.cooTask.findUnique({where:{id},select:{status:true}});
  if(!task || !liveStates.includes(task.status)) return NextResponse.json({error:"TASK_UNAVAILABLE"},{status:409});
  const q=new URL(req.url).searchParams.get("q")?.trim().slice(0,100);
  const options=q ? await prisma.cooTask.findMany({
    where:{id:{not:id},status:{notIn:["CANCELED","CANCELLED","ARCHIVED"]},title:{contains:q,mode:"insensitive"}},
    select:{id:true,title:true},orderBy:[{title:"asc"},{id:"asc"}],take:30,
  }):[];
  return NextResponse.json({options},{headers:{"Cache-Control":"private, no-store"}});
}
