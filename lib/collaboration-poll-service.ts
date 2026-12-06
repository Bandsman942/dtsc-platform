import "server-only";
import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {assertGroupMemberForSession} from "@/lib/collaboration";
import {parseCollaborationPoll,pollGroupAllowed,pollVoteSchema} from "@/lib/collaboration-poll";
import {getActiveOrganizationId,requireActiveOrganizationMembership} from "@/lib/organizations";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
type Params={params:Promise<{id:string}>};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
async function pollRequest(req:Request,{params}:Params,write:boolean){
  if(write&&!isSameOriginRequest(req))return reply({error:"FORBIDDEN"},403);
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  if(!(await rateLimit(getRateLimitKey(req,"collaboration-poll-"+(write?"write:":"read:")+session.userId),write?120:240,3600000)).ok)return reply({error:"RATE_LIMITED"},429);
  const {id}=await params;
  const message=await prisma.collaborationGroupMessage.findFirst({where:{id,messageType:"POLL",deletedAt:null,status:"SENT"},select:{groupId:true}});
  if(!message)return reply({error:"NOT_FOUND"},404);
  const member=await assertGroupMemberForSession(message.groupId,session);
  const organizationId=getActiveOrganizationId(session);
  if(!member||member.group.organizationId!==organizationId||!pollGroupAllowed(member.group)||(organizationId&&!await requireActiveOrganizationMembership(session,organizationId)))return reply({error:"FORBIDDEN"},403);
  let option:number|null=null;
  if(write){
    if(Number(req.headers.get("content-length")||0)>1024)return reply({error:"INVALID_INPUT"},400);
    const raw=await req.text();if(raw.length>1024)return reply({error:"INVALID_INPUT"},400);
    let input:unknown;try{input=JSON.parse(raw);}catch{return reply({error:"INVALID_INPUT"},400);}
    const parsed=pollVoteSchema.safeParse(input);if(!parsed.success)return reply({error:"INVALID_INPUT"},400);option=parsed.data.option;
  }
  try{
    const result=await prisma.$transaction(async tx=>{
      const active=await tx.collaborationGroupMember.findFirst({where:{id:member.id,groupId:message.groupId,userId:session.userId,status:"ACTIVE",user:{status:"ACTIVE"}},include:{group:true}});
      if(!active||active.group.organizationId!==organizationId||!pollGroupAllowed(active.group))return {error:"FORBIDDEN",status:403} as const;
      const current=await tx.collaborationGroupMessage.findFirst({where:{id,groupId:message.groupId,messageType:"POLL",deletedAt:null,status:"SENT"},select:{content:true}});
      const poll=current&&parseCollaborationPoll(current.content);
      if(!poll)return {error:"NOT_FOUND",status:404} as const;
      if(option!==null&&option>=poll.options.length)return {error:"INVALID_INPUT",status:400} as const;
      if(organizationId&&!await tx.organizationMember.findFirst({where:{organizationId,userId:session.userId,status:"ACTIVE",removedAt:null},select:{id:true}}))return {error:"FORBIDDEN",status:403} as const;
      if(write){
        if(option===null)await tx.collaborationPollVote.deleteMany({where:{messageId:id,memberId:member.id}});
        else await tx.collaborationPollVote.upsert({where:{messageId_memberId:{messageId:id,memberId:member.id}},create:{messageId:id,memberId:member.id,option},update:{option}});
      }
      const eligible=await tx.collaborationGroupMember.findMany({where:{groupId:message.groupId,status:"ACTIVE",user:{status:"ACTIVE",...(organizationId?{organizationMemberships:{some:{organizationId,status:"ACTIVE",removedAt:null}}}:{})}},select:{id:true}});
      const groups=await tx.collaborationPollVote.groupBy({by:["option"],where:{messageId:id,memberId:{in:eligible.map(v=>v.id)}},_count:{_all:true}});
      const counts=poll.options.map((_,index)=>groups.find(v=>v.option===index)?._count._all??0);
      const own=await tx.collaborationPollVote.findUnique({where:{messageId_memberId:{messageId:id,memberId:member.id}},select:{option:true}});
      return {data:{counts,total:counts.reduce((sum,v)=>sum+v,0),own:own?.option??null},status:200} as const;
    },{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    return "error" in result?reply({error:result.error},result.status):reply(result.data);
  }catch(error){
    if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2034","P2002"].includes(error.code))return reply({error:"CONFLICT"},409);
    throw error;
  }
}
export async function readCollaborationPoll(req:Request,params:Params){return pollRequest(req,params,false);}
export async function mutateCollaborationPoll(req:Request,params:Params){return pollRequest(req,params,true);}
