import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { enterpriseApprovalModuleForTarget } from "@/lib/enterprise/approval-targets";
import { resolveEnterpriseModuleCapabilities } from "@/lib/enterprise/module-access";
import { retailFinanceReadSiteScope } from "@/lib/enterprise/retail/site-access";

// Only targets whose existing decision routes have been inspected. No
// generic fallback for new or unknown domain types.
const supported = [
  "EnterpriseAccountTransfer","EnterpriseFundingOperation","EnterpriseSalesInvoice","EnterpriseCashSession",
  "EnterpriseEmploymentContract","EnterpriseLeaveRequest","EnterpriseTimesheet","EnterprisePayrollRun",
  "PharmacyQualityIncident",
] as const;
type Target = typeof supported[number];
const limit=1000;

export async function specializedNotificationApprovalScopes(organizationId:string,userId:string):Promise<Prisma.EnterpriseApprovalWhereInput[]> {
  const pending=await prisma.enterpriseApproval.findMany({
    where:{organizationId,approverUserId:userId,requestedByUserId:{not:userId},status:"PENDING",archivedAt:null,targetEntityType:{in:[...supported]}},
    orderBy:{id:"asc"},take:limit+1,select:{id:true,targetEntityId:true,targetEntityType:true},
  });
  // No partial count presented as complete on an oversized sensitive queue.
  if(pending.length>limit)throw Error("Specialized approval scope exceeds limit");
  if(!pending.length)return [];
  const scopes=await Promise.all(supported.map(async(type:Target):Promise<Prisma.EnterpriseApprovalWhereInput|null>=>{
    const assigned=pending.filter(row=>row.targetEntityType===type);
    if(!assigned.length)return null;
    const moduleCode=enterpriseApprovalModuleForTarget(type);
    if(!moduleCode)return null;
    const rights=await resolveEnterpriseModuleCapabilities({organizationId,userId,moduleCode});
    if(!rights.canRead||!rights.canApprove)return null;
    const id={in:[...new Set(assigned.map(row=>row.targetEntityId))]};
    // A Finance grant must not bypass the Retail site boundary. Site-scoped
    // approval paths remain in their dedicated module until separately tested.
    if(moduleCode.startsWith("FINANCE_")){
      const siteScope=await retailFinanceReadSiteScope(organizationId,userId,type==="EnterpriseCashSession"?"CLOSE_CASH":"VIEW_SALES");
      if(siteScope!==null)return null;
    }
    let records:{id:string}[];
    switch(type){
      case "EnterpriseAccountTransfer":
        records=await prisma.enterpriseAccountTransfer.findMany({where:{organizationId,id,status:"DRAFT"},select:{id:true}});break;
      case "EnterpriseFundingOperation":
        records=await prisma.enterpriseFundingOperation.findMany({where:{organizationId,id,status:"DRAFT"},select:{id:true}});break;
      case "EnterpriseSalesInvoice":
        records=await prisma.enterpriseSalesInvoice.findMany({where:{organizationId,id,status:"PENDING_APPROVAL",archivedAt:null},select:{id:true}});break;
      case "EnterpriseCashSession":
        records=await prisma.enterpriseCashSession.findMany({where:{organizationId,id,status:"PENDING_VALIDATION"},select:{id:true}});break;
      case "EnterpriseEmploymentContract":
        records=await prisma.enterpriseEmploymentContract.findMany({where:{organizationId,id,status:"PENDING_APPROVAL",archivedAt:null},select:{id:true}});break;
      case "EnterpriseLeaveRequest":
        records=await prisma.enterpriseLeaveRequest.findMany({where:{organizationId,id,status:"SUBMITTED",archivedAt:null,approverUserId:userId},select:{id:true}});break;
      case "EnterpriseTimesheet":
        records=await prisma.enterpriseTimesheet.findMany({where:{organizationId,id,status:"SUBMITTED",archivedAt:null},select:{id:true}});break;
      case "EnterprisePayrollRun":
        records=await prisma.enterprisePayrollRun.findMany({where:{organizationId,id,status:"PENDING_APPROVAL",archivedAt:null,approverUserId:userId},select:{id:true}});break;
      case "PharmacyQualityIncident": {
        const {canAccessPharmacyQuality}=await import("@/lib/pharmacy-quality-access");
        if(!await canAccessPharmacyQuality(userId,organizationId,"view"))return null;
        records=await prisma.pharmacyQualityIncident.findMany({where:{organizationId,id},select:{id:true}});break;
      }
    }
    const valid=new Set(records.map(row=>row.id));
    return {targetEntityType:type,id:{in:assigned.filter(row=>valid.has(row.targetEntityId)).map(row=>row.id)}};
  }));
  return scopes.filter((value):value is Prisma.EnterpriseApprovalWhereInput=>value!==null);
}
