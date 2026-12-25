import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const base = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const org = process.env.E2E_ORGANIZATION_ID;
const headers = { origin: base, referer: base + "/collaborators" };
test("accepted contact shares one conversation across personal and enterprise contexts", async ({ browser }) => {
  test.setTimeout(120000);
  const dbUrl = new URL(process.env.DATABASE_URL || "postgresql://invalid.invalid/invalid");
  if (!["localhost","127.0.0.1"].includes(dbUrl.hostname) || dbUrl.pathname !== "/dtsc_browser_acceptance" || !["localhost","127.0.0.1"].includes(new URL(base).hostname) || org !== "e2e-erp-professional-org") throw Error("Isolated CI fixture required");
  const db = new PrismaClient();
  const a = await browser.newContext({viewport:{width:390,height:844}}), b = await browser.newContext(), outsider = await browser.newContext();
  const login = async (ctx,email,password,organizationId) => {
    if (!email?.endsWith("@example.test") || !password) throw Error("Synthetic credentials required");
    const r = await ctx.request.post(base+"/api/auth/sign-in",{headers:{origin:base,referer:base+"/auth/sign-in"},data:{email,password,organizationId:organizationId||"",next:"/collaborators"}});
    expect(r.status()).toBe(200);expect((await r.json()).ok).toBe(true);
  };
  try {
    await login(a,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,org);
    await login(b,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD);
    const aa=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
    const bb=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_USER_EMAIL}});
    const third=await db.user.create({data:{email:"contact-outsider-1268@example.test",name:"QA Contact outsider",passwordHash:bb.passwordHash,role:"CLIENT",status:"ACTIVE"}});
    await login(outsider,third.email,process.env.E2E_USER_PASSWORD);
    const invitation=await db.collaborationContactRequest.create({data:{requesterId:bb.id,targetUserId:aa.id}});
    const accepted=await a.request.patch(base+"/api/collaborators/contact-requests/"+invitation.id,{headers,data:{action:"ACCEPT"}});
    expect(accepted.status()).toBe(200);
    const id=(await accepted.json()).groupId;
    const retry=await a.request.patch(base+"/api/collaborators/contact-requests/"+invitation.id,{headers,data:{action:"ACCEPT"}});
    expect(retry.status()).toBe(200);expect((await retry.json()).groupId).toBe(id);
    const other=await b.request.post(base+"/api/collaborators/direct",{headers,data:{targetUserId:aa.id}});
    expect(other.status()).toBe(200);expect((await other.json()).group.id).toBe(id);
    const both=await Promise.all([a.request.post(base+"/api/collaborators/direct",{headers,data:{targetUserId:bb.id}}),b.request.post(base+"/api/collaborators/direct",{headers,data:{targetUserId:aa.id}})]);
    for(const r of both){expect(r.status()).toBe(200);expect((await r.json()).group.id).toBe(id);}
    const group=await db.collaborationGroup.findUniqueOrThrow({where:{id},include:{members:true}});
    expect(group.contextType).toBe("CONTACT_GLOBAL");expect(group.organizationId).toBeNull();expect(group.members.map(m=>m.userId).sort()).toEqual([aa.id,bb.id].sort());
    const route=base+"/api/collaborators/groups/"+id;
    for(const ctx of [a,b]){const list=await ctx.request.get(base+"/api/collaborators/groups");expect(list.status()).toBe(200);expect((await list.json()).groups.some(g=>g.id===id)).toBe(true);}
    expect((await outsider.request.get(route+"/messages")).status()).toBe(403);
    const first=await a.request.post(route+"/messages",{headers,data:{content:"QA1268 A",messageType:"TEXT",clientMessageId:"qa1268-message-a"}});
    expect(first.status()).toBe(201);const mid=(await first.json()).message.id;
    const seen=await b.request.get(route+"/messages");expect(seen.status()).toBe(200);expect((await seen.json()).messages.some(m=>m.id===mid)).toBe(true);
    const before=await a.request.get(route+"/messages");expect((await before.json()).messages.find(m=>m.id===mid).receiptSummary).toMatchObject({deliveredCount:0,readCount:0});
    expect((await outsider.request.post(route+"/read?receipt=1",{headers,data:{read:[mid]}})).status()).toBe(403);
    expect((await a.request.post(route+"/read?receipt=1",{headers,data:{read:[mid]}})).status()).toBe(400);
    expect((await b.request.post(route+"/read?receipt=1",{headers,data:{delivered:[mid]}})).status()).toBe(200);
    const delivered=await a.request.get(route+"/messages");expect((await delivered.json()).messages.find(m=>m.id===mid).receiptSummary).toMatchObject({deliveredCount:1,readCount:0});
    expect((await b.request.post(route+"/read?receipt=1",{headers,data:{read:[mid]}})).status()).toBe(200);
    const read=await a.request.get(route+"/messages");expect((await read.json()).messages.find(m=>m.id===mid).receiptSummary).toMatchObject({deliveredCount:1,readCount:1});
    const reply=await b.request.post(route+"/messages",{headers,data:{content:"QA1268 B",messageType:"TEXT",clientMessageId:"qa1268-message-b"}});
    expect(reply.status()).toBe(201);const replyId=(await reply.json()).message.id;
    const page=await a.newPage();await page.goto(base+"/collaborators?groupId="+id);await expect(page.locator('[data-message-id="'+replyId+'"]')).toBeVisible({timeout:20000});
    await expect.poll(async()=>await db.collaborationGroupMessageRead.count({where:{messageId:replyId,userId:aa.id}}),{timeout:20000}).toBe(1);
    await page.close();
    const notification=await db.notification.findFirst({where:{userId:bb.id,targetUrl:{contains:"groupId="+id},organizationId:null}});expect(notification).not.toBeNull();
    expect((await a.request.patch(route,{headers,data:{groupType:"GROUP"}})).status()).toBe(403);
    expect((await a.request.post(base+"/api/collaborators/groups",{headers,data:{name:"Invalid DIRECT",groupType:"DIRECT",visibility:"PRIVATE"}})).status()).toBe(400);
    const pair=[aa.id,bb.id].sort();
    const legacy=[];
    for(const [contextType,organizationId,owner,peer] of [["ORGANIZATION",org,aa.id,bb.id],["PERSONAL",null,bb.id,aa.id]]){
      const directKey=createHash("sha256").update(contextType+":"+(organizationId||"GLOBAL")+":"+pair.join(":")).digest("hex");
      const old=await db.collaborationGroup.create({data:{name:"QA legacy",groupType:"DIRECT",contextType,organizationId,directKey,ownerId:owner,visibility:"PRIVATE",members:{create:[{userId:owner,role:"OWNER",status:"ACTIVE"},{userId:peer,status:"ACTIVE"}]}}});
      await db.collaborationGroupAuditLog.create({data:{groupId:old.id,actorId:owner,action:"direct.resolve",entityType:"CollaborationGroup",entityId:old.id}});
      const message=await db.collaborationGroupMessage.create({data:{groupId:old.id,authorId:owner,content:"QA legacy",messageType:"TEXT",clientMessageId:"qa1268-legacy-"+contextType}});
      legacy.push({old,message});
    }
    expect((await b.request.get(base+"/api/collaborators/groups/"+legacy[0].old.id+"/messages")).status()).toBe(403);
    const args=["--experimental-strip-types","scripts/repair-contact-direct-1268.mjs","--contact-request="+invitation.id,...legacy.map(x=>"--source="+x.old.id)];
    const dry=JSON.parse(execFileSync(process.execPath,[...args,"--dry-run"],{encoding:"utf8"}));
    expect(dry.mode).toBe("DRY_RUN");expect(dry.messageCount).toBe(2);
    expect(await db.collaborationGroupMessage.count({where:{groupId:{in:legacy.map(x=>x.old.id)}}})).toBe(2);
    const applied=JSON.parse(execFileSync(process.execPath,[...args,"--apply","--approve-private-history","--confirm="+dry.digest],{encoding:"utf8"}));
    expect(applied.canonicalGroupId).toBe(id);
    expect(await db.collaborationGroupMessage.count({where:{id:{in:legacy.map(x=>x.message.id)},groupId:id}})).toBe(2);
    expect(await db.collaborationGroup.count({where:{id:{in:legacy.map(x=>x.old.id)},status:"ARCHIVED"}})).toBe(2);
    const redirectPage=await b.newPage();await redirectPage.goto(base+"/collaborators?groupId="+legacy[0].old.id+"&messageId="+legacy[0].message.id);
    await expect(redirectPage).toHaveURL(new RegExp("groupId="+id));await redirectPage.close();
    await db.collaborationUserBlock.create({data:{blockerId:bb.id,blockedId:aa.id}});
    expect((await a.request.post(route+"/messages",{headers,data:{content:"Blocked",messageType:"TEXT",clientMessageId:"qa1268-blocked"}})).status()).toBe(403);
    await db.collaborationUserBlock.delete({where:{blockerId_blockedId:{blockerId:bb.id,blockedId:aa.id}}});
    // Distinct consented pair with no existing group: exercise concurrent first creation across contexts.
    await db.collaborationContactRequest.create({data:{requesterId:third.id,targetUserId:aa.id,status:"ACCEPTED",respondedAt:new Date()}});
    const concurrent=await Promise.all([
      a.request.post(base+"/api/collaborators/direct",{headers,data:{targetUserId:third.id}}),
      outsider.request.post(base+"/api/collaborators/direct",{headers,data:{targetUserId:aa.id}}),
    ]);
    expect(concurrent.map(r=>r.status()).sort()).toEqual([200,201]);
    const created=await Promise.all(concurrent.map(r=>r.json()));
    expect(created[0].group.id).toBe(created[1].group.id);
    expect(await db.collaborationGroup.count({where:{directKey:created[0].group.directKey}})).toBe(1);
  } finally {await a.close();await b.close();await outsider.close();await db.$disconnect();}
});
