import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { WORKFLOW_LIMITS } from "@/lib/enterprise/workflows/constants";
import { processPendingWorkflowEventsIsolated, getWorkflowQueueSnapshot } from "@/lib/enterprise/workflows/worker-isolated";
import { workflowEventClaimCutover } from "@/lib/enterprise/workflows/event-recovery";
import { reconcileMeetingMedia, meetingMediaAvailable } from "@/lib/enterprise/core-v2/meeting-media-grants";
import { announcementSchedulingAvailable, processAnnouncementSchedules } from "@/lib/announcement-scheduling";
import { processCalendarReminders } from "@/lib/calendar-reminders";
import { applyEnterpriseAiRetention } from "@/lib/enterprise-ai/retention";
import { eraseUsedMailContent } from "@/lib/mail/sent-content";
import { applyNotificationRetention } from "@/lib/notification-retention";
import { processWorkReminders } from "@/lib/enterprise/reminders/worker";
import { processMeetingReminders } from "@/lib/enterprise/core-v2/meeting-reminders";
import { dataRetentionAvailable, processDataRetention } from "@/lib/data-retention";
import { healthEncryptionBackfillAvailable, processHealthEncryptionBackfill } from "@/lib/health-encryption-backfill";
import { readMeetingWebhookBody,verifyMeetingMediaWebhook,recordMeetingMediaFact } from "@/lib/enterprise/core-v2/meeting-media-webhook";
import { isSharedCronDispatchPaused } from "@/lib/scheduled-cron-activation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function safeEqual(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function authorize(request: NextRequest) {
  const acceptedSecrets = [process.env.CRON_SECRET, process.env.WORKFLOW_WORKER_SECRET].filter((value): value is string => Boolean(value));
  if (!acceptedSecrets.length) return { ok: false, status: 503, message: "Workflow worker is not configured." };
  const authorization = request.headers.get("authorization") || "";
  const presented = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!presented || !acceptedSecrets.some((secret) => safeEqual(presented, secret))) return { ok: false, status: 401, message: "Unauthorized." };
  return { ok: true, status: 200, message: "OK" };
}

/** Vercel cron may dispatch only the explicitly enabled worker and never
 * inherit activation from CRON_SECRET alone. Distinct manual secret retained. */
function authorizeMeetingMaintenance(request:NextRequest,secret:string|undefined,enabled:boolean,cronEnabled:boolean){
  if(!enabled)return {ok:false,status:503};
  const header=request.headers.get("authorization")||"";
  const shared=process.env.CRON_SECRET;
  if(shared&&safeEqual(header,"Bearer "+shared))return {ok:cronEnabled&&request.method==="GET",status:cronEnabled&&request.method==="GET"?200:403};
  const manual=Boolean(secret&&secret!==shared&&safeEqual(header,"Bearer "+secret));
  return {ok:manual,status:manual?200:401};
}

