import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { dtscIdentityFields, dtscIdentitySchema, resolveDtscIdentity } from "@/lib/identity/dtsc-identity";
import { getDtscIdentityRecord } from "@/lib/identity/get-dtsc-identity";
import { publishMaintenance } from "@/lib/maintenance";
import { countExpiredNotifications } from "@/lib/notification-retention";
import { prisma } from "@/lib/prisma";
import { isSameOriginRequest } from "@/lib/request-security";
import { adminSettingsSchema } from "@/lib/validators";
import { closeEveryAssistance } from "@/lib/assistance/access";
import { writeAuditLog } from "@/lib/audit";
import { requireConsoleCapability, requireConsoleWrite } from "@/lib/admin-api";
import { CONSOLE_CAPABILITIES } from "@/lib/console/console-capabilities";

const editableFields = [
  "defaultDailyMessageLimit", "defaultDailyTokenLimit", "chatbotEnabled", "publicAgentEnabled",
  "allowNonClientPublicationDrafts", "maintenanceMode", "supportAutoCloseDays", "allowClientAnnouncements",
  "commentEditWindowMinutes", "notificationRetentionDays", "signUpOtpEnabled", "signUpOtpExpirationMinutes", "assistanceAccessEnabled",
] as const;

function snapshot(value: Record<string, unknown>): Prisma.InputJsonObject {
  return Object.fromEntries(editableFields.map((key) => [key, value[key] as Prisma.InputJsonValue])) as Prisma.InputJsonObject;
}

/** How many notifications a duration would erase, asked before it is saved (#1414). */
export async function GET(req: Request) {
  const access = await requireConsoleCapability(CONSOLE_CAPABILITIES.SETTINGS_MANAGE);
  if (access.response) return access.response;
  const days = adminSettingsSchema.shape.notificationRetentionDays.safeParse(new URL(req.url).searchParams.get("notificationRetentionDays"));
  if (!days.success) return NextResponse.json({ error: "Invalid settings", reasonCode: "VALIDATION_ERROR" }, { status: 400 });
  return NextResponse.json({ expired: await countExpiredNotifications(days.data) }, { headers: { "Cache-Control": "private, no-store" } });
}

/** Only the settings sent are written: two people who change two settings do not undo each other. */
const settingsChangeSchema = adminSettingsSchema.partial();
const DEFAULT_REASON = "Console settings update";

export async function PATCH(req: Request) {
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.SETTINGS_MANAGE, { identity: "PLATFORM_SETTINGS" });
  if (access.response) return access.response;
  const body = settingsChangeSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid settings", reasonCode: "VALIDATION_ERROR" }, { status: 400 });

  const before = await prisma.appSetting.findUnique({ where: { id: "global" } });
  const updateData = Object.fromEntries(editableFields.filter((key) => body.data[key] !== undefined).map((key) => [key, body.data[key]]));
  const reason = body.data.reason ?? DEFAULT_REASON;
  const requestId = req.headers.get("x-request-id") || req.headers.get("x-vercel-id") || null;
  const maintenance = body.data.maintenanceMode;
  // The block first: a maintenance announced but not applied would be worse than none.
  if (maintenance !== undefined && !await publishMaintenance(maintenance)) {
    return NextResponse.json({ error: "Maintenance block unavailable", reasonCode: "MAINTENANCE_UNAVAILABLE" }, { status: 503 });
  }
  const settings = await prisma.$transaction(async (tx) => {
    const next = await tx.appSetting.upsert({ where: { id: "global" }, update: updateData, create: { id: "global", ...updateData } });
    // A client follows the limits of the offer: only the accounts of the DTSC team use these.
    const applied = body.data.applyLimitsToExistingUsers
      ? (await tx.user.updateMany({ where: { role: { not: "CLIENT" } }, data: { dailyMessageLimit: next.defaultDailyMessageLimit, dailyTokenLimit: next.defaultDailyTokenLimit } })).count
      : 0;
    // Off closes what is open: turning it on again never brings an access back.
    if (body.data.assistanceAccessEnabled === false) await closeEveryAssistance(tx, access.session.userId);
    await tx.platformSettingHistory.create({
      data: {
        settingCode: "APP_SETTINGS_GLOBAL",
        category: "APPLICATION",
        valueType: "OBJECT",
        previousValue: before ? snapshot(before as unknown as Record<string, unknown>) : Prisma.JsonNull,
        nextValue: { ...snapshot(next as unknown as Record<string, unknown>), ...(applied ? { appliedToAccounts: applied } : {}) },
        sensitive: false,
        environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "PRODUCTION",
        effect: maintenance !== undefined && maintenance !== before?.maintenanceMode ? "MAINTENANCE_MODE_CHANGED" : "SETTINGS_UPDATED",
        restartRequired: false,
        reason,
        actorUserId: access.session.userId,
        requestId,
      },
    });
    return next;
  }).catch(async (error) => {
    if (maintenance !== undefined) await publishMaintenance(before?.maintenanceMode === true);
    throw error;
  });

  await writeAuditLog({
    userId: access.session.userId,
    requestId,
    action: "CONSOLE_SETTINGS_UPDATED",
    entity: "AppSetting",
    entityId: settings.id,
    before: before ? snapshot(before as unknown as Record<string, unknown>) : undefined,
    after: snapshot(settings as unknown as Record<string, unknown>),
    reasonCode: access.reasonCode,
    riskLevel: maintenance !== undefined && maintenance !== before?.maintenanceMode ? "HIGH" : "MEDIUM",
    metadata: { reason, applyLimitsToExistingUsers: body.data.applyLimitsToExistingUsers === true },
    request: req,
  });

  return NextResponse.json({ ok: true, settings, reasonCode: access.reasonCode });
}

