import { NextResponse } from "next/server";
import { UserStatus } from "@prisma/client";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getAiModelDefinition, isCatalogAiModelAllowed } from "@/lib/ai/catalog";
import { getAiPlatformPolicy, isPlatformAllowedAiModel } from "@/lib/ai/platform-runtime-policy";
import { getAiErrorMessage } from "@/lib/ai/i18n";
import type { AiContextCode } from "@/lib/ai/types";
import { getCanonicalAiUsageLimits } from "@/lib/billing/ai-usage-limits";
import { invalidateCollaborationCallSettingsCache } from "@/lib/collaboration-call-event-inbox";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { accountPreferencesSchema } from "@/lib/validators";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";

export async function GET(req: Request) {
  const { readDashboardWidget } = await import("@/lib/dashboard/widget-http");
  return readDashboardWidget(req);
}

export async function PATCH(req: Request) {
  if (new URL(req.url).searchParams.get("view") === "dashboard") {
    const { saveDashboardLayout } = await import("@/lib/dashboard/preferences-http");
    return saveDashboardLayout(req);
  }
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await getSession();
  if (!session) {
    await writeApiLog({ request: req, statusCode: 401, startedAt });
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const limit = await rateLimit(getRateLimitKey(req, `account-preferences:${session.userId}`), 60, 60 * 60 * 1000);
  if (!limit.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, status: true },
  });
  if (!user || user.status !== UserStatus.ACTIVE) {
    await writeApiLog({ request: req, statusCode: 403, userId: session.userId, startedAt });
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = accountPreferencesSchema.safeParse(await req.json());

  if (!body.success) {
    await writeApiLog({ request: req, statusCode: 400, userId: user.id, startedAt });
    return NextResponse.json({ error: "Invalid preferences" }, { status: 400 });
  }

  const preferredModel = body.data.preferredModel?.trim() || null;
  const aiContext: AiContextCode = session.activeContext === "DTSC_INTERNAL"
    ? "DTSC_INTERNAL"
    : session.activeContext === "ORGANIZATION"
      ? "ORGANIZATION"
      : "PERSONAL";
  const organizationId = aiContext === "ORGANIZATION" ? getActiveOrganizationId(session) : null;
  const planCode = aiContext === "DTSC_INTERNAL"
    ? "ENTERPRISE"
    : (await getCanonicalAiUsageLimits({ userId: session.userId, organizationId })).planCode;
  const definition = getAiModelDefinition(preferredModel);
  const runtimeAllowed = definition && preferredModel ? isPlatformAllowedAiModel(definition, await getAiPlatformPolicy()) : false;
  if (preferredModel && (!runtimeAllowed || !isCatalogAiModelAllowed({ modelCode: preferredModel, context: aiContext, locale: body.data.locale, planCode }))) {
    await writeApiLog({
      request: req,
      statusCode: 400,
      userId: user.id,
      startedAt,
      metadata: { reasonCode: "MODEL_UNAVAILABLE" },
    });
    return NextResponse.json({ reasonCode: "MODEL_UNAVAILABLE", message: getAiErrorMessage("MODEL_UNAVAILABLE", body.data.locale) }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      preferredModel,
      notifySupportEnabled: body.data.notifySupportEnabled,
      notifyUsageEnabled: body.data.notifyUsageEnabled,
      notifyBroadcastEnabled: body.data.notifyBroadcastEnabled,
      pushNotificationsEnabled: body.data.pushNotificationsEnabled,
      interfaceDensity: body.data.interfaceDensity,
      startPage: body.data.startPage,
      locale: body.data.locale,
      timezone: body.data.timezone,
      dateFormat: body.data.dateFormat,
      callSoundsEnabled: body.data.callSoundsEnabled,
      callNotificationsEnabled: body.data.callNotificationsEnabled,
      floatingCallAlertsEnabled: body.data.floatingCallAlertsEnabled,
      participantEventAlertsEnabled: body.data.participantEventAlertsEnabled,
      callAlertSoundEnabled: body.data.callAlertSoundEnabled,
      incomingCallBannerEnabled: body.data.incomingCallBannerEnabled,
      connectionIssueSoundsEnabled: body.data.connectionIssueSoundsEnabled,
      startMutedByDefault: body.data.startMutedByDefault,
      startCameraOffByDefault: body.data.startCameraOffByDefault,
      callSoundVolume: body.data.callSoundVolume,
      incomingCallRingtone: body.data.incomingCallRingtone,
      callAlertDisplayDuration: body.data.callAlertDisplayDuration,
      preferredAudioInputId: body.data.preferredAudioInputId || null,
      preferredVideoInputId: body.data.preferredVideoInputId || null,
      preferredAudioOutputId: body.data.preferredAudioOutputId || null,
      emailDigestFrequency: body.data.emailDigestFrequency,
      chatResponseStyle: body.data.chatResponseStyle,
      chatResponseLength: body.data.chatResponseLength,
    },
  });
  await invalidateCollaborationCallSettingsCache(user.id);

  await writeAuditLog({
    userId: user.id,
    action: "account.preferences.update",
    entity: "User",
    entityId: user.id,
    metadata: {
      preferredModel,
      interfaceDensity: body.data.interfaceDensity,
      startPage: body.data.startPage,
      callNotificationsEnabled: body.data.callNotificationsEnabled,
      floatingCallAlertsEnabled: body.data.floatingCallAlertsEnabled,
      emailDigestFrequency: body.data.emailDigestFrequency,
      pushManagedSeparately: true,
    },
    request: req,
  });
  await writeApiLog({ request: req, statusCode: 200, userId: user.id, startedAt });

  return NextResponse.json({ ok: true });
}
