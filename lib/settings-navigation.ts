export const settingsSectionIds = ["general", "appearance", "security", "notifications", "calls", "ai", "account"] as const;
export type SettingsSection = typeof settingsSectionIds[number];
export function parseSettingsSection(value: unknown): SettingsSection | undefined {
  if (value === "account-security") return "security";
  if (value === "notification-preferences") return "notifications";
  return typeof value === "string" ? settingsSectionIds.find(id => id === value) : undefined;
}
