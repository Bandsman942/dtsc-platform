/** The dates that are recalled, and when, unless the company chooses otherwise. Read by the settings and by the service. */
export const REMINDER_KINDS = {
  TASK: { module: "TASKS_OPERATIONS", days: 1, max: 14, mode: "before" },
  REQUEST: { module: "INTERNAL_REQUESTS", days: 2, max: 30, mode: "after" },
  APPROVAL: { module: "VALIDATIONS", days: 2, max: 30, mode: "after" },
  DOCUMENT: { module: "DOCUMENTS", days: 30, max: 180, mode: "before" },
  CONTRACT: { module: "CONTRACTS", days: 30, max: 180, mode: "before" },
  EMPLOYMENT: { module: "HUMAN_RESOURCES", days: 30, max: 180, mode: "before" },
  QUOTE: { module: "SALES_QUOTES_ORDERS", days: 2, max: 30, mode: "before" },
  RECEIVABLE: { module: "FINANCE_RECEIVABLES", days: 3, max: 60, mode: "before" },
  PAYABLE: { module: "FINANCE_PAYABLES", days: 3, max: 60, mode: "before" },
  MAINTENANCE: { module: "ASSETS_MAINTENANCE", days: 7, max: 90, mode: "before" },
  ASSET_RETURN: { module: "ASSETS_MAINTENANCE", days: 2, max: 30, mode: "before" },
  PROJECT: { module: "PROJECTS_SERVICES", days: 3, max: 60, mode: "before" },
  FISCAL_YEAR: { module: "FINANCE_ACCOUNTING", days: 30, max: 90, mode: "before" },
  LOT: { module: "INVENTORY_LOGISTICS", days: 60, max: 365, mode: "before" },
} as const satisfies Record<string, { module: string; days: number; max: number; /** Before a day, or once something has waited. */ mode: "before" | "after" }>;
export type ReminderKind = keyof typeof REMINDER_KINDS;
export const REMINDER_KIND_CODES = Object.keys(REMINDER_KINDS) as ReminderKind[];
export type ReminderSetting = { on: boolean; days: number };
export type ReminderSettings = Record<ReminderKind, ReminderSetting>;

const object = (value: unknown): Record<string, unknown> => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
/** What the company chose, over what the platform proposes. A value out of its bounds is not followed. */
export function readReminderSettings(settingsJson: unknown): ReminderSettings {
  const chosen = object(object(settingsJson).reminders);
  return Object.fromEntries(REMINDER_KIND_CODES.map((kind) => {
    const own = object(chosen[kind]);
    const { days, max } = REMINDER_KINDS[kind];
    return [kind, { on: typeof own.on === "boolean" ? own.on : true, days: typeof own.days === "number" && Number.isInteger(own.days) && own.days >= 1 && own.days <= max ? own.days : days }];
  })) as ReminderSettings;
}
