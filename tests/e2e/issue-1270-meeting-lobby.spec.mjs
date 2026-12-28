import { expect, test } from "./support/test.mjs";
import { PrismaClient } from "@prisma/client";
import { randomUUID } from "node:crypto";

test("ERP #1270 shared lobby and canonical meeting admission", async ({ browser }) => {
  const base = process.env.E2E_BASE_URL || "";
  const database = new URL(process.env.DATABASE_URL || "postgresql://invalid/invalid");
  const organizationId = process.env.E2E_ORGANIZATION_ID;
  if (process.env.CI !== "true" || !["localhost","127.0.0.1"].includes(database.hostname) || database.pathname !== "/dtsc_browser_acceptance" || !["localhost","127.0.0.1"].includes(new URL(base).hostname) || organizationId !== "e2e-erp-professional-org") throw Error("Isolated synthetic acceptance required");
  const db = new PrismaClient();
  const owner = await browser.newContext();
  const outside = await browser.newContext();
  const tag = randomUUID();
  const title = "QA1270 " + tag;
  const headers = { origin: base, referer: base + "/dashboard" };
  let meetingId, groupId, prior;
  const moduleWhere = { organizationId_moduleCode: { organizationId, moduleCode: "MEETINGS" } };
  try {
    prior = await db.enterpriseModule.findUnique({ where: moduleWhere });
    await db.enterpriseModule.upsert({ where: moduleWhere, update: { isEnabled: true }, create: { organizationId, moduleCode: "MEETINGS", labelFr: "Réunions", labelEn: "Meetings", moduleCategory: "OPERATIONS", isEnabled: true, requiresPlanLevel: "BUSINESS" } });
    for (const [context,email,password,org] of [[owner,process.env.E2E_ADMIN_EMAIL,process.env.E2E_ADMIN_PASSWORD,organizationId],[outside,process.env.E2E_USER_EMAIL,process.env.E2E_USER_PASSWORD,""]]) {
      if (!email?.endsWith("@example.test")) throw Error("Synthetic account required");
      const login = await context.request.post(base + "/api/auth/sign-in", { headers, data: { email,password,organizationId:org,next:"/dashboard" } });
      // Preserve the HTTP failure in diagnostics without printing credentials or cookies.
      expect(login.ok(), `Synthetic meeting sign-in (${org ? "owner" : "outside"}) HTTP ${login.status()}`).toBeTruthy();
    }
    const endpoint = base + "/api/enterprise/" + organizationId + "/meetings";
    const availability = await owner.request.get(endpoint+"?conferenceAvailability=1");
    expect(availability.status()).toBe(200);
    expect(await availability.json()).toEqual({available:false});
    expect(availability.headers()["cache-control"]).toContain("no-store");
    expect((await outside.request.get(endpoint+"?conferenceAvailability=1")).ok()).toBe(false);
    const payload = { title, newGroupName: title, locationMode: "ONLINE", conferenceMode: "DTSC_VIDEO", startAt: new Date(Date.now()-60000).toISOString(), endAt: new Date(Date.now()+600000).toISOString(), requestKey: tag, participants: [] };
    const created = await owner.request.post(endpoint,{ headers, data: payload });
    expect(created.status(), await created.text()).toBe(201);
    const meeting = (await created.json()).meeting;
    meetingId = meeting.id; groupId = meeting.collaborationGroupId;
    expect(groupId).toBeTruthy();
    const replay = await owner.request.post(endpoint, { headers, data: payload });
    expect(replay.status()).toBe(200);
    expect((await replay.json()).meeting.id).toBe(meetingId);
    const notes = endpoint + "/" + meetingId + "/coordination?privateNote=1";
    const ownNote = await owner.request.post(notes,{headers,data:{content:"Personal QA only",revision:0}});
    expect(ownNote.status(),await ownNote.text()).toBe(200);
    expect((await ownNote.json()).note.revision).toBe(1);
    expect((await owner.request.get(notes)).headers()["cache-control"]).toContain("no-store");
    expect((await outside.request.get(notes)).ok()).toBe(false);
    expect((await owner.request.post(notes,{headers,data:{content:"Stale",revision:0}})).status()).toBe(409);
    expect((await owner.request.get(notes+"&export=pdf")).status()).toBe(400);
    expect((await owner.request.get(notes.replace("privateNote=1","privateNote=0"))).status()).toBe(400);
    const action = endpoint + "/" + meetingId + "/actions";
    const status = await owner.request.post(action,{ headers, data:{action:"LOBBY",command:{action:"STATUS"}} });
    expect(status.status()).toBe(409);
    expect(await db.collaborationGroupCall.count({ where:{enterpriseMeetingId:meetingId} })).toBe(0);
    const denied = await outside.request.post(action,{ headers, data:{action:"LOBBY",command:{action:"OPEN_OR_REQUEST"}} });
    expect(denied.status()).toBe(403);
    const page = await owner.newPage();
    await page.goto(base + "/enterprise-modules/MEETINGS");
    await page.getByRole("button",{name:/^(Nouvelle réunion|New meeting)$/i}).click();
    const form = page.getByRole("dialog");
    const conference = form.locator('select[name="conferenceMode"]');
    await expect(form).toContainText(/appels DTSC programmés ne sont pas encore disponibles|Scheduled DTSC calls are not yet available/i);
    await expect(conference).toHaveValue("EXTERNAL");
    await expect(conference.locator('option[value="DTSC_AUDIO"],option[value="DTSC_VIDEO"]')).toHaveCount(0);
    await expect(form).not.toContainText(/LiveKit|version candidate|candidate version/);
    await page.goto(base + "/enterprise-modules/MEETINGS?meeting=" + encodeURIComponent(meetingId));
    const lobby = page.locator("[data-meeting-lobby]");
    await expect(lobby).toBeVisible();
    await lobby.getByRole("button",{name:/Ouvrir \/ demander|Open \/ request/}).click();
    await expect(lobby.getByRole("status")).toContainText(/Accès autorisé|Access granted/);
    await expect(lobby).toContainText(/appels DTSC programmés ne sont pas encore disponibles|Scheduled DTSC calls are not yet available/i);
    await expect(lobby).not.toContainText(/LiveKit|version candidate|candidate version/);
    const room = await db.collaborationGroupCall.findUniqueOrThrow({ where:{enterpriseMeetingId:meetingId} });
    expect(await db.collaborationGroupCallParticipant.count({where:{callId:room.id}})).toBe(0);
    expect((await outside.request.post(action,{headers,data:{action:"MEDIA_JOIN"}})).status()).toBe(403);
    const mediaDisabled=await owner.request.post(action,{headers,data:{action:"MEDIA_JOIN"}});
    expect(mediaDisabled.status()).toBe(503);expect((await mediaDisabled.json()).error).toBe("MEETING_MEDIA_DISABLED");
    expect(mediaDisabled.headers()["cache-control"]).toContain("no-store");
    expect(await db.enterpriseMeetingMediaGrant.count({where:{organizationId,meetingId}})).toBe(0);
    const legacy = await owner.request.post(base+"/api/collaborators/calls/"+room.id+"/join",{headers,data:{}});
    expect(legacy.ok()).toBe(false);
    const groupView = await owner.request.get(endpoint+"?"+new URLSearchParams({groupMeetings:groupId}));
    expect(groupView.ok()).toBeTruthy();
    expect((await groupView.json()).meetings.some(row=>row.id===meetingId&&row.canUseLobby)).toBe(true);
    const cancelled = await owner.request.post(action,{headers,data:{action:"CANCEL",revision:meeting.revision,comment:"QA cancellation"}});
    expect(cancelled.ok(),await cancelled.text()).toBeTruthy();
    expect((await db.collaborationGroupCall.findUniqueOrThrow({where:{id:room.id}})).status).toBe("ENDED");
    expect((await owner.request.post(action,{headers,data:{action:"LOBBY",command:{action:"STATUS"}}})).status()).toBe(409);
    // A synthetic completed occurrence with one published and one draft version.
    await db.enterpriseMeeting.update({where:{id:meetingId},data:{status:"COMPLETED"}});
    await db.enterpriseMeetingMinutesVersion.createMany({data:[{organizationId,meetingId,versionNumber:1,content:"Published QA report",status:"PUBLISHED",createdByUserId:meeting.organizerUserId,publishedByUserId:meeting.organizerUserId,publishedAt:new Date()},{organizationId,meetingId,versionNumber:2,content:"Unpublished QA report",status:"DRAFT",createdByUserId:meeting.organizerUserId}]});
    const exportEndpoint=endpoint+"/"+meetingId+"/coordination?";
    for(const [format,signature] of [["pdf","%PDF"],["docx","PK"]]){
      const url=exportEndpoint+new URLSearchParams({export:format,version:"1",groupId});
      const result=await owner.request.get(url);
      expect(result.status(),await result.text()).toBe(200);
      expect(result.headers()["cache-control"]).toContain("no-store");
      const bytes=await result.body();
      expect(bytes.subarray(0,signature.length).toString()).toBe(signature);
      expect(bytes.includes(Buffer.from("Published QA report"))).toBe(true);
      expect(bytes.includes(Buffer.from("Unpublished QA report"))).toBe(false);
      expect((await outside.request.get(url)).ok()).toBe(false);
      expect((await owner.request.get(exportEndpoint+new URLSearchParams({export:format,version:"2",groupId}))).status()).toBe(404);
    }
  } finally {
    if (meetingId) {
      await db.enterpriseMeetingMinutesVersion.deleteMany({where:{organizationId,meetingId}});
      await db.enterpriseOperationalEvent.deleteMany({where:{organizationId,entityId:meetingId}});
      await db.enterpriseMeeting.deleteMany({where:{organizationId,id:meetingId}});
    }
    if (groupId) await db.collaborationGroup.deleteMany({where:{organizationId,id:groupId}});
    if (prior) await db.enterpriseModule.update({where:moduleWhere,data:{isEnabled:prior.isEnabled}});
    else await db.enterpriseModule.deleteMany({where:{organizationId,moduleCode:"MEETINGS"}});
    await owner.close(); await outside.close(); await db.$disconnect();
  }
});
