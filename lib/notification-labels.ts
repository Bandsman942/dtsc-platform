import { getExperienceCopy } from "@/lib/experience-i18n";

type NotificationCopy = ReturnType<typeof getExperienceCopy>["notificationCenter"];
type NotificationTypeKey = keyof NotificationCopy["types"];

/** Types built at run time (`ACTIVITY_` + entity…) and older rows share the label of their family. */
const families: ReadonlyArray<readonly [string, NotificationTypeKey]> = [
  ["MENTION_", "COLLABORATION_MENTION"],
  ["ACTIVITY_", "ACTIVITY"],
  ["CALENDAR_", "CALENDAR"],
  ["COO_", "ACTIVITY"],
  ["LEGAL_", "LEGAL"],
  ["PHARMACY_", "PHARMACY_ACTIVITY"],
  ["SECURITY", "SECURITY"],
  ["SUBSCRIPTION_", "SUBSCRIPTION_RENEWAL"],
  ["ENTERPRISE_", "ENTERPRISE"],
];

/** Label of a notification type, or null when neither it nor its family is known. */
export function knownNotificationTypeLabel(type: string, locale?: string | null): string | null {
  const types = getExperienceCopy(locale).notificationCenter.types;
  if (Object.hasOwn(types, type)) return types[type as NotificationTypeKey];
  const family = families.find(([prefix]) => type.startsWith(prefix));
  return family ? types[family[1]] : null;
}

/** Never returns the technical code: an unknown type reads "Notification" (D2-05). */
export function notificationTypeLabel(type: string, locale?: string | null): string {
  return knownNotificationTypeLabel(type, locale) ?? getExperienceCopy(locale).notificationCenter.notification;
}
