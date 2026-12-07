import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { EnterpriseDomainError } from "@/lib/enterprise/common/errors";

export const radarSettingsInput = z.object({ organizationId: z.string().min(1).max(160), enabled: z.boolean() }).strict();

function settingsObject(value: Prisma.JsonValue | null | undefined): Prisma.JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value : null;
}

/** Missing, malformed, string "true", and legacy settings are disabled. */
export function radarEnabled(value: Prisma.JsonValue | null | undefined): boolean {
  return settingsObject(value)?.enterpriseRadarEnabled === true;
}

/** Preserve unrelated JSON settings; fail closed rather than overwrite an
 * unexpected legacy shape. Called by the authenticated settings mutation. */
export function radarSettingsWithOptIn(value: Prisma.JsonValue | null, enabled: boolean): Prisma.InputJsonObject {
  const current = settingsObject(value);
  if (value !== null && !current) throw new EnterpriseDomainError("RADAR_SETTINGS_INVALID", 409);
  return { ...(current || {}), enterpriseRadarEnabled: enabled };
}
