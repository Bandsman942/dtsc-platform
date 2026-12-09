import { artifactFingerprint } from "@/lib/ai/assistant-artifact-fingerprint";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import { canUseFeature } from "@/lib/billing/entitlements";
import { getSession } from "@/lib/auth";
import { getActiveOrganizationId, requireActiveOrganizationMembership } from "@/lib/organizations";
import { readArtifactEvidence } from "@/lib/ai/assistant-artifact-evidence";
import { getEnterpriseAiAccess } from "@/lib/enterprise-ai/access";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { ARTIFACT_CONTENT_LIMIT, ARTIFACT_VERSION_LIMIT, artifactReadSchema, artifactSaveSchema, artifactShareSchema, artifactShareText, type ArtifactShare, type ArtifactScope } from "@/lib/ai/assistant-artifact-contract";
import { readArtifactBody } from "@/lib/ai/assistant-artifact-body";
import type { SessionPayload } from "@/lib/session";

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}
export function sourceWhere(scope: ArtifactScope, messageId: string, organizationId: string | null): Prisma.AssistantArtifactVersionWhereInput {
  return scope === "personal"
    ? { personalMessageId: messageId, enterpriseMessageId: null, organizationId }
    : { enterpriseMessageId: messageId, personalMessageId: null, organizationId };
}
export async function allowedScope(session: SessionPayload, scope: ArtifactScope, organizationId: string | null, write: boolean) {
  if (scope === "enterprise") {
    if (!organizationId) return false;
    const access = await getEnterpriseAiAccess(session, organizationId, write ? "chat" : "read");
    return Boolean(access && (!write || access.canChat));
  }
  return !organizationId || Boolean(await requireActiveOrganizationMembership(session, organizationId));
}
export async function findAuthorizedArtifactSource(db: Prisma.TransactionClient, session: SessionPayload, scope: ArtifactScope, messageId: string, organizationId: string | null) {
  if (scope === "enterprise") {
    if (!organizationId) return null;
    const row = await db.enterpriseAiMessage.findFirst({
      where: { id: messageId, role: "assistant", deletedAt: null, organizationId, conversation: { userId: session.userId, organizationId, deletedAt: null, status: { in: ["ACTIVE", "ARCHIVED"] } } },
      select: { content: true, conversationId: true, conversation: { select: { status: true } } },
    });
    return row ? { content: row.content, canEdit: row.conversation.status === "ACTIVE", conversationId: row.conversationId } : null;
  }
  const row = await db.message.findFirst({
    where: { id: messageId, role: "assistant", organizationId, conversation: { userId: session.userId, organizationId } },
    select: { content: true, conversationId: true },
  });
  if (!row) return null;
  const preference = await db.chatConversationPreference.findFirst({
    where: { conversationId: row.conversationId, userId: session.userId, organizationId },
    select: { archivedAt: true },
  });
  return { content: row.content, canEdit: !preference?.archivedAt, conversationId: row.conversationId };
}
const versionSelect = { id: true, revision: true, title: true, content: true, createdAt: true } as const;
const metaSelect = { id: true, revision: true, title: true, createdAt: true } as const;

