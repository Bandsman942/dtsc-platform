import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog } from "@/lib/audit";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";
import { createBeneficiary,listBeneficiaries,ngoBeneficiaryCreateSchema,ngoBeneficiaryStatusSchema,setBeneficiaryStatus } from "@/lib/enterprise/ngo/beneficiaries";
import { listProgramEnrollments,ngoProgramEnrollmentSchema,setProgramEnrollment } from "@/lib/enterprise/ngo/program-enrollments";
import { listEnrollments,ngoEnrollmentSchema,setEnrollment } from "@/lib/enterprise/ngo/beneficiary-enrollments";
import { admissionOfferSchema,admissionDecisionSchema,admissionPaymentReviewSchema,setAdmissionOffer,decideAdmission,reviewAdmissionPayment,orgAdmissions,admissionReceipt } from "@/lib/enterprise/ngo/admissions";
import {fieldInterventionCreateSchema,fieldInterventionDecisionSchema,listFieldInterventions,reportFieldIntervention,reviewFieldIntervention} from "@/lib/enterprise/ngo/field-interventions";
import {groupCreateSchema,groupStatusSchema,groupMembershipSchema,listBeneficiaryGroups,createBeneficiaryGroup,setBeneficiaryGroupStatus,listGroupMemberships,setGroupMembership} from "@/lib/enterprise/ngo/beneficiary-groups";
import {distributionCreateSchema,distributionDecisionSchema,listDistributions,requestDistribution} from "@/lib/enterprise/ngo/distributions";
import {decideDistribution} from "@/lib/enterprise/ngo/distribution-dispatch";
import {notifyUsers} from "@/lib/notifications";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey,rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
type Params={params:Promise<{organizationId:string}>};
const headers={"Cache-Control":"private, no-store"};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
function failure(error:unknown,req:Request){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2034","P2002"].includes(error.code))return json({error:"REVISION_CONFLICT"},409);
  const result=enterpriseDomainErrorResponse(error,"NGO_BENEFICIARY_OPERATION_FAILED",req);result.headers.set("Cache-Control","private, no-store");return result;
}
export async function GET(req:Request,{params}:Params){
  const startedAt=Date.now(),session=await getSession();
  if(!session)return json({error:"Unauthorized"},401);
  const {organizationId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const url=new URL(req.url),search=url.searchParams.get("search")?.trim()||"",status=url.searchParams.get("status")||"";
  if(search.length>120||!["","ACTIVE","INACTIVE"].includes(status))return json({error:"NGO_BENEFICIARY_INPUT_INVALID"},400);
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
  try{
    const view=url.searchParams.get("view")||"";
    if(view==="groups"){
      const kind=url.searchParams.get("kind")||"";
      if(!["","HOUSEHOLD","COMMUNITY"].includes(kind))return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listBeneficiaryGroups(tx,organizationId,session.userId,page,kind,status,search),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="group-members"||view==="group-candidates"){
      const groupId=url.searchParams.get("groupId")?.trim()||"";
      if(!groupId||groupId.length>191)return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listGroupMemberships(tx,organizationId,session.userId,groupId,page,search,view==="group-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="distributions"||view==="distribution-stock"){
      const enrollmentId=url.searchParams.get("enrollmentId")?.trim()||"";
      if(!enrollmentId||enrollmentId.length>191)return json({error:"INVALID_INPUT"},400);
      const limited=await rateLimit(getRateLimitKey(req,`ngo-distribution-read:${session.userId}:${organizationId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listDistributions(tx,organizationId,session.userId,enrollmentId,page,search,view==="distribution-stock"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-distributions"}})]);
      return json(result);
    }
    if(view==="field-interventions"){
      const enrollmentId=url.searchParams.get("enrollmentId")?.trim()||"",filter=url.searchParams.get("interventionStatus")||"";
      if(!enrollmentId||enrollmentId.length>191||!["","REPORTED","VERIFIED","VOIDED"].includes(filter))return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listFieldInterventions(tx,organizationId,session.userId,enrollmentId,page,filter),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="admission-receipt"){
      const requestId=url.searchParams.get("requestId")?.trim()||"";
      if(!requestId||requestId.length>191)return json({error:"INVALID_INPUT"},400);
      const receipt=await prisma.$transaction(tx=>admissionReceipt(tx,organizationId,session.userId,requestId),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      return new Response(new Uint8Array(receipt.bytes).buffer,{headers:{...headers,"Content-Type":"application/octet-stream","Content-Disposition":`attachment; filename="mobile-money-receipt.${receipt.mime==="image/png"?"png":"jpg"}"`,"X-Content-Type-Options":"nosniff"}});
    }
    if(["admission-offers","admission-projects","admission-programs","admission-requests"].includes(view)){
      return json(await prisma.$transaction(tx=>orgAdmissions(tx,organizationId,session.userId,page,view,search),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="program-enrollments"||view==="enrollment-programs"){
      const beneficiaryId=url.searchParams.get("beneficiaryId")?.trim()||"";
      if(!beneficiaryId||beneficiaryId.length>191)return json({error:"NGO_BENEFICIARY_INPUT_INVALID"},400);
      return json(await prisma.$transaction(tx=>listProgramEnrollments(tx,organizationId,session.userId,beneficiaryId,page,search,view==="enrollment-programs"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="enrollments"||view==="enrollment-projects"){
      const beneficiaryId=url.searchParams.get("beneficiaryId")?.trim()||"";
      if(!beneficiaryId||beneficiaryId.length>191)return json({error:"NGO_BENEFICIARY_INPUT_INVALID"},400);
      const result=await prisma.$transaction(tx=>listEnrollments(tx,organizationId,session.userId,beneficiaryId,page,search,view==="enrollment-projects"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      return json(result);
    }
    if(view)return json({error:"INVALID_VIEW"},400);
    const result=await prisma.$transaction(tx=>listBeneficiaries(tx,organizationId,session.userId,page,search,status),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
    await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-beneficiaries"}})]);
    return json(result);
  }catch(error){return failure(error,req);}
}
async function mutate(req:Request,{params}:Params,changeStatus:boolean){
  const startedAt=Date.now();
  if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const limited=await rateLimit(getRateLimitKey(req,`ngo-beneficiary:${session.userId}:${organizationId}`),60,60*60*1000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  const body=await req.json().catch(()=>null);
  try{
    let result;
    if(changeStatus&&body&&typeof body==="object"&&body.action==="REQUEST_DISTRIBUTION"){
      const parsed=distributionCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>requestDistribution(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="DECIDE_DISTRIBUTION"){
      const parsed=distributionDecisionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>decideDistribution(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="CREATE_BENEFICIARY_GROUP"){
      const parsed=groupCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>createBeneficiaryGroup(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="SET_BENEFICIARY_GROUP_STATUS"){
      const parsed=groupStatusSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setBeneficiaryGroupStatus(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="SET_GROUP_MEMBERSHIP"){
      const parsed=groupMembershipSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setGroupMembership(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="REPORT_FIELD_INTERVENTION"){
      const parsed=fieldInterventionCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>reportFieldIntervention(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="REVIEW_FIELD_INTERVENTION"){
      const parsed=fieldInterventionDecisionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>reviewFieldIntervention(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="SET_ADMISSION_OFFER"){
      const parsed=admissionOfferSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ADMISSION_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setAdmissionOffer(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="REVIEW_ADMISSION_PAYMENT"){
      const parsed=admissionPaymentReviewSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ADMISSION_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>reviewAdmissionPayment(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="DECIDE_ADMISSION"){
      const parsed=admissionDecisionSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ADMISSION_INPUT_INVALID",req);
      const decided=await prisma.$transaction(tx=>decideAdmission(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([notifyUsers({userIds:[decided.userId],type:"ENTERPRISE_IDENTITY",title:"Décision concernant votre inscription",body:decided.status==="APPROVED"?"Votre inscription a été acceptée.":"Votre demande n’a pas été acceptée. Contactez l’organisation pour toute question relative au paiement.",targetUrl:"/enterprise-links"})]);
      result={status:decided.status};
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="SET_PROGRAM_ENROLLMENT"){
      const parsed=ngoProgramEnrollmentSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setProgramEnrollment(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus&&body&&typeof body==="object"&&body.action==="SET_ENROLLMENT"){
      const parsed=ngoEnrollmentSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setEnrollment(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else if(changeStatus){
      const parsed=ngoBeneficiaryStatusSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>setBeneficiaryStatus(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }else{
      const parsed=ngoBeneficiaryCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_BENEFICIARY_INPUT_INVALID",req);
      result=await prisma.$transaction(tx=>createBeneficiary(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    }
    await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-beneficiaries"}})]);
    return json(result);
  }catch(error){return failure(error,req);}
}
export async function POST(req:Request,params:Params){return mutate(req,params,false);}
export async function PATCH(req:Request,params:Params){return mutate(req,params,true);}
