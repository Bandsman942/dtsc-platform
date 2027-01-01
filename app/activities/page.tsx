import { redirect } from "next/navigation";
import { ActivitiesDashboard } from "@/components/activities/activities-dashboard";
import { AppShell } from "@/components/layout/app-shell";
import { activityScope } from "@/lib/activities-context";
import { focusedActivity, readActivities } from "@/lib/activities-reader";
import { readActivityFilters, type Query } from "@/lib/activities-workspace";
import { getSession, requireUser } from "@/lib/auth";
import { normalizePositionCode } from "@/lib/business-roles";
import { isDtscInternalSession, DTSC_INTERNAL_ORGANIZATION_ID } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { userTimeZone } from "@/lib/user-format";

export default async function ActivitiesPage({searchParams}:{searchParams:Promise<Query>}) {
  const [user,session,query]=await Promise.all([requireUser(),getSession(),searchParams]);
  if(!session || !isDtscInternalSession(session)) redirect("/dashboard");
  const scope=await activityScope(user);
  if(!scope) redirect("/dashboard");
  const position=normalizePositionCode(scope.position);
  const filters=readActivityFilters(query);
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:userTimeZone(user)}).format(new Date());
  const focus=focusedActivity(query);
  const historyPage=Math.min(100000,Math.max(1,Math.trunc(Number(query.history))||1));
  const [snapshot,detail,collaborators,operations,payrolls]=await Promise.all([
    readActivities(scope,filters,today),
    focus ? readActivities(scope,filters,today,focus) : null,
    prisma.hrcfoEmployee.findMany({
      where:{status:{not:"EXITED"},user:{status:"ACTIVE",organizationMemberships:{some:{
        organizationId:DTSC_INTERNAL_ORGANIZATION_ID,status:"ACTIVE",removedAt:null}}}},
      orderBy:[{fullName:"asc"},{id:"asc"}],select:{id:true,fullName:true,userId:true},take:250,
    }),
    prisma.cooOperation.findMany({
      where:{status:{not:"ARCHIVED"},...(scope.executive?{}:{OR:[{leadEmployeeId:scope.id},{createdById:user.id}]})},
      select:{id:true,title:true},orderBy:[{title:"asc"},{id:"asc"}],take:200,
    }),
    filters.view==="hr" ? prisma.hrcfoPayroll.findMany({
      where:{employeeId:scope.id},orderBy:[{periodStart:"desc"},{id:"desc"}],take:11,skip:(filters.page-1)*10,
      select:{id:true,status:true,periodStart:true,periodEnd:true,netAmount:true,grossAmount:true,
        approvedWorkMinutes:true,bonusAmount:true,deductionAmount:true,bonusReason:true,deductionReason:true,workCoverage:true},
    }):[],
  ]);
  const item=detail?.rows[0]??null;
  const history=item?.entityType==="TASK" ? await prisma.operationalStatusTransition.findMany({
    where:{objectType:"TASK",objectId:item.id},orderBy:[{createdAt:"desc"},{id:"desc"}],
    select:{createdAt:true,toStatus:true,fromStatus:true,reason:true,actorEmployeeId:true},skip:(historyPage-1)*10,take:11,
  }):[];
  const canTeam=["CEO","COO","SCO","CTO","MPO","LA","LEGAL_ADVISOR"].includes(position);
  return <AppShell user={user}>
    <ActivitiesDashboard currentUserId={user.id} currentUserRole={user.role} locale={user.locale}
      timezone={userTimeZone(user)} position={position} canTeam={canTeam} filters={filters}
      snapshot={snapshot} item={item} unavailable={Boolean(focus && !item)}
      historyPage={historyPage} history={history.map(row=>({from:row.fromStatus,to:row.toStatus,
        at:row.createdAt.toISOString(),reason:row.reason,actor:collaborators.find(c=>c.id===row.actorEmployeeId)?.fullName??null}))}
      collaborators={collaborators.map(c=>({id:c.id,label:c.fullName,userId:c.userId}))}
      operations={operations.map(op=>({id:op.id,label:op.title}))}
      payslips={payrolls.map(payroll=>({...payroll,periodStart:payroll.periodStart.toISOString(),periodEnd:payroll.periodEnd.toISOString(),
        netAmount:payroll.netAmount.toFixed(2),grossAmount:payroll.grossAmount.toFixed(2),
        bonusAmount:payroll.bonusAmount.toFixed(2),deductionAmount:payroll.deductionAmount.toFixed(2),
        href:["VALIDATED", "PAID"].includes(payroll.status)?`/api/admin/payrolls/${payroll.id}/pdf`:null}))}
    />
  </AppShell>;
}