const identityRequestSchema = z.object({
  revision: z.number().int().min(0),
  reason: z.string().trim().min(3).max(500),
  identity: dtscIdentitySchema,
}).strict();

const conflict = () => NextResponse.json({ reasonCode: "REVISION_CONFLICT" }, { status: 409 });

/** Identity and contacts of DTSC. Same route as the other settings: the number of routes is capped. */
export async function PUT(req: Request) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ reasonCode: "ORIGIN_DENIED" }, { status: 403 });
  const access = await requireConsoleWrite(req, CONSOLE_CAPABILITIES.SETTINGS_MANAGE, { identity: "PUBLIC_IDENTITY" });
  if (access.response) return access.response;
  const parsed = identityRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const fields = Object.fromEntries(parsed.error.issues.filter(({ path }) => path[0] === "identity" && path[1]).map(({ path, message }) => [path[1], message]));
    return NextResponse.json({ reasonCode: "VALIDATION_ERROR", fields }, { status: 400 });
  }

  const { identity, reason, revision } = parsed.data;
  const record = await getDtscIdentityRecord();
  if ((record?.revision ?? 0) !== revision) return conflict();
  const before = resolveDtscIdentity(record?.valuesJson);
  const changed = dtscIdentityFields.filter((field) => before[field] !== identity[field]);
  if (!changed.length) return NextResponse.json({ ok: true, revision, changed });

  const requestId = req.headers.get("x-request-id") || req.headers.get("x-vercel-id") || null;
  const previousValue = Object.fromEntries(changed.map((field) => [field, before[field]]));
  const nextValue = Object.fromEntries(changed.map((field) => [field, identity[field]]));
  const userId = access.session.userId;
  try {
    const saved = await prisma.$transaction(async (tx) => {
      if (record) {
        const { count } = await tx.dtscPublicIdentity.updateMany({ where: { id: "global", revision }, data: { valuesJson: identity, revision: { increment: 1 }, updatedById: userId } });
        if (!count) return false;
      } else {
        await tx.dtscPublicIdentity.create({ data: { valuesJson: identity, updatedById: userId } });
      }
      await tx.platformSettingHistory.create({
        data: {
          settingCode: "DTSC_PUBLIC_IDENTITY", category: "IDENTITY", valueType: "OBJECT", previousValue, nextValue,
          environment: process.env.VERCEL_ENV || process.env.NODE_ENV || "PRODUCTION",
          effect: "PUBLIC_IDENTITY_UPDATED", reason, actorUserId: userId, requestId,
        },
      });
      return true;
    });
    if (!saved) return conflict();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return conflict();
    throw error;
  }

  await writeAuditLog({
    userId, requestId, action: "CONSOLE_PUBLIC_IDENTITY_UPDATED", entity: "DtscPublicIdentity", entityId: "global",
    before: previousValue, after: nextValue, reasonCode: access.reasonCode, riskLevel: "HIGH", metadata: { reason, changed }, request: req,
  });
  return NextResponse.json({ ok: true, revision: revision + 1, changed });
}
