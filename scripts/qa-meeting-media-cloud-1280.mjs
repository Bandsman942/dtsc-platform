import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { chromium } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";

// Explicit opt-in. No production credentials, browser traces or raw tokens.
const env=process.env, org="e2e-erp-professional-org";
const local=["127.0.0.1","localhost"];
const base=new URL(env.E2E_BASE_URL||"http://127.0.0.1:3000");
const safeDb=value=>{const u=new URL(value||"postgresql://invalid/invalid");return local.includes(u.hostname)&&u.pathname==="/dtsc_meeting_media_acceptance";};
assert.ok(env.MEETING_MEDIA_TEST_CONFIRM_ISOLATED==="dedicated-test-project-only"&&env.VERCEL_ENV!=="production"&&safeDb(env.DATABASE_URL)&&(!env.DIRECT_URL||safeDb(env.DIRECT_URL))&&base.protocol==="http:"&&local.includes(base.hostname)&&base.pathname==="/","Isolated local test environment required");
assert.equal(env.MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID,org);
assert.equal(env.E2E_ORGANIZATION_ID,org);
for(const key of ["MEETING_MEDIA_ACCEPTANCE_ENABLED","MEETING_MEDIA_WORKER_ENABLED","MEETING_MEDIA_WEBHOOK_ENABLED"])assert.equal(env[key],"true",key);
for(const key of ["LIVEKIT_API_KEY","LIVEKIT_API_SECRET","MEETING_MEDIA_WEBHOOK_KEY","MEETING_MEDIA_WEBHOOK_SECRET","MEETING_MEDIA_WORKER_SECRET","E2E_ADMIN_EMAIL","E2E_ADMIN_PASSWORD","E2E_USER_EMAIL","E2E_USER_PASSWORD"])assert.ok(env[key],"Missing isolated fixture setting: "+key);
assert.ok(env.MEETING_MEDIA_WEBHOOK_KEY!==env.LIVEKIT_API_KEY&&env.MEETING_MEDIA_WEBHOOK_SECRET!==env.LIVEKIT_API_SECRET&&env.MEETING_MEDIA_WORKER_SECRET!==env.CRON_SECRET,"Distinct test credentials required");
const cloud=new URL(env.LIVEKIT_URL||"https://invalid");
assert.ok(cloud.protocol==="wss:"&&cloud.hostname.endsWith(".livekit.cloud")&&cloud.hostname===env.MEETING_MEDIA_TEST_LIVEKIT_HOST&&!cloud.username&&!cloud.password&&!cloud.port&&cloud.pathname==="/"&&!cloud.search&&!cloud.hash,"Explicit test LiveKit host required");
assert.ok(env.E2E_ADMIN_EMAIL.endsWith("@example.test")&&env.E2E_USER_EMAIL.endsWith("@example.test")&&env.E2E_ADMIN_EMAIL!==env.E2E_USER_EMAIL,"Synthetic accounts required");
const sdk=resolve("node_modules/livekit-client/dist/livekit-client.umd.min.js");
assert.ok(existsSync(sdk),"Pinned local browser SDK missing");
const db=new PrismaClient();
let browser,owner,guest;
const meetings=[];
let phase="preflight";
const headers={origin:base.origin,referer:base.origin+"/dashboard"};
const endpoint=base.origin+"/api/enterprise/"+org+"/meetings";
async function ok(response,status,label){assert.equal(response.status(),status,label);return response.json();}
async function poll(fn,label,timeout=30000){const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await delay(500);}throw Error(label);}
async function lobby(context,id,command){return (await ok(await context.request.post(endpoint+"/"+id+"/actions",{headers,data:{action:"LOBBY",command}}),200,"lobby "+command.action)).lobby;}
async function grant(context,id){
  const g=await ok(await context.request.post(endpoint+"/"+id+"/actions",{headers,data:{action:"MEDIA_JOIN"}}),200,"grant");
  assert.ok(g.token&&new URL(g.livekitUrl).origin===cloud.origin,"Unexpected grant provider");
  const claims=JSON.parse(Buffer.from(g.token.split(".")[1],"base64url").toString("utf8"));
  assert.ok(claims.iss===env.LIVEKIT_API_KEY,"Unexpected grant issuer");
  return g;
}
async function worker(){return ok(await owner.request.post(base.origin+"/api/internal/workflows/process?meetingMedia=1",{headers:{Authorization:"Bearer "+env.MEETING_MEDIA_WORKER_SECRET}}),200,"real worker");}
async function probePage(context){
  const p=await context.newPage(),url=base.origin+"/__qa_1280_media_probe";
  await p.route(url,route=>route.fulfill({contentType:"text/html",body:"<!doctype html><title>Isolated media test</title><body></body>"}));
  await p.goto(url);await p.addScriptTag({path:sdk});return p;
}
async function connect(page,g){await page.evaluate(async ({url,token})=>{const room=new LivekitClient.Room({adaptiveStream:false,dynacast:true});window.qaRoom=room;await room.connect(url,token,{autoSubscribe:true});},{url:g.livekitUrl,token:g.token});}
async function publish(page,video){await page.evaluate(async video=>{await window.qaRoom.localParticipant.setMicrophoneEnabled(true);if(video)await window.qaRoom.localParticipant.setCameraEnabled(true);},video);}
async function stats(page,remote,source){
  return page.evaluate(async ({remote,source})=>{
    const publication=window.qaRoom.remoteParticipants.get(remote)?.getTrackPublication(source);
    const report=await publication?.track?.getRTCStatsReport();
    let bytes=0,frames=0,energy=0;
    report?.forEach(s=>{if(s.type==="inbound-rtp"){bytes+=s.bytesReceived||0;frames+=s.framesDecoded||0;energy+=s.totalAudioEnergy||0;}});
    return {bytes,frames,energy,muted:publication?.isMuted===true,exists:Boolean(publication?.track)};
  },{remote,source});
}
async function confirmFlow(page,remote,source){
  await poll(async()=>{const s=await stats(page,remote,source);return s.exists&&s.bytes>0;},"missing remote track "+source);
  const a=await stats(page,remote,source);
  await poll(async()=>{const b=await stats(page,remote,source);return b.bytes>a.bytes&&(source==="microphone"?b.energy>a.energy:b.frames>a.frames);},"no received media growth "+source);
}
async function terminal(id,revision){
  const response=await owner.request.post(endpoint+"/"+id+"/actions",{headers,data:{action:"CANCEL",revision,comment:"Isolated media acceptance complete"}});
  assert.ok(response.ok(),"meeting cancellation failed");
  await poll(async()=>{await worker();const room=await db.enterpriseMeetingMediaRoom.findFirst({where:{organizationId:org,meetingId:id}});return room?.status==="CLOSED"&&Boolean(room.providerClosedAt);},"provider room closure not confirmed",90000);
}
try{
  const host=await db.user.findUniqueOrThrow({where:{email:env.E2E_ADMIN_EMAIL}});
  const participant=await db.user.findUniqueOrThrow({where:{email:env.E2E_USER_EMAIL}});
  const tenant=await db.organization.findUniqueOrThrow({where:{id:org}});
  assert.equal(tenant.slug,"e2e-erp-professional");
  assert.ok(await db.enterpriseMeetingMediaGrant.count()===0&&await db.enterpriseMeetingMediaRoom.count()===0,"Fresh disposable database required");
  await db.organizationMember.upsert({where:{organizationId_userId:{organizationId:org,userId:participant.id}},update:{role:"OWNER",status:"ACTIVE",removedAt:null},create:{organizationId:org,userId:participant.id,role:"OWNER",status:"ACTIVE",joinedAt:new Date()}});
  await db.enterpriseModule.upsert({where:{organizationId_moduleCode:{organizationId:org,moduleCode:"MEETINGS"}},update:{isEnabled:true},create:{organizationId:org,moduleCode:"MEETINGS",labelFr:"Réunions",labelEn:"Meetings",moduleCategory:"QA",isEnabled:true,requiresPlanLevel:"BUSINESS"}});
  browser=await chromium.launch({args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
  owner=await browser.newContext({permissions:["microphone","camera"]});
  guest=await browser.newContext({permissions:["microphone","camera"]});
  for(const [context,email,password] of [[owner,env.E2E_ADMIN_EMAIL,env.E2E_ADMIN_PASSWORD],[guest,env.E2E_USER_EMAIL,env.E2E_USER_PASSWORD]])assert.ok((await context.request.post(base.origin+"/api/auth/sign-in",{headers,data:{email,password,organizationId:org,next:"/dashboard"}})).ok(),"synthetic sign-in");
  assert.deepEqual(await ok(await owner.request.get(endpoint+"?conferenceAvailability=1"),200,"availability"),{available:true});
  for(const mode of ["DTSC_AUDIO","DTSC_VIDEO"]){
    phase=mode+" schedule";
    const title="QA1280 "+randomUUID();
    const group=await db.collaborationGroup.create({data:{name:title,ownerId:host.id,organizationId:org,contextType:"ORGANIZATION",groupType:"PROJECT",members:{create:[{userId:host.id,role:"OWNER",status:"ACTIVE"},{userId:participant.id,role:"MEMBER",status:"ACTIVE"}]}}});
    const created=await ok(await owner.request.post(endpoint,{headers,data:{title,collaborationGroupId:group.id,locationMode:"ONLINE",conferenceMode:mode,startAt:new Date(Date.now()-1000).toISOString(),endAt:new Date(Date.now()+600000).toISOString(),requestKey:randomUUID(),participants:[{userId:participant.id,role:"PARTICIPANT"}]}}),201,"create canonical meeting");
    const id=created.meeting.id;meetings.push(id);
    const same=await db.enterpriseMeeting.findFirstOrThrow({where:{id,organizationId:org,collaborationGroupId:group.id}});assert.equal(same.conferenceMode,mode);
    assert.equal((await lobby(owner,id,{action:"OPEN_OR_REQUEST"})).status,"ADMITTED");
    assert.equal((await lobby(guest,id,{action:"OPEN_OR_REQUEST"})).status,"WAITING");
    assert.equal((await guest.request.post(endpoint+"/"+id+"/actions",{headers,data:{action:"MEDIA_JOIN"}})).status(),403);
    await lobby(owner,id,{action:"ADMIT",targetUserId:participant.id});
    assert.equal((await lobby(guest,id,{action:"STATUS"})).status,"ADMITTED");
    phase=mode+" provider connection";
    const hp=await probePage(owner),gp=await probePage(guest);
    await Promise.all([connect(hp,await grant(owner,id)),connect(gp,await grant(guest,id))]);
    await Promise.all([publish(hp,mode==="DTSC_VIDEO"),publish(gp,mode==="DTSC_VIDEO")]);
    phase=mode+" actual RTP";
    await Promise.all([confirmFlow(hp,participant.id,"microphone"),confirmFlow(gp,host.id,"microphone")]);
    if(mode==="DTSC_VIDEO"){
      await Promise.all([confirmFlow(hp,participant.id,"camera"),confirmFlow(gp,host.id,"camera")]);
      await hp.evaluate(async()=>{
        const c=document.createElement("canvas");c.width=320;c.height=180;document.body.append(c);
        const ctx=c.getContext("2d");let frame=0;
        window.qaScreenTimer=setInterval(()=>{ctx.fillStyle=frame++%2?"#ffffff":"#000000";ctx.fillRect(0,0,320,180);},100);
        const track=c.captureStream(10).getVideoTracks()[0];window.qaScreenTrack=track;
        await window.qaRoom.localParticipant.publishTrack(track,{source:LivekitClient.Track.Source.ScreenShare,simulcast:false});
      });
      await confirmFlow(gp,host.id,"screen_share");
      await hp.evaluate(async()=>{await window.qaRoom.localParticipant.unpublishTrack(window.qaScreenTrack);window.qaScreenTrack.stop();clearInterval(window.qaScreenTimer);});
      await poll(async()=>!(await stats(gp,host.id,"screen_share")).exists,"screen source not removed");
    }
    phase=mode+" microphone mute";
    await hp.evaluate(()=>window.qaRoom.localParticipant.setMicrophoneEnabled(false));
    await poll(async()=>(await stats(gp,host.id,"microphone")).muted,"remote mute not observed");
    await delay(1000);const muted=await stats(gp,host.id,"microphone");await delay(1500);
    assert.ok((await stats(gp,host.id,"microphone")).energy-muted.energy<0.01,"unexpected microphone energy during mute");
    await hp.evaluate(()=>window.qaRoom.localParticipant.setMicrophoneEnabled(true));await confirmFlow(gp,host.id,"microphone");
    phase=mode+" signed presence";
    await poll(async()=>await db.enterpriseMeetingMediaFact.count({where:{organizationId:org,meetingId:id,eventType:"participant_joined",userId:{in:[host.id,participant.id]}}})>=2,"provider webhook joins not observed",45000);
    phase=mode+" provider revocation";
    const replay=await grant(guest,id);
    await lobby(owner,id,{action:"REVOKE",targetUserId:participant.id});
    await poll(async()=>{await worker();const g=await db.enterpriseMeetingMediaGrant.findFirst({where:{organizationId:org,meetingId:id,userId:participant.id}});return g?.status==="REVOKED"&&Boolean(g.providerConfirmedAt);},"provider did not acknowledge removal",60000);
    await poll(()=>gp.evaluate(()=>window.qaRoom.state==="disconnected"),"guest still connected");
    assert.ok(Date.parse(replay.expiresAt)>Date.now(),"replay probe token expired before test");
    const rejoined=await gp.evaluate(async({url,token})=>{const room=new LivekitClient.Room();try{await room.connect(url,token);return true;}catch{return false;}finally{await room.disconnect();}},{url:replay.livekitUrl,token:replay.token});
    assert.equal(rejoined,false,"revoked credential accepted by provider");
    assert.equal((await guest.request.post(endpoint+"/"+id+"/actions",{headers,data:{action:"MEDIA_JOIN"}})).status(),403);
    phase=mode+" provider room closure";
    const current=await db.enterpriseMeeting.findUniqueOrThrow({where:{id}});await terminal(id,current.revision);
    await poll(()=>hp.evaluate(()=>window.qaRoom.state==="disconnected"),"host still connected");
    await poll(async()=>await db.enterpriseMeetingMediaFact.count({where:{organizationId:org,meetingId:id,eventType:"participant_left",userId:{in:[host.id,participant.id]}}})>=2,"provider webhook departures not observed",45000);
    await hp.close();await gp.close();
    console.log(mode+": real Cloud media, mute, revocation, replay denial, signed presence and room closure passed");
  }
  console.log("Cloud transport acceptance passed; physical devices, OS screen picker and complete application OWNER_E2E remain separate.");
}catch{
  console.error("Cloud acceptance failed at phase: "+phase);process.exitCode=1;
}finally{
  // Preserve ledger on failure. Never orphan a provider room.
  if(owner)for(const id of meetings){try{
    const m=await db.enterpriseMeeting.findUnique({where:{id}});
    if(m&&["SCHEDULED","IN_PROGRESS"].includes(m.status))await terminal(id,m.revision);
  }catch{console.error("Cleanup not confirmed; retain sandbox and continue maintenance.");process.exitCode=1;}}
  await browser?.close();await db.$disconnect();
}
