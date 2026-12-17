import assert from "node:assert/strict";
import { createECDH, createHash, createPublicKey, createDecipheriv, hkdfSync, randomBytes, randomUUID, verify } from "node:crypto";
import { createServer } from "node:https";
import { readFile } from "node:fs/promises";
import { lookup } from "node:dns/promises";
import { PrismaClient } from "@prisma/client";
import { request } from "@playwright/test";

const base=process.env.E2E_BASE_URL;
const dbUrl=new URL(process.env.DATABASE_URL||"postgresql://invalid/invalid");
const host="push-1294.example.test", origin="https://"+host;
const org=process.env.E2E_ORGANIZATION_ID;
const dir=process.env.DTSC_PUSH_TEST_DIR;
assert.ok(process.env.CI==="true" && process.env.GITHUB_ACTIONS==="true" && base==="http://127.0.0.1:3000" && dbUrl.hostname==="localhost" && dbUrl.pathname==="/dtsc_browser_acceptance" && org==="e2e-erp-professional-org" && dir && process.env.NODE_EXTRA_CA_CERTS===dir+"/cert.pem","Disposable CI only");
const addresses=await lookup(host,{all:true});
assert.ok(addresses.length && addresses.every(item=>item.address==="127.0.0.1"),"Receiver must resolve exclusively to the isolated loopback");
const db=new PrismaClient();
const ctx=await request.newContext({baseURL:base});
const marker="QA1294-push-"+randomUUID();
const keys=new Map(), received=[], errors=[];
const vapidKey=Buffer.from(process.env.NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY||"","base64url");
assert.equal(vapidKey.length,65);
const vapidPublic=createPublicKey({key:{kty:"EC",crv:"P-256",x:vapidKey.subarray(1,33).toString("base64url"),y:vapidKey.subarray(33).toString("base64url")},format:"jwk"});
const kdf=(ikm,salt,info,n)=>Buffer.from(hkdfSync("sha256",ikm,salt,info,n));
const server=createServer({key:await readFile(dir+"/key.pem"),cert:await readFile(dir+"/cert.pem"),minVersion:"TLSv1.2"},async(req,res)=>{
  try{
    assert.equal(req.method,"POST");
    assert.equal(req.headers.host,host);
    const target=keys.get(req.url);
    assert.ok(target,"Unregistered destination");
    assert.equal(req.headers["content-encoding"],"aes128gcm");
    assert.equal(req.headers["content-type"],"application/octet-stream");
    assert.equal(req.headers.ttl,"60");
    const match=/^vapid t=([^, ]+), k=([^, ]+)$/.exec(req.headers.authorization||"");
    assert.ok(match,"VAPID authorization missing");
    assert.equal(match[2],vapidKey.toString("base64url"));
    const [header,body,signature]=match[1].split(".");
    assert.ok(verify("sha256",Buffer.from(header+"."+body),{key:vapidPublic,dsaEncoding:"ieee-p1363"},Buffer.from(signature,"base64url")),"VAPID signature");
    assert.equal(JSON.parse(Buffer.from(header,"base64url")).alg,"ES256");
    const jwt=JSON.parse(Buffer.from(body,"base64url"));
    const now=Math.floor(Date.now()/1000);
    assert.equal(jwt.aud,origin);
    assert.ok(jwt.exp>now && jwt.exp<=now+86400);
    assert.equal(jwt.sub,"mailto:qa1294@example.test");
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;assert.ok(size<=4096);chunks.push(chunk);}
    const wire=Buffer.concat(chunks);
    assert.equal(wire.readUInt32BE(16),4096);
    assert.equal(wire[20],65);
    const ephemeral=wire.subarray(21,86), encrypted=wire.subarray(86);
    const shared=target.ecdh.computeSecret(ephemeral);
    const info=Buffer.concat([Buffer.from("WebPush: info\\0"),target.ecdh.getPublicKey(),ephemeral]);
    const ikm=kdf(shared,target.auth,info,32);
    const cek=kdf(ikm,wire.subarray(0,16),Buffer.from("Content-Encoding: aes128gcm\\0"),16);
    const nonce=kdf(ikm,wire.subarray(0,16),Buffer.from("Content-Encoding: nonce\\0"),12);
    const decipher=createDecipheriv("aes-128-gcm",cek,nonce);
    decipher.setAuthTag(encrypted.subarray(-16));
    const plain=Buffer.concat([decipher.update(encrypted.subarray(0,-16)),decipher.final()]);
    assert.equal(plain.at(-1),2);
    const payload=JSON.parse(plain.subarray(0,-1).toString("utf8"));
    received.push({path:req.url,payload,status:target.status});
    res.writeHead(target.status).end();
  }catch{
    // Never print authorization, key material, endpoint or decrypted bodies.
    errors.push("invalid encrypted Web Push request");
    res.writeHead(400).end();
  }
});
const headers={origin:base,referer:base+"/settings"};
const workerHeaders={authorization:"Bearer "+process.env.E2E_CRON_SECRET};
const reminderWorker="/api/internal/workflows/process?calendarReminders=1";
const pushWorker="/api/internal/web-push/process?batch=50";
const eventIds=[],notificationIds=[],subscriptionIds=[];
let admin,oldPreference;
const check=async(response,status)=>{assert.equal(response.status(),status,"Unexpected HTTP status");return response.json();};
async function subscribe(path,status){
  const ecdh=createECDH("prime256v1");ecdh.generateKeys();
  const auth=randomBytes(16);
  keys.set(path,{ecdh,auth,status});
  const result=await check(await ctx.post("/api/push/subscriptions",{headers,data:{endpoint:origin+path,keys:{p256dh:ecdh.getPublicKey().toString("base64url"),auth:auth.toString("base64url")}}}),200);
  subscriptionIds.push(result.subscriptionId);
  return result.subscriptionId;
}
async function due(){
  const start=new Date(Date.now()+600000);
  const event=await db.internalCalendarEvent.create({data:{organizationId:org,createdBy:admin.id,ownerCollaboratorId:admin.memberships[0].id,sourceModule:"CALENDAR",eventType:"Autre",title:marker+" confidential title",description:marker+" confidential body",visibility:"Privé",startDateTime:start,endDateTime:new Date(start.getTime()+3600000),status:"Planifié",reminderMinutes:15}});
  eventIds.push(event.id);
  const idempotencyKey=JSON.stringify(["CALENDAR_OWNER_START_1294",org,event.id,admin.id,start.toISOString(),15]);
  const id="wf_"+createHash("sha256").update(idempotencyKey).digest("hex").slice(0,48);
  notificationIds.push(id);
  await db.enterpriseWorkReminder.create({data:{organizationId:org,entityType:"InternalCalendarEvent",entityId:event.id,reminderType:"CALENDAR_OWNER_START_1294",userId:admin.id,idempotencyKey,remindAt:new Date(start.getTime()-900000),status:"SCHEDULED"}});
  await check(await ctx.get(reminderWorker,{headers:workerHeaders}),200);
  const notice=await db.notification.findUniqueOrThrow({where:{id}});
  assert.equal(notice.userId,admin.id);assert.equal(notice.organizationId,org);
  assert.equal(notice.targetUrl,"/calendar?event="+event.id);
  const row=await db.enterpriseDomainEvent.findFirstOrThrow({where:{idempotencyKey:"platform:web-push:"+id}});
  assert.equal(row.processingStatus,"PENDING");
  return {id,eventId:event.id,rowId:row.id};
}
async function processPush(){
  // Fail closed if any subscription other than our own synthetic destinations exists.
  assert.equal(await db.pushSubscription.count({where:{id:{notIn:subscriptionIds}}}),0);
  return check(await ctx.get(pushWorker,{headers:workerHeaders}),200);
}
function verifyPayload(entry,reminder){
  assert.equal(entry.payload.type,"CALENDAR");
  assert.equal(entry.payload.url,"/calendar?event="+reminder.eventId);
  assert.equal(entry.payload.tag,"dtsc-calendar-"+reminder.id);
  assert.equal(entry.payload.title,"Nouvelle notification DTSC");
  assert.equal(entry.payload.body,"Ouvrez DTSC Platform pour consulter les détails.");
  assert.ok(!JSON.stringify(entry.payload).includes(marker));
}
try{
  assert.equal(await db.pushSubscription.count(),0,"No external subscriptions allowed");
  assert.equal(await db.enterpriseDomainEvent.count({where:{eventType:"PLATFORM_WEB_PUSH_NOTIFICATION",processingStatus:{in:["PENDING","FAILED","PROCESSING"]}}}),0,"Fresh push queue required");
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(443,"127.0.0.1",resolve);});
  const user=await db.user.findUniqueOrThrow({where:{email:process.env.E2E_ADMIN_EMAIL}});
  assert.ok(user.email.endsWith("@example.test"));
  const membership=await db.organizationMember.findUniqueOrThrow({where:{organizationId_userId:{organizationId:org,userId:user.id}}});
  admin={...user,memberships:[membership]};
  oldPreference=await db.userSessionPreference.findUnique({where:{userId:user.id}});
  await db.userSessionPreference.upsert({where:{userId:user.id},create:{userId:user.id,pushNotificationContentMode:"PRIVATE"},update:{pushNotificationContentMode:"PRIVATE",notificationQuietStartMinute:null,notificationQuietEndMinute:null}});
  await check(await ctx.post("/api/auth/sign-in",{headers,data:{email:admin.email,password:process.env.E2E_ADMIN_PASSWORD,organizationId:org,next:"/calendar"}}),200);
  const config=await check(await ctx.get("/api/push/subscriptions"),200);
  assert.equal(config.configured,true);assert.equal(config.vapidPublicKey,vapidKey.toString("base64url"));
  const active=await subscribe("/active",201);
  const stale=await subscribe("/expired",410);
  assert.equal((await ctx.get(pushWorker)).status(),401);
  assert.equal((await ctx.get(pushWorker,{headers:{authorization:"Bearer invalid-qa-secret"}})).status(),401);
  const first=await due();
  const results=await Promise.all([processPush(),processPush()]);
  assert.equal(results.reduce((sum,x)=>sum+x.delivered,0),1);
  assert.deepEqual(errors,[]);
  assert.equal(received.length,2);
  for(const entry of received)verifyPayload(entry,first);
  assert.equal(received.filter(x=>x.path==="/active"&&x.status===201).length,1);
  assert.equal(await db.pushSubscription.count({where:{id:stale}}),0);
  assert.equal(await db.pushSubscription.count({where:{id:active}}),1);
  assert.equal((await db.enterpriseDomainEvent.findUniqueOrThrow({where:{id:first.rowId}})).processingStatus,"PROCESSED");
  await processPush();assert.equal(received.length,2,"Replay must not redeliver processed job");

  // A transient failure on the single remaining endpoint must retain the job.
  keys.get("/active").status=503;
  const retry=await due();
  await processPush();
  const failed=await db.enterpriseDomainEvent.findUniqueOrThrow({where:{id:retry.rowId}});
  assert.equal(failed.processingStatus,"FAILED");
  assert.equal(failed.attemptCount,1);
  assert.ok(failed.availableAt>new Date());
  verifyPayload(received.at(-1),retry);
  keys.get("/active").status=201;
  // Move only our own fixture clock to avoid waiting for retry backoff.
  await db.enterpriseDomainEvent.update({where:{id:retry.rowId},data:{availableAt:new Date(0)}});
  await processPush();
  const processed=await db.enterpriseDomainEvent.findUniqueOrThrow({where:{id:retry.rowId}});
  assert.equal(processed.processingStatus,"PROCESSED");assert.equal(processed.attemptCount,2);
  assert.equal(received.length,4);verifyPayload(received.at(-1),retry);
  assert.equal(received.at(-1).status,201);

  await db.user.update({where:{id:admin.id},data:{pushNotificationsEnabled:false}});
  const optedOut=await due();await processPush();
  assert.equal(received.length,4);assert.equal((await db.enterpriseDomainEvent.findUniqueOrThrow({where:{id:optedOut.rowId}})).processingStatus,"PROCESSED");
  assert.ok(await db.notification.findUnique({where:{id:optedOut.id}}));
  assert.deepEqual(errors,[]);
  console.log("PASS #1294: actual HTTPS POST, independent VAPID signature and AES-GCM decryption, one accepted delivery, 410 cleanup, concurrent claim/replay, 503 retry, private payload and opt-out. No external provider/device claimed.");
}finally{
  try{
    await db.enterpriseDomainEvent.deleteMany({where:{organizationId:org,idempotencyKey:{in:notificationIds.map(id=>"platform:web-push:"+id)}}});
    await db.notification.deleteMany({where:{id:{in:notificationIds}}});
    await db.enterpriseWorkReminder.deleteMany({where:{organizationId:org,entityType:"InternalCalendarEvent",entityId:{in:eventIds}}});
    await db.internalCalendarEvent.deleteMany({where:{organizationId:org,id:{in:eventIds}}});
    await db.pushSubscription.deleteMany({where:{id:{in:subscriptionIds}}});
    if(admin){
      await db.user.update({where:{id:admin.id},data:{pushNotificationsEnabled:admin.pushNotificationsEnabled}});
      if(oldPreference)await db.userSessionPreference.update({where:{userId:admin.id},data:{pushNotificationContentMode:oldPreference.pushNotificationContentMode,notificationQuietStartMinute:oldPreference.notificationQuietStartMinute,notificationQuietEndMinute:oldPreference.notificationQuietEndMinute}});
      else await db.userSessionPreference.deleteMany({where:{userId:admin.id}});
    }
  }finally{
    await ctx.dispose();await db.$disconnect();
    if(server.listening)await new Promise(resolve=>server.close(resolve));
  }
}
