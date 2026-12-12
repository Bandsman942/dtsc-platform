import {Prisma} from "@prisma/client";
import {NextResponse} from "next/server";
import {getSession} from "@/lib/auth";
import {isSameOriginRequest} from "@/lib/request-security";
import {getRateLimitKey,rateLimit} from "@/lib/rate-limit";
import {prisma} from "@/lib/prisma";
import {notifyUsers} from "@/lib/notifications";
import {enterpriseDomainErrorResponse,enterpriseValidationErrorResponse} from "@/lib/enterprise/common/http";
import {admissionApplySchema,applyAdmission,discoverAdmissionOffers,myAdmissions} from "@/lib/enterprise/ngo/admissions";
import {readAdmissionForm} from "@/lib/enterprise/ngo/admission-upload";
const headers={"Cache-Control":"private, no-store"};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
function fail(error:unknown,req:Request){
  if(error instanceof Prisma.PrismaClientKnownRequestError&&["P2002","P2034"].includes(error.code))return json({error:"NGO_ADMISSION_CONFLICT",message:"Demande ou référence déjà utilisée, ou modification concurrente. Vérifiez vos demandes."},409);
  const res=enterpriseDomainErrorResponse(error,"NGO_ADMISSION_FAILED",req);res.headers.set("Cache-Control","private, no-store");return res;
}
export async function GET(req:Request){
  const session=await getSession();
  if(!session)return json({error:"Unauthorized"},401);
  if(!["GLOBAL_CLIENT","COMMUNITY"].includes(session.activeContext||""))return json({error:"Forbidden"},403);
  const url=new URL(req.url),code=url.searchParams.get("organizationCode")?.trim().toLowerCase()||"",view=url.searchParams.get("view")||"";
  const page=Math.max(1,Math.min(10000,Math.trunc(Number(url.searchParams.get("page")))||1));
  const limited=await rateLimit(getRateLimitKey(req,`ngo-admission-read:${session.userId}`),120,60*60*1000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  try{
    if(view==="mine")return json(await prisma.$transaction(tx=>myAdmissions(tx,session.userId,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
    if(view!=="discover"||code.length<2||code.length>120||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code))return json({error:"INVALID_INPUT"},400);
    return json(await prisma.$transaction(tx=>discoverAdmissionOffers(tx,session.userId,code,page),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead}));
  }catch(error){return fail(error,req);}
}
export async function POST(req:Request){
  if(!isSameOriginRequest(req))return json({error:"Forbidden"},403);
  const session=await getSession();
  if(!session)return json({error:"Unauthorized"},401);
  if(!["GLOBAL_CLIENT","COMMUNITY"].includes(session.activeContext||""))return json({error:"Forbidden"},403);
  const limited=await rateLimit(getRateLimitKey(req,`ngo-admission-submit:${session.userId}`),10,60*60*1000);
  if(!limited.ok)return json({error:"Too many requests"},429);
  const upload=await readAdmissionForm(req);
  if(!upload.ok)return json({error:upload.error},upload.status);
  const form=upload.form;
  const parsed=admissionApplySchema.safeParse({organizationCode:form.get("organizationCode"),offerId:form.get("offerId"),offerRevision:Number(form.get("offerRevision")),consent:form.get("consent")==="true",contactConfirmed:form.get("contactConfirmed")==="true",transactionReference:String(form.get("transactionReference")||"").trim()||null});
  if(!parsed.success)return enterpriseValidationErrorResponse(parsed.error,"NGO_ADMISSION_INPUT_INVALID",req);
  const file=form.get("receipt");
  if(file!==null&&(!(file instanceof File)||file.size<1||file.size>1048576))return json({error:"FILE_TOO_LARGE_OR_INVALID"},400);
  const receipt=file instanceof File?{bytes:new Uint8Array(await file.arrayBuffer()),mime:file.type}:null;
  try{
    const created=await prisma.$transaction(tx=>applyAdmission(tx,session.userId,parsed.data,receipt),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
    try{
      const members=await prisma.organizationMember.findMany({where:{organizationId:created.organizationId,status:"ACTIVE",removedAt:null,role:{in:["OWNER","ADMIN_ENTREPRISE","MANAGER"]}},select:{userId:true},take:50});
      await notifyUsers({userIds:members.map(x=>x.userId),organizationId:created.organizationId,type:"ENTERPRISE_IDENTITY",title:"Nouvelle demande d’inscription ONG",body:"Une demande est à examiner dans le registre des admissions.",targetUrl:"/enterprise-modules/CRM_CUSTOMERS"});
    }catch{/* notification must not turn a committed request into an error */}
    return json({id:created.id,status:created.status},201);
  }catch(error){return fail(error,req);}
}