async function handle(request: NextRequest) {
  if (request.nextUrl.searchParams.get("announcements") === "1") {
    const auth = authorizeMeetingMaintenance(request, process.env.ANNOUNCEMENT_SCHEDULING_WORKER_SECRET, announcementSchedulingAvailable(), process.env.ANNOUNCEMENT_SCHEDULING_CRON_ENABLED === "true");
    if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "ANNOUNCEMENT_SCHEDULING_DISABLED" : "Unauthorized." }, { status: auth.status });
    const result = await processAnnouncementSchedules(1);
    return NextResponse.json({ ok: result.failed === 0, ...result }, { status: result.failed ? 503 : 200, headers: { "Cache-Control": "private, no-store" } });
  }
  if(request.nextUrl.searchParams.get("calendarReminders")==="1"){
    const auth=authorizeMeetingMaintenance(request,process.env.CALENDAR_REMINDER_WORKER_SECRET,process.env.CALENDAR_REMINDER_WORKER_ENABLED==="true",process.env.CALENDAR_REMINDER_CRON_ENABLED==="true");
    if(!auth.ok)return NextResponse.json({error:auth.status===503?"CALENDAR_REMINDER_WORKER_DISABLED":"Unauthorized."},{status:auth.status});
    return NextResponse.json({ok:true,reminders:await processCalendarReminders()},{headers:{"Cache-Control":"private, no-store"}});
  }
  // Data retention (#1408) is off until DATA_RETENTION_WORKER_ENABLED, and the
  // daily Vercel cron also needs DATA_RETENTION_CRON_ENABLED.
  if(request.nextUrl.searchParams.get("dataRetention")==="1"){
    const auth=authorizeMeetingMaintenance(request,process.env.DATA_RETENTION_WORKER_SECRET,dataRetentionAvailable(),process.env.DATA_RETENTION_CRON_ENABLED==="true");
    if(!auth.ok)return NextResponse.json({error:auth.status===503?"DATA_RETENTION_WORKER_DISABLED":"Unauthorized."},{status:auth.status});
    const startedAt=Date.now();
    const result=await processDataRetention();
    console.info("data_retention",{durationMs:Date.now()-startedAt,...result});
    return NextResponse.json({ok:true,durationMs:Date.now()-startedAt,...result},{headers:{"Cache-Control":"private, no-store"}});
  }
  // Clinical values written before field encryption (#1455) are sealed in batches,
  // only once HEALTH_DATA_ENCRYPTION_BACKFILL_ENABLED is true; dryRun=1 only counts them.
  if(request.nextUrl.searchParams.get("healthEncryption")==="1"){
    const enabled=healthEncryptionBackfillAvailable();
    const auth=authorizeMeetingMaintenance(request,process.env.HEALTH_DATA_ENCRYPTION_WORKER_SECRET,enabled,enabled);
    if(!auth.ok)return NextResponse.json({error:auth.status===503?"HEALTH_ENCRYPTION_BACKFILL_DISABLED":"Unauthorized."},{status:auth.status});
    const startedAt=Date.now();
    const result=await processHealthEncryptionBackfill({dryRun:request.nextUrl.searchParams.get("dryRun")==="1"});
    console.info("health_encryption_backfill",{durationMs:Date.now()-startedAt,...result,byField:undefined});
    return NextResponse.json({ok:true,durationMs:Date.now()-startedAt,...result},{headers:{"Cache-Control":"private, no-store"}});
  }
  // Conversations of the enterprise assistant past the duration chosen by the company (#1361).
  if (request.nextUrl.searchParams.get("aiRetention") === "1") {
    const auth = authorize(request);
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
    if (isSharedCronDispatchPaused(request, "ENTERPRISE_AI_RETENTION_CRON_ENABLED")) return NextResponse.json({ error: "CRON_DISPATCH_DISABLED" }, { status: 503 });
    const retention = await applyEnterpriseAiRetention();
    console.info("enterprise_ai_retention", retention);
    return NextResponse.json({ ok: true, retention }, { headers: { "Cache-Control": "private, no-store" } });
  }
  // Notifications past the duration of the platform settings (#1414), and what sent e-mails left behind (#1428).
  if (request.nextUrl.searchParams.get("notificationRetention") === "1") {
    const auth = authorize(request);
    if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
    if (isSharedCronDispatchPaused(request, "NOTIFICATION_RETENTION_CRON_ENABLED")) return NextResponse.json({ error: "CRON_DISPATCH_DISABLED" }, { status: 503 });
    const mail = await eraseUsedMailContent();
    const retention = await applyNotificationRetention();
    console.info("notification_retention", { ...retention, mail });
    return NextResponse.json({ ok: true, retention, mail }, { headers: { "Cache-Control": "private, no-store" } });
  }
  // Reminder dispatch is independent of workflow and media activation.
  if(request.nextUrl.searchParams.get("meetingReminders")==="1"){
    const auth=authorizeMeetingMaintenance(request,process.env.MEETING_REMINDER_WORKER_SECRET,process.env.MEETING_REMINDER_WORKER_ENABLED==="true",process.env.MEETING_REMINDER_CRON_ENABLED==="true");
    if(!auth.ok)return NextResponse.json({error:auth.status===503?"MEETING_REMINDER_WORKER_DISABLED":"Unauthorized."},{status:auth.status});
    return NextResponse.json({ok:true,reminders:await processMeetingReminders()},{headers:{"Cache-Control":"private, no-store"}});
  }
  // The dates of every module, recalled each morning of the company (#1513). Off until the owner turns it on.
  if (request.nextUrl.searchParams.get("workReminders") === "1") {
    const auth = authorizeMeetingMaintenance(request, process.env.WORK_REMINDER_WORKER_SECRET, process.env.WORK_REMINDER_WORKER_ENABLED === "true", process.env.WORK_REMINDER_CRON_ENABLED === "true");
    if (!auth.ok) return NextResponse.json({ error: auth.status === 503 ? "WORK_REMINDER_WORKER_DISABLED" : "Unauthorized." }, { status: auth.status });
    const startedAt = Date.now();
    const reminders = await processWorkReminders();
    console.info("work_reminders", { durationMs: Date.now() - startedAt, ...reminders });
    return NextResponse.json({ ok: reminders.failed === 0, reminders }, { status: reminders.failed ? 503 : 200, headers: { "Cache-Control": "private, no-store" } });
  }
  // Provider ingress is separately activated and authenticated over raw bytes.
  // No user or ordinary workflow secret can create provider attendance facts.
  if(request.nextUrl.searchParams.get("meetingMediaWebhook")==="1"){
    if(request.method!=="POST")return NextResponse.json({error:"METHOD_NOT_ALLOWED"},{status:405});
    const key=process.env.MEETING_MEDIA_WEBHOOK_KEY,secret=process.env.MEETING_MEDIA_WEBHOOK_SECRET;
    if(process.env.MEETING_MEDIA_WEBHOOK_ENABLED!=="true"||!key||!secret||key===process.env.LIVEKIT_API_KEY||secret===process.env.LIVEKIT_API_SECRET)return NextResponse.json({error:"MEETING_WEBHOOK_DISABLED"},{status:503});
    if(request.headers.get("content-type")?.split(";")[0].trim()!=="application/webhook+json")return NextResponse.json({error:"UNSUPPORTED_MEDIA_TYPE"},{status:415});
    let event;
    try{event=verifyMeetingMediaWebhook(await readMeetingWebhookBody(request),request.headers.get("authorization")||"",{key,secret});}catch{return NextResponse.json({error:"MEETING_WEBHOOK_INVALID"},{status:401});}
    if(event)await recordMeetingMediaFact(event);
    return NextResponse.json({ok:true},{headers:{"Cache-Control":"private, no-store"}});
  }
  // Distinct purpose, secret and activation; never dispatch ordinary workflows.
  if(request.nextUrl.searchParams.get("meetingMedia")==="1") {
    const organizationId=process.env.MEETING_MEDIA_ACCEPTANCE_ORGANIZATION_ID;
    const production=process.env.VERCEL_ENV==="production";
    // Production maintenance covers only the ERP media ledger, including tenants
    // removed from the rollout. It must not depend on the admission flag.
    const enabled=(production||Boolean(organizationId))&&process.env.MEETING_MEDIA_WORKER_ENABLED==="true";
    const auth=authorizeMeetingMaintenance(request,process.env.MEETING_MEDIA_WORKER_SECRET,enabled,process.env.MEETING_MEDIA_CRON_ENABLED==="true");
    if(!auth.ok)return NextResponse.json({error:auth.status===503?"MEETING_MEDIA_WORKER_DISABLED":"Unauthorized."},{status:auth.status});
    if(production)return NextResponse.json({ok:true,media:await reconcileMeetingMedia({batchSize:8,productionMaintenance:true})},{headers:{"Cache-Control":"private, no-store"}});
    if(!organizationId)return NextResponse.json({error:"MEETING_MEDIA_WORKER_DISABLED"},{status:503});
    // Admission can be stopped independently of maintenance. Drain the selected
    // sandbox when issuance is disabled; retain durable provider acknowledgement.
    const drain=!meetingMediaAvailable(organizationId);
    return NextResponse.json({ok:true,media:await reconcileMeetingMedia({organizationId,drain})},{headers:{"Cache-Control":"private, no-store"}});
  }
  const auth = authorize(request);
  if (!auth.ok) return NextResponse.json({ error: auth.message }, { status: auth.status });
  // Authenticated read-only inventory is allowed while the financial queue
  // remains frozen. Vercel Cron invokes GET with no dryRun flag.
  if (request.method === "GET" && request.nextUrl.searchParams.get("dryRun") === "1") {
    const configuredCutover = process.env.WORKFLOW_EVENT_CUTOVER_AT;
    return NextResponse.json({
      ok: true, dryRun: true, workerEnabled: process.env.VERCEL_ENV !== "production" || process.env.WORKFLOW_WORKER_ENABLED === "true",
      cutoverConfigured: Boolean(configuredCutover && workflowEventClaimCutover().getUTCFullYear() < 9999),
      queue: await getWorkflowQueueSnapshot(),
    });
  }
  // Never activate a production workflow worker just by setting CRON_SECRET.
  if (process.env.VERCEL_ENV === "production" && process.env.WORKFLOW_WORKER_ENABLED !== "true") {
    return NextResponse.json({ error: "WORKFLOW_WORKER_DISABLED" }, { status: 503 });
  }
  const requestedBatch = Number(request.nextUrl.searchParams.get("batch") || WORKFLOW_LIMITS.workerBatchSize);
  const batchSize = Number.isFinite(requestedBatch) ? Math.max(1, Math.min(Math.trunc(requestedBatch), WORKFLOW_LIMITS.workerBatchSize)) : WORKFLOW_LIMITS.workerBatchSize;
  const startedAt = Date.now();
  const result = await processPendingWorkflowEventsIsolated({ batchSize });
  return NextResponse.json({
    ok: true,
    durationMs: Date.now() - startedAt,
    claimed: result.claimed,
    results: result.results,
    resumedRuns: result.resumedRuns,
    queueBefore: result.queueBefore,
    queueAfter: result.queueAfter,
    saturated: result.saturated,
  });
}

export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
