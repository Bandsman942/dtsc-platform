import type {Prisma} from "@prisma/client";
import {NGO_FIELD_ISSUE_TYPES} from "@/lib/enterprise/ngo/field-feedback-policy";
import {NONPROFIT_PROJECT_TYPES} from "@/lib/enterprise/sector-experience";

// Called only after the caller authorizes the project/program summary.
// Current statuses, all history: not a period-filtered count or impact metric.
export async function ngoFieldFeedbackSummary(tx:Prisma.TransactionClient,organizationId:string,scope:{projectId:string}|{programId:string}){
 const where:Prisma.EnterpriseProjectIssueWhereInput={organizationId,issueType:{in:NGO_FIELD_ISSUE_TYPES.map(row=>row.id)},
  project:"projectId" in scope?{organizationId,id:scope.projectId,projectType:{in:[...NONPROFIT_PROJECT_TYPES]}}:{organizationId,programId:scope.programId,projectType:{in:[...NONPROFIT_PROJECT_TYPES]}}};
 const groups=await tx.enterpriseProjectIssue.groupBy({by:["issueType","status"],where,_count:{_all:true}});
 const rows=NGO_FIELD_ISSUE_TYPES.map(type=>{
  const selected=groups.filter(row=>row.issueType===type.id);
  const count=(status:string)=>selected.filter(row=>row.status===status).reduce((n,row)=>n+row._count._all,0);
  const open=count("OPEN"),resolved=count("RESOLVED"),closed=count("CLOSED");
  return {kind:type.id,open,resolved,closed,other:selected.reduce((n,row)=>n+row._count._all,0)-open-resolved-closed};
 });
 return {scope:"CURRENT_STATUS_ALL_HISTORY" as const,rows,
  open:rows.reduce((n,row)=>n+row.open,0),resolved:rows.reduce((n,row)=>n+row.resolved,0),closed:rows.reduce((n,row)=>n+row.closed,0),other:rows.reduce((n,row)=>n+row.other,0)};
}