export async function readAssistantArtifact(req: Request) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, "assistant-artifact-read:" + session.userId), 180, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "RATE_LIMITED" }, 429);
  const url = new URL(req.url);
  const parsed = artifactReadSchema.safeParse({ scope: url.searchParams.get("scope"), messageId: url.searchParams.get("messageId"), revision: url.searchParams.get("revision") ?? undefined });
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  const { scope, messageId, revision } = parsed.data;
  const organizationId = getActiveOrganizationId(session);
  const evidenceAccess = scope === "enterprise" && organizationId ? await getEnterpriseAiAccess(session, organizationId, "read") : null;
  if (scope === "enterprise" ? !evidenceAccess : !await allowedScope(session, scope, organizationId, false)) return reply({ error: "FORBIDDEN" }, 403);
  const result = await prisma.$transaction(async tx => {
    const original = await findAuthorizedArtifactSource(tx, session, scope, messageId, organizationId);
    if (!original) return { error: "NOT_FOUND", status: 404 } as const;
    if (original.content.length > ARTIFACT_CONTENT_LIMIT) return { error: "CONTENT_TOO_LARGE", status: 413 } as const;
    const where = sourceWhere(scope, messageId, organizationId);
    const versions = await tx.assistantArtifactVersion.findMany({ where, orderBy: { revision: "desc" }, select: metaSelect, take: ARTIFACT_VERSION_LIMIT });
    const latestRevision = versions[0]?.revision ?? 0;
    const selected = revision || latestRevision;
    const version = selected ? await tx.assistantArtifactVersion.findFirst({ where: { ...where, revision: selected }, select: versionSelect }) : null;
    if (revision && !version) return { error: "NOT_FOUND", status: 404 } as const;
    const evidence = evidenceAccess && organizationId
      ? await readArtifactEvidence(tx, { organizationId, userId: session.userId, messageId, canReadSensitive: evidenceAccess.canManageSources })
      : { status: "not_recorded" as const, sources: [], checkedAt: new Date().toISOString(), unavailableCount: 0 };
    return { data: { original: original.content, canEdit: original.canEdit && (evidenceAccess?.canChat ?? true), latestRevision, baseFingerprint: artifactFingerprint(version?.title??null,version?.content??original.content), selected: version, versions, evidence }, status: 200 } as const;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
  if ("error" in result) return reply({ error: result.error }, result.status);
  await writeApiLog({ request: req, startedAt, statusCode: 200, userId: session.userId, metadata: { action: "assistant_artifact_read", scope, organizationId, messageId } });
  return reply(result.data);
}

export async function saveAssistantArtifact(req: Request) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return reply({ error: "FORBIDDEN" }, 403);
  const session = await getSession();
  if (!session) return reply({ error: "UNAUTHORIZED" }, 401);
  const limited = await rateLimit(getRateLimitKey(req, "assistant-artifact-save:" + session.userId), 60, 60 * 60 * 1000);
  if (!limited.ok) return reply({ error: "RATE_LIMITED" }, 429);
  const body = await readArtifactBody(req);
  if (!body.ok) return reply({ error: body.status === 413 ? "CONTENT_TOO_LARGE" : "INVALID_INPUT" }, body.status);
  const parsed = artifactSaveSchema.safeParse(body.value);
  if (!parsed.success) return reply({ error: "INVALID_INPUT" }, 400);
  const { scope, messageId, expectedRevision, title, content } = parsed.data;
  const organizationId = getActiveOrganizationId(session);
  if (!await allowedScope(session, scope, organizationId, true)) return reply({ error: "FORBIDDEN" }, 403);
  try {
    const result = await prisma.$transaction(async tx => {
      const original = await findAuthorizedArtifactSource(tx, session, scope, messageId, organizationId);
      if (!original) return { error: "NOT_FOUND", status: 404 } as const;
      if (!original.canEdit) return { error: "READ_ONLY", status: 409 } as const;
      if (original.content.length > ARTIFACT_CONTENT_LIMIT) return { error: "CONTENT_TOO_LARGE", status: 413 } as const;
      const latest = await tx.assistantArtifactVersion.findFirst({ where: sourceWhere(scope, messageId, organizationId), orderBy: { revision: "desc" }, select: { revision: true } });
      if ((latest?.revision ?? 0) !== expectedRevision) return { error: "REVISION_CONFLICT", status: 409 } as const;
      const version = await tx.assistantArtifactVersion.create({
        data: { personalMessageId: scope === "personal" ? messageId : null, enterpriseMessageId: scope === "enterprise" ? messageId : null, organizationId, revision: expectedRevision + 1, title, content },
        select: versionSelect,
      });
      return { data: version, status: 201 } as const;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if ("error" in result) return reply({ error: result.error }, result.status);
    await writeAuditLog({ request: req, userId: session.userId, organizationId, action: "ASSISTANT_ARTIFACT_VERSION_CREATED", entity: "AssistantArtifactVersion", entityId: result.data.id, metadata: { scope, messageId, revision: result.data.revision } });
    await writeApiLog({ request: req, userId: session.userId, startedAt, statusCode: 201, metadata: { action: "assistant_artifact_save", scope, messageId, organizationId, revision: result.data.revision } });
    return reply({ version: result.data, baseFingerprint: artifactFingerprint(result.data.title,result.data.content) }, 201);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034", "P2003"].includes(error.code)) return reply({ error: "REVISION_CONFLICT" }, 409);
    throw error;
  }
}


// Sharing creates a deliberate text copy, not an authorization grant to the
// original conversation. Only private groups in the exact source context.
const shareGroupWhere=(organizationId:string|null):Prisma.CollaborationGroupWhereInput=>({
  organizationId,status:"ACTIVE",archived:false,visibility:"PRIVATE",
  groupType:{in:["GROUP","PROJECT","DIRECT"]},
});
async function shareVersion(db:Prisma.TransactionClient,session:SessionPayload,scope:ArtifactScope,messageId:string,revision:number,organizationId:string|null){
  const source=await findAuthorizedArtifactSource(db,session,scope,messageId,organizationId);
  if(!source?.canEdit)return null;
  return db.assistantArtifactVersion.findFirst({where:{...sourceWhere(scope,messageId,organizationId),revision},select:versionSelect});
}
async function eligibleGroupMembers(db:Prisma.TransactionClient,organizationId:string|null,ids:string[]){
  if(!ids.length||ids.length>100)return false;
  const active=await db.user.count({where:{id:{in:ids},status:"ACTIVE"}});
  if(active!==ids.length)return false;
  if(!organizationId)return true;
  return await db.organizationMember.count({where:{organizationId,userId:{in:ids},status:"ACTIVE",removedAt:null}})===ids.length;
}
export async function listArtifactShareTargets(req:Request){
  const session=await getSession();if(!session)return reply({error:"UNAUTHORIZED"},401);
  const limited=await rateLimit(getRateLimitKey(req,"artifact-share-targets:"+session.userId),40,60*60*1000);
  if(!limited.ok)return reply({error:"RATE_LIMITED"},429);
  const q=new URL(req.url).searchParams;
  const parsed=artifactReadSchema.safeParse({scope:q.get("scope"),messageId:q.get("messageId"),revision:q.get("revision")??undefined});
  if(!parsed.success||!parsed.data.revision)return reply({error:"INVALID_INPUT"},400);
  const {scope,messageId,revision}=parsed.data,organizationId=getActiveOrganizationId(session);
  if(!await allowedScope(session,scope,organizationId,true))return reply({error:"FORBIDDEN"},403);
  if(organizationId&&!(await canUseFeature(organizationId,"collaborators")).allowed)return reply({error:"FORBIDDEN"},403);
  const version=await shareVersion(prisma,session,scope,messageId,revision,organizationId);
  if(!version)return reply({error:"NOT_FOUND"},404);
  if(artifactShareText(version).length>4000)return reply({error:"TOO_LARGE"},413);
  const groups=await prisma.collaborationGroup.findMany({
    where:{...shareGroupWhere(organizationId),members:{some:{userId:session.userId,status:"ACTIVE"}}},
    orderBy:{lastActivityAt:"desc"},take:50,
    select:{id:true,name:true,members:{where:{status:"ACTIVE"},select:{userId:true,user:{select:{name:true}}},take:101}},
  });
  const allIds=[...new Set(groups.flatMap(g=>g.members.map(m=>m.userId)))];
  const activeIds=new Set((await prisma.user.findMany({where:{id:{in:allIds},status:"ACTIVE"},select:{id:true}})).map(u=>u.id));
  const orgIds=organizationId?new Set((await prisma.organizationMember.findMany({where:{organizationId,userId:{in:allIds},status:"ACTIVE",removedAt:null},select:{userId:true}})).map(m=>m.userId)):null;
  const targets=groups.filter(g=>g.members.length<=100&&g.members.length>0&&g.members.every(m=>activeIds.has(m.userId)&&(!orgIds||orgIds.has(m.userId)))).map(g=>({id:g.id,name:g.name,members:g.members.map(m=>({id:m.userId,name:m.user.name}))}));
  return reply({targets});
}

/** Recheck every recipient and the exact immutable revision in the canonical
 * message transaction; a changed group or missing source fails closed. */
export async function checkArtifactShare(db:Prisma.TransactionClient,session:SessionPayload,groupId:string,input:ArtifactShare){
  const organizationId=getActiveOrganizationId(session);
  const group=await db.collaborationGroup.findFirst({where:{id:groupId,...shareGroupWhere(organizationId),members:{some:{userId:session.userId,status:"ACTIVE"}}},select:{members:{where:{status:"ACTIVE"},select:{userId:true},take:101}}});
  if(!group)return null;
  const ids=group.members.map(m=>m.userId).sort();
  if(JSON.stringify(ids)!==JSON.stringify([...input.memberIds].sort())||!await eligibleGroupMembers(db,organizationId,ids))return null;
  const version=await shareVersion(db,session,input.scope,input.messageId,input.revision,organizationId);
  if(!version)return null;
  const content=artifactShareText(version);
  if(content.length>4000)return null;
  return {content,versionId:version.id};
}
export async function authorizeArtifactShare(session:SessionPayload,groupId:string,input:ArtifactShare){
  if(!artifactShareSchema.safeParse(input).success||!await allowedScope(session,input.scope,getActiveOrganizationId(session),true)||!await assertGroupMemberForSession(groupId,session))return null;
  return checkArtifactShare(prisma,session,groupId,input);
}
