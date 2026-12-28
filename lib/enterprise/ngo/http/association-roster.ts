import {governanceBodyFilterSchema,governanceBodySchema,listNgoGovernanceBodies,setNgoGovernanceBody} from "@/lib/enterprise/ngo/governance-bodies";
import {renewalCreateSchema,renewalDecisionSchema,listMembershipRenewals,requestMembershipRenewal,decideMembershipRenewal} from "@/lib/enterprise/ngo/membership-renewals";
import {Prisma} from "@prisma/client";
import {statutoryMeetingCreateSchema,statutoryMeetingWithdrawSchema,statutoryMeetingCorrectSchema,statutoryMeetingFilterSchema,listStatutoryMeetings,listStatutoryMeetingDecisions,registerStatutoryMeeting,withdrawStatutoryMeeting,correctStatutoryMeeting,statutoryVoteSchema,setStatutoryVote} from "@/lib/enterprise/ngo/statutory-meetings";
import {ZodError} from "zod";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {writeApiLog} from "@/lib/audit";
import {associationAccountSchema,listAssociationAccounts,setAssociationAccount} from "@/lib/enterprise/ngo/association-accounts";
import {dueCreditSchema,listDueCredits,setDueCredit} from "@/lib/enterprise/ngo/membership-due-credits";
import {membershipDueCreateSchema,membershipDueCancelSchema,membershipDueFilterSchema,membershipDueScheduleSchema,listMembershipDues,planMembershipDue,planMembershipDueSchedule,cancelMembershipDue} from "@/lib/enterprise/ngo/membership-dues";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {mandateCreateSchema,mandateRevokeSchema,mandateRegisterFilterSchema,listMandates,listMandateRegister,createMandate,revokeMandate} from "@/lib/enterprise/ngo/association-mandates";
import {volunteerAssignmentSchema,listVolunteerAssignments,setVolunteerAssignment} from "@/lib/enterprise/ngo/volunteer-assignments";
import {affiliationSchema,listAssociationRoster,setAssociationAffiliation,statutoryProfileSchema,setStatutoryProfile} from "@/lib/enterprise/ngo/association-roster";
type Params={params:Promise<{organizationId:string}>};
const headers={"Cache-Control":"private, no-store"};
const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
function failure(error:unknown,req:Request){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return json({error:"REVISION_CONFLICT"},409);
  const response=enterpriseDomainErrorResponse(error,"NGO_ASSOCIATION_OPERATION_FAILED",req);response.headers.set("Cache-Control","private, no-store");return response;
}
export async function GET(req:Request,{params}:Params){
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const url=new URL(req.url),kind=url.searchParams.get("kind"),status=url.searchParams.get("status")||"",search=url.searchParams.get("search")?.trim()||"",view=url.searchParams.get("view")||"";
  if((kind!=="MEMBER"&&kind!=="VOLUNTEER")||!["","ACTIVE","INACTIVE"].includes(status)||search.length>120||!["","candidates","mandates","mandate-register","membership-renewals","governance-bodies","membership-dues","due-credits","due-credit-candidates","association-account","association-account-candidates","volunteer-assignments","volunteer-projects","statutory-meetings","statutory-meeting-candidates","statutory-meeting-decisions"].includes(view))return json({error:"INVALID_INPUT"},400);
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
  try{
    if(view==="statutory-meeting-decisions"){
      const registrationId=url.searchParams.get("registrationId")?.trim()||"";
      if(kind!=="MEMBER"||!registrationId||registrationId.length>191)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-statutory-decisions:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listStatutoryMeetingDecisions(tx,organizationId,session.userId,registrationId,page,search),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-statutory-decisions"}})]);
      return json(result);
    }
    if(view==="statutory-meetings"||view==="statutory-meeting-candidates"){
      if(kind!=="MEMBER")return json({error:"INVALID_INPUT"},400);
      const filter=statutoryMeetingFilterSchema.safeParse({kind:url.searchParams.get("meetingKind")||"",status:url.searchParams.get("registrationStatus")||"",search});
      if(!filter.success)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-statutory-meetings:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listStatutoryMeetings(tx,organizationId,session.userId,page,filter.data,view==="statutory-meeting-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-statutory-meetings"}})]);
      return json(result);
    }
    if(view==="association-account"||view==="association-account-candidates"){
      const businessPartyId=url.searchParams.get("businessPartyId")?.trim()||"";
      if(!businessPartyId||businessPartyId.length>191)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-association-account:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listAssociationAccounts(tx,organizationId,session.userId,businessPartyId,page,search,view==="association-account-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-association-account"}})]);
      return json(result);
    }
    if(view==="due-credits"||view==="due-credit-candidates"){
      const dueId=url.searchParams.get("dueId")?.trim()||"";
      if(kind!=="MEMBER"||!dueId||dueId.length>191)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-due-credits:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listDueCredits(tx,organizationId,session.userId,dueId,page,search,view==="due-credit-candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-due-credits"}})]);
      return json(result);
    }
    if(view==="governance-bodies"){
      if(kind!=="MEMBER")return json({error:"INVALID_INPUT"},400);
      const filter=governanceBodyFilterSchema.safeParse({status:url.searchParams.get("bodyStatus")||"",search});
      if(!filter.success)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-governance-bodies:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listNgoGovernanceBodies(tx,organizationId,session.userId,page,filter.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-governance-bodies"}})]);
      return json(result);
    }
    if(view==="membership-renewals"){
      const affiliationId=url.searchParams.get("affiliationId")?.trim()||"";
      if(kind!=="MEMBER"||!affiliationId||affiliationId.length>191)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-renewals:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listMembershipRenewals(tx,organizationId,session.userId,affiliationId,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-membership-renewals"}})]);
      return json(result);
    }
    if(view==="membership-dues"){
      if(kind!=="MEMBER")return json({error:"INVALID_INPUT"},400);
      const filter=membershipDueFilterSchema.safeParse({affiliationId:url.searchParams.get("affiliationId")??undefined,status:url.searchParams.get("dueStatus")||"",currency:url.searchParams.get("currency")||""});
      if(!filter.success)return json({error:"INVALID_INPUT"},400);
      const startedAt=Date.now(),limited=await rateLimit(getRateLimitKey(req,`ngo-membership-dues:${organizationId}:${session.userId}`),120,60000);
      if(!limited.ok)return json({error:"Too many requests"},429);
      const result=await prisma.$transaction(tx=>listMembershipDues(tx,organizationId,session.userId,page,filter.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-membership-dues"}})]);
      return json(result);
    }
    if(view==="volunteer-assignments"||view==="volunteer-projects"){
      const affiliationId=url.searchParams.get("affiliationId")?.trim()||"";
      if(kind!=="VOLUNTEER"||!affiliationId||affiliationId.length>191)return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listVolunteerAssignments(tx,organizationId,session.userId,affiliationId,page,search,view==="volunteer-projects"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="mandate-register"){
      if(kind!=="MEMBER")return json({error:"INVALID_INPUT"},400);
      const filter=mandateRegisterFilterSchema.safeParse({role:url.searchParams.get("role")||"",effectiveStatus:url.searchParams.get("effectiveStatus")||"",search});
      if(!filter.success)return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listMandateRegister(tx,organizationId,session.userId,page,filter.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    if(view==="mandates"){
      const affiliationId=url.searchParams.get("affiliationId")?.trim()||"";
      if(kind!=="MEMBER"||!affiliationId||affiliationId.length>191)return json({error:"INVALID_INPUT"},400);
      return json(await prisma.$transaction(tx=>listMandates(tx,organizationId,session.userId,affiliationId,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    }
    return json(await prisma.$transaction(tx=>listAssociationRoster(tx,organizationId,session.userId,page,kind,status,search,view==="candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));}catch(error){return failure(error,req);}
}
export async function PATCH(req:Request,{params}:Params){
  if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const limited=await rateLimit(getRateLimitKey(req,`ngo-association:${organizationId}:${session.userId}`),60,3600000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  const body=await req.json().catch(()=>null);
  if(body?.action==="REQUEST_MEMBERSHIP_RENEWAL"||body?.action==="DECIDE_MEMBERSHIP_RENEWAL"){
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(async tx=>body.action==="REQUEST_MEMBERSHIP_RENEWAL"?requestMembershipRenewal(tx,organizationId,session.userId,renewalCreateSchema.parse(body)):decideMembershipRenewal(tx,organizationId,session.userId,renewalDecisionSchema.parse(body)),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-membership-renewals",action:body.action}})]);
      return json(result);
    }catch(error){if(error instanceof ZodError)return enterpriseValidationErrorResponse(error,"NGO_ASSOCIATION_INPUT_INVALID",req);return failure(error,req);}
  }
  if(body?.action==="SET_NGO_GOVERNANCE_BODY"){
    const parsed=governanceBodySchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(tx=>setNgoGovernanceBody(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-governance-bodies"}})]);
      return json(result);
    }catch(error){return failure(error,req);}
  }
  if(body?.action==="SET_STATUTORY_PROFILE"){
    const parsed=statutoryProfileSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    try{return json(await prisma.$transaction(tx=>setStatutoryProfile(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="SET_STATUTORY_VOTE"){
    const parsed=statutoryVoteSchema.safeParse(body);
    if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(tx=>setStatutoryVote(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-statutory-vote"}})]);
      return json(result);
    }catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&(body.action==="REGISTER_STATUTORY_MEETING"||body.action==="WITHDRAW_STATUTORY_MEETING"||body.action==="CORRECT_STATUTORY_MEETING")){
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(async tx=>{
        if(body.action==="REGISTER_STATUTORY_MEETING")return registerStatutoryMeeting(tx,organizationId,session.userId,statutoryMeetingCreateSchema.parse(body));
        if(body.action==="CORRECT_STATUTORY_MEETING")return correctStatutoryMeeting(tx,organizationId,session.userId,statutoryMeetingCorrectSchema.parse(body));
        return withdrawStatutoryMeeting(tx,organizationId,session.userId,statutoryMeetingWithdrawSchema.parse(body));
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-statutory-meetings"}})]);
      return json(result);
    }catch(error){if(error instanceof ZodError)return enterpriseValidationErrorResponse(error,"NGO_ASSOCIATION_INPUT_INVALID",req);return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="SET_ASSOCIATION_ACCOUNT"){
    const parsed=associationAccountSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    const startedAt=Date.now();
    try{const result=await prisma.$transaction(tx=>setAssociationAccount(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-association-account"}})]);return json(result);
    }catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="SET_MEMBERSHIP_DUE_CREDIT"){
    const parsed=dueCreditSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    const startedAt=Date.now();
    try{const result=await prisma.$transaction(tx=>setDueCredit(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-due-credits"}})]);return json(result);
    }catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&(body.action==="PLAN_MEMBERSHIP_DUE"||body.action==="PLAN_MEMBERSHIP_DUE_SCHEDULE"||body.action==="CANCEL_MEMBERSHIP_DUE")){
    const startedAt=Date.now();
    try{
      const result=await prisma.$transaction(async tx=>{
        if(body.action==="PLAN_MEMBERSHIP_DUE")return planMembershipDue(tx,organizationId,session.userId,membershipDueCreateSchema.parse(body));
        if(body.action==="PLAN_MEMBERSHIP_DUE_SCHEDULE")return planMembershipDueSchedule(tx,organizationId,session.userId,membershipDueScheduleSchema.parse(body));
        return cancelMembershipDue(tx,organizationId,session.userId,membershipDueCancelSchema.parse(body));
      },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:20000});
      await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId:session.userId,startedAt,metadata:{organizationId,domain:"ngo-membership-dues"}})]);
      return json(result);
    }catch(error){if(error instanceof ZodError)return enterpriseValidationErrorResponse(error,"NGO_ASSOCIATION_INPUT_INVALID",req);return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="SET_VOLUNTEER_ASSIGNMENT"){
    const parsed=volunteerAssignmentSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    try{return json(await prisma.$transaction(tx=>setVolunteerAssignment(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="CREATE_MANDATE"){
    const parsed=mandateCreateSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    try{return json(await prisma.$transaction(tx=>createMandate(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
  }
  if(body&&typeof body==="object"&&body.action==="REVOKE_MANDATE"){
    const parsed=mandateRevokeSchema.safeParse(body);if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
    try{return json(await prisma.$transaction(tx=>revokeMandate(tx,organizationId,session.userId,parsed.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
  }
  const input=affiliationSchema.safeParse(body);
  if(!input.success)return enterpriseValidationErrorResponse(input.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
  try{return json(await prisma.$transaction(tx=>setAssociationAffiliation(tx,organizationId,session.userId,input.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
}
