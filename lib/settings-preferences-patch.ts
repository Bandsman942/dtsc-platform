import { z } from "zod";
import { accountPreferencesSchema } from "@/lib/validators";

const base = accountPreferencesSchema.shape;
const timezone = base.timezone.removeDefault().refine(value => {
  try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
}, "Invalid timezone");

// Strict, partial writes: no defaults, no boolean coercion, no device Push
// flag (owned by the device-subscription service). Legacy clients remain supported.
const sections = {
  general: z.object({
    locale: base.locale.removeDefault(), timezone, dateFormat: base.dateFormat.removeDefault(),
    startPage: base.startPage.removeDefault(),
  }).partial().strict(),
  appearance: z.object({ interfaceDensity: base.interfaceDensity.removeDefault() }).partial().strict(),
  notifications: z.object({
    notifySupportEnabled: z.boolean(), notifyUsageEnabled: z.boolean(), notifyBroadcastEnabled: z.boolean(),
    emailDigestFrequency: base.emailDigestFrequency.removeDefault(),
  }).partial().strict(),
  ai: z.object({
    preferredModel: z.string().trim().max(120),
    chatResponseStyle: base.chatResponseStyle.removeDefault(), chatResponseLength: base.chatResponseLength.removeDefault(),
  }).partial().strict(),
  calls: z.object({
    callSoundsEnabled: z.boolean(), callNotificationsEnabled: z.boolean(), floatingCallAlertsEnabled: z.boolean(),
    participantEventAlertsEnabled: z.boolean(), callAlertSoundEnabled: z.boolean(), incomingCallBannerEnabled: z.boolean(),
    connectionIssueSoundsEnabled: z.boolean(), startMutedByDefault: z.boolean(), startCameraOffByDefault: z.boolean(),
    callSoundVolume: z.number().int().min(0).max(100), incomingCallRingtone: base.incomingCallRingtone.removeDefault(),
    callAlertDisplayDuration: z.number().int().min(2500).max(15000),
    preferredAudioInputId: z.string().max(240).nullable(), preferredVideoInputId: z.string().max(240).nullable(),
    preferredAudioOutputId: z.string().max(240).nullable(),
  }).partial().strict(),
} as const;
export type SettingsPreferenceSection = keyof typeof sections;
export type SettingsPreferencePatch = Partial<z.infer<typeof accountPreferencesSchema>>;
export function parseSettingsPreferencePatch(section: string, raw: unknown): { section: SettingsPreferenceSection; values: SettingsPreferencePatch } | null {
  if (!Object.prototype.hasOwnProperty.call(sections, section)) return null;
  const key = section as SettingsPreferenceSection;
  const parsed = sections[key].safeParse(raw);
  if (!parsed.success || !Object.keys(parsed.data).length) return null;
  return { section: key, values: parsed.data };
}
