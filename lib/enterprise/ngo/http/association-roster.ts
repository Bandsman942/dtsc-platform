import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {prisma} from "@/lib/prisma";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {isSameOriginRequest} from "@/lib/request-security";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {affiliationSchema,listAssociationRoster,setAssociationAffiliation} from "@/lib/enterprise/ngo/association-roster";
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
  if((kind!=="MEMBER"&&kind!=="VOLUNTEER")||!["","ACTIVE","INACTIVE"].includes(status)||search.length>120||!["","candidates"].includes(view))return json({error:"INVALID_INPUT"},400);
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
  try{return json(await prisma.$transaction(tx=>listAssociationRoster(tx,organizationId,session.userId,page,kind,status,search,view==="candidates"),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));}catch(error){return failure(error,req);}
}
export async function PATCH(req:Request,{params}:Params){
  if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
  const session=await getSession();if(!session)return json({error:"Unauthorized"},401);
  const {organizationId}=await params;
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return json({error:"Forbidden"},403);
  const limited=await rateLimit(getRateLimitKey(req,`ngo-association:${organizationId}:${session.userId}`),60,3600000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  const input=affiliationSchema.safeParse(await req.json().catch(()=>null));
  if(!input.success)return enterpriseValidationErrorResponse(input.error,"NGO_ASSOCIATION_INPUT_INVALID",req);
  try{return json(await prisma.$transaction(tx=>setAssociationAffiliation(tx,organizationId,session.userId,input.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable}));}catch(error){return failure(error,req);}
}
