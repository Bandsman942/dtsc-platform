import { NextResponse } from "next/server";
import { omitIdentityInvitationSecrets } from "@/lib/enterprise/identity-links/list-projection";
import { writeApiLog } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { listMyAssociationAccounts, listMyAssociationDetail, associationSelfDetailSchema, associationSelfDecisionSchema, decideMyAssociationAccount } from "@/lib/enterprise/ngo/association-accounts";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import {
  identityLinkErrorResponse,
  requireIdentityLinkSession,
} from "@/lib/enterprise/identity-links/http";
import { listUserIdentityLinks } from "@/lib/enterprise/identity-links/service";
import { listIdentityLinkHistory, parseIdentityHistoryPage } from "@/lib/enterprise/identity-links/history";

export async function GET(req: Request) {
  const startedAt = Date.now();
  let userId: string | undefined;
  try {
    const session = await requireIdentityLinkSession(req);
    userId = session.userId;
    const url=new URL(req.url);
    if (url.searchParams.get("view") === "history") {
      const headers = { "Cache-Control": "private, no-store" };
      const linkId = url.searchParams.get("linkId");
      if (!linkId || linkId.length > 191) return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400, headers });
      const limited = await rateLimit(getRateLimitKey(req, `identity-history-account:${session.userId}`), 120, 60000);
      if (!limited.ok) return NextResponse.json({ error: "IDENTITY_LINK_RATE_LIMITED" }, { status: 429, headers });
      const history = await listIdentityLinkHistory({ userId: session.userId }, linkId, parseIdentityHistoryPage(url.searchParams.get("page")));
      await writeApiLog({ request: req, statusCode: 200, userId, startedAt });
      return NextResponse.json(history, { headers });
    }
    if(url.searchParams.get("view")==="association-detail"){
      const input=associationSelfDetailSchema.safeParse({linkId:url.searchParams.get("linkId"),section:url.searchParams.get("section"),page:Number(url.searchParams.get("page")||1)});
      const headers={"Cache-Control":"private, no-store"};
      if(!input.success)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
      const limited=await rateLimit(getRateLimitKey(req,`ngo-self-detail:${session.userId}`),120,60000);
      if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
      try{
        const detail=await prisma.$transaction(tx=>listMyAssociationDetail(tx,session.userId,input.data),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
        await writeApiLog({request:req,statusCode:200,userId,startedAt,metadata:{domain:"ngo-self-detail",section:input.data.section}});
        return NextResponse.json(detail,{headers});
      }catch(error){
        if(error instanceof EnterpriseDomainError){await writeApiLog({request:req,statusCode:error.status,userId,startedAt,metadata:{domain:"ngo-self-detail"}});return NextResponse.json({error:error.code},{status:error.status,headers});}
        throw error;
      }
    }
    const links = await listUserIdentityLinks(session.userId);
    const associationAccounts = await prisma.$transaction(tx=>listMyAssociationAccounts(tx,session.userId),{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead});
    await writeApiLog({ request: req, statusCode: 200, userId, startedAt });
    return NextResponse.json({ links: links.map(omitIdentityInvitationSecrets), associationAccounts },{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    const response = identityLinkErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    await writeApiLog({ request: req, statusCode: response.status, userId, startedAt });
    return response;
  }
}

export async function PATCH(req:Request){
 const startedAt=Date.now();
 let userId:string|undefined;
 const headers={"Cache-Control":"private, no-store"};
 try{
  const session=await requireIdentityLinkSession(req);userId=session.userId;
  const limited=await rateLimit(getRateLimitKey(req,`ngo-self-decision:${session.userId}`),30,3600000);
  if(!limited.ok)return NextResponse.json({error:"Too many requests"},{status:429,headers});
  const input=associationSelfDecisionSchema.safeParse(await req.json().catch(()=>null));
  if(!input.success)return NextResponse.json({error:"INVALID_INPUT"},{status:400,headers});
  const result=await prisma.$transaction(tx=>decideMyAssociationAccount(tx,session.userId,input.data),{isolationLevel:Prisma.TransactionIsolationLevel.Serializable});
  await Promise.allSettled([writeApiLog({request:req,statusCode:200,userId,startedAt,metadata:{domain:"ngo-self-decision",action:input.data.action}})]);
  return NextResponse.json(result,{headers});
 }catch(error){
  const response=error instanceof EnterpriseDomainError?NextResponse.json({error:error.code},{status:error.status,headers}):error instanceof Prisma.PrismaClientKnownRequestError&&error.code==="P2034"?NextResponse.json({error:"REVISION_CONFLICT"},{status:409,headers}):identityLinkErrorResponse(error);
  response.headers.set("Cache-Control","private, no-store");
  await Promise.allSettled([writeApiLog({request:req,statusCode:response.status,userId,startedAt,metadata:{domain:"ngo-self-decision"}})]);
  return response;
 }
}
