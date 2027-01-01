/**
 * Design 3.0, lot 9 1/5 (#1509): what a person sees, and may change, before approving an
 * action prepared by an assistant or an agent. Pure: no database, no session, no request.
 *
 * - Every tool that asks for a confirmation has a preview built from its *stored* arguments.
 * - Identifiers are never shown: the server resolves them, inside the organization, into
 *   references and names. One that does not resolve leaves the preview incomplete (null),
 *   and an incomplete preview can only be rejected.
 * - « Modifier » changes only the fields listed here; the server then creates a new
 *   confirmation and never approves the previous one.
 */

export const PREVIEWED_CONFIRMATION_TOOLS = [
  "SUPPORT_TICKET_CREATE",
  "DTSC_CONTACT_EMAIL_SEND",
  "ERP_MANUFACTURING_ORDER_SUBMIT",
  "ERP_TAILORING_FITTING_COMPLETE",
  "ERP_TAILORING_ALTERATION_UPDATE",
  "ERP_TAILORING_FINISHING_UPDATE",
  "ENTERPRISE_FORM_BATCH_IMPORT",
] as const;
export type PreviewedConfirmationTool = (typeof PREVIEWED_CONFIRMATION_TOOLS)[number];

export function isPreviewedConfirmationTool(code: string): code is PreviewedConfirmationTool {
  return (PREVIEWED_CONFIRMATION_TOOLS as readonly string[]).includes(code);
}

/** Field codes map to the `aiHarness.approvalField…` keys of the interface. */
export const CONFIRMATION_FIELD_CODES = [
  "subject", "priority", "message",
  "order", "orderTitle", "orderStatus", "plannedQuantity", "approver",
  "fitting", "result", "notes",
  "alteration", "currentStatus", "newStatus",
  "bundle", "qualityCheck", "pressed", "threadTrimmed", "fasteningsChecked", "packaged",
  "importTarget", "rowCount", "sourceLabel",
] as const;
export type ConfirmationFieldCode = (typeof CONFIRMATION_FIELD_CODES)[number];

export type ConfirmationPreviewField = {
  code: ConfirmationFieldCode;
  /** Human text, already in the person's language. Absent for a yes/no field. */
  value?: string;
  /** A yes/no checklist item. */
  flag?: boolean;
  long?: boolean;
};

export type ConfirmationEditChoice = { value: string; label: string };
export type ConfirmationEditField = {
  code: ConfirmationFieldCode;
  kind: "text" | "long" | "choice" | "flag";
  value: string | boolean | null;
  options?: ConfirmationEditChoice[];
  min?: number;
  max?: number;
  optional?: boolean;
};

export type ConfirmationPreview = {
  fields: ConfirmationPreviewField[];
  table?: { columns: string[]; rows: string[][] };
  edit: ConfirmationEditField[];
  /** Kept for the clients of the lots 7 and 8. */
  subject?: string | null;
  message?: string | null;
  priority?: string | null;
};

type Locale = "fr" | "en";
const loc = (locale: string | null | undefined): Locale => (locale === "en" ? "en" : "fr");

const VALUE_LABELS = {
  fr: {
    priority: { LOW: "Faible", MEDIUM: "Normale", HIGH: "Élevée", URGENT: "Urgente" },
    orderStatus: { DRAFT: "Brouillon", SUBMITTED: "Soumis", RELEASED: "Lancé", IN_PROGRESS: "En cours", COMPLETED: "Terminé", REJECTED: "Refusé", CANCELLED: "Annulé" },
    fittingResult: { PASS: "Conforme", ADJUSTMENTS_REQUIRED: "Ajustements requis" },
    alterationStatus: { OPEN: "Ouverte", IN_PROGRESS: "En cours", COMPLETED: "Terminée", CANCELLED: "Annulée" },
    finishingStatus: { PENDING: "En attente", IN_PROGRESS: "En cours", READY: "Prêt", HOLD: "Bloqué" },
    checkType: { INCOMING: "Contrôle à réception", IN_PROCESS: "Contrôle en cours de production", FINAL: "Contrôle final" },
    checkResult: { PASS: "conforme", FAIL: "non conforme", HOLD: "en attente" },
    rows: (count: number) => (count > 1 ? `${count} lignes` : "1 ligne"),
  },
  en: {
    priority: { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" },
    orderStatus: { DRAFT: "Draft", SUBMITTED: "Submitted", RELEASED: "Released", IN_PROGRESS: "In progress", COMPLETED: "Completed", REJECTED: "Rejected", CANCELLED: "Cancelled" },
    fittingResult: { PASS: "Pass", ADJUSTMENTS_REQUIRED: "Adjustments required" },
    alterationStatus: { OPEN: "Open", IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled" },
    finishingStatus: { PENDING: "Pending", IN_PROGRESS: "In progress", READY: "Ready", HOLD: "Hold" },
    checkType: { INCOMING: "Incoming inspection", IN_PROCESS: "In-process inspection", FINAL: "Final inspection" },
    checkResult: { PASS: "pass", FAIL: "fail", HOLD: "on hold" },
    rows: (count: number) => (count > 1 ? `${count} rows` : "1 row"),
  },
} as const;

type Dictionary = Record<string, string>;
function label(dictionary: Dictionary, code: unknown) {
  return typeof code === "string" && Object.prototype.hasOwnProperty.call(dictionary, code) ? dictionary[code] : null;
}
function choices(dictionary: Dictionary): ConfirmationEditChoice[] {
  return Object.entries(dictionary).map(([value, text]) => ({ value, label: text }));
}
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);
const optionalText = (value: unknown) => (typeof value === "string" ? value : null);

/**
 * What the server resolved for the identifiers of one confirmation, inside the active
 * organization. Every label is a reference or a name, never an identifier.
 */
export type ConfirmationResolution = {
  order?: { reference: string; title: string; status: string; plannedQuantity: string } | null;
  approverName?: string | null;
  fitting?: { reference: string } | null;
  alteration?: { typeLabel: string; areaLabel: string | null; status: string; fittingReference: string } | null;
  bundleCode?: string | null;
  qualityCheck?: { checkType: string; result: string } | null;
  importTargetLabel?: string | null;
};

const FORM_IMPORT_MAX_COLUMNS = 12;
const FORM_IMPORT_MAX_CELL = 160;

function humanColumn(key: string) {
  const words = key.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : key;
}
function cell(value: unknown) {
  if (value === null || value === undefined) return "";
  const raw = typeof value === "string" ? value : typeof value === "number" || typeof value === "boolean" ? String(value) : JSON.stringify(value);
  return raw.length > FORM_IMPORT_MAX_CELL ? `${raw.slice(0, FORM_IMPORT_MAX_CELL - 1)}…` : raw;
}

/** The rows of a form import as a table; null when a row has more columns than can be shown. */
export function formImportTable(rows: unknown) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const keys: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) return null;
    for (const key of Object.keys(row)) if (!keys.includes(key)) keys.push(key);
  }
  if (!keys.length || keys.length > FORM_IMPORT_MAX_COLUMNS) return null;
  return {
    columns: keys.map(humanColumn),
    rows: rows.map((row) => keys.map((key) => cell((row as Record<string, unknown>)[key]))),
  };
}

/** The preview of one stored confirmation; null when it cannot be shown in full. */
export function buildConfirmationPreview(input: {
  toolCode: string;
  args: unknown;
  locale?: string | null;
  resolved?: ConfirmationResolution;
}): ConfirmationPreview | null {
  if (!isPreviewedConfirmationTool(input.toolCode)) return null;
  const args = input.args && typeof input.args === "object" && !Array.isArray(input.args) ? input.args as Record<string, unknown> : null;
  if (!args) return null;
  const words = VALUE_LABELS[loc(input.locale)];
  const resolved = input.resolved || {};

  switch (input.toolCode) {
    case "SUPPORT_TICKET_CREATE":
    case "DTSC_CONTACT_EMAIL_SEND": {
      const subject = text(args.subject);
      const message = text(args.message);
      const ticket = input.toolCode === "SUPPORT_TICKET_CREATE";
      const priority = ticket ? label(words.priority, args.priority) : null;
      if (!subject || !message || (ticket && !priority)) return null;
      return {
        fields: [
          { code: "subject", value: subject },
          ...(ticket ? [{ code: "priority" as const, value: priority! }] : []),
          { code: "message", value: message, long: true },
        ],
        edit: [
          { code: "subject", kind: "text", value: subject, min: 3, max: 180 },
          ...(ticket ? [{ code: "priority" as const, kind: "choice" as const, value: String(args.priority), options: choices(words.priority) }] : []),
          { code: "message", kind: "long", value: message, min: 10, max: 8000 },
        ],
        subject,
        message,
        priority: ticket ? String(args.priority) : null,
      };
    }
    case "ERP_MANUFACTURING_ORDER_SUBMIT": {
      const order = resolved.order;
      if (!order || !resolved.approverName) return null;
      return {
        fields: [
          { code: "order", value: order.reference },
          { code: "orderTitle", value: order.title },
          { code: "orderStatus", value: label(words.orderStatus, order.status) || order.status },
          { code: "plannedQuantity", value: order.plannedQuantity },
          { code: "approver", value: resolved.approverName },
        ],
        // The approver is a person chosen by the agent among authorized approvers: changing
        // them means rejecting and asking again, so the preview has no editable field.
        edit: [],
      };
    }
    case "ERP_TAILORING_FITTING_COMPLETE": {
      const result = label(words.fittingResult, args.result);
      if (!resolved.fitting || !result) return null;
      const notes = optionalText(args.notes);
      return {
        fields: [
          { code: "fitting", value: resolved.fitting.reference },
          ...(resolved.order ? [{ code: "order" as const, value: resolved.order.reference }] : []),
          { code: "result", value: result },
          ...(notes?.trim() ? [{ code: "notes" as const, value: notes, long: true }] : []),
        ],
        edit: [
          { code: "result", kind: "choice", value: String(args.result), options: choices(words.fittingResult) },
          { code: "notes", kind: "long", value: notes, max: 4000, optional: true },
        ],
      };
    }
    case "ERP_TAILORING_ALTERATION_UPDATE": {
      const alteration = resolved.alteration;
      const newStatus = label(words.alterationStatus, args.status);
      if (!alteration || !newStatus) return null;
      const notes = optionalText(args.notes);
      return {
        fields: [
          { code: "alteration", value: alteration.areaLabel ? `${alteration.typeLabel} · ${alteration.areaLabel}` : alteration.typeLabel },
          { code: "fitting", value: alteration.fittingReference },
          ...(resolved.order ? [{ code: "order" as const, value: resolved.order.reference }] : []),
          { code: "currentStatus", value: label(words.alterationStatus, alteration.status) || alteration.status },
          { code: "newStatus", value: newStatus },
          ...(notes?.trim() ? [{ code: "notes" as const, value: notes, long: true }] : []),
        ],
        edit: [
          { code: "newStatus", kind: "choice", value: String(args.status), options: choices(words.alterationStatus) },
          { code: "notes", kind: "long", value: notes, max: 4000, optional: true },
        ],
      };
    }
    case "ERP_TAILORING_FINISHING_UPDATE": {
      const status = label(words.finishingStatus, args.status);
      if (!resolved.order || !resolved.bundleCode || !status) return null;
      if (args.qualityCheckId && !resolved.qualityCheck) return null;
      const flags = ["pressed", "threadTrimmed", "fasteningsChecked", "packaged"] as const;
      if (flags.some((flag) => typeof args[flag] !== "boolean")) return null;
      const notes = optionalText(args.notes);
      const check = resolved.qualityCheck;
      return {
        fields: [
          { code: "order", value: resolved.order.reference },
          { code: "bundle", value: resolved.bundleCode },
          { code: "newStatus", value: status },
          ...(check ? [{ code: "qualityCheck" as const, value: `${label(words.checkType, check.checkType) || check.checkType} · ${label(words.checkResult, check.result) || check.result}` }] : []),
          ...flags.map((flag) => ({ code: flag, flag: args[flag] as boolean })),
          ...(notes?.trim() ? [{ code: "notes" as const, value: notes, long: true }] : []),
        ],
        edit: [
          { code: "newStatus", kind: "choice", value: String(args.status), options: choices(words.finishingStatus) },
          ...flags.map((flag) => ({ code: flag, kind: "flag" as const, value: args[flag] as boolean })),
          { code: "notes", kind: "long", value: notes, max: 4000, optional: true },
        ],
      };
    }
    case "ENTERPRISE_FORM_BATCH_IMPORT": {
      const table = formImportTable(args.rows);
      if (!resolved.importTargetLabel || !table) return null;
      const source = text(args.sourceLabel);
      return {
        fields: [
          { code: "importTarget", value: resolved.importTargetLabel },
          { code: "rowCount", value: words.rows(table.rows.length) },
          ...(source ? [{ code: "sourceLabel" as const, value: source }] : []),
        ],
        table,
        // Rows are reviewed, not rewritten here: a wrong row means rejecting and asking again.
        edit: [],
      };
    }
  }
}

/** Fields of the stored arguments that each editable preview field writes. */
const EDIT_TARGETS: Partial<Record<PreviewedConfirmationTool, Partial<Record<ConfirmationFieldCode, string>>>> = {
  SUPPORT_TICKET_CREATE: { subject: "subject", priority: "priority", message: "message" },
  DTSC_CONTACT_EMAIL_SEND: { subject: "subject", message: "message" },
  ERP_TAILORING_FITTING_COMPLETE: { result: "result", notes: "notes" },
  ERP_TAILORING_ALTERATION_UPDATE: { newStatus: "status", notes: "notes" },
  ERP_TAILORING_FINISHING_UPDATE: { newStatus: "status", pressed: "pressed", threadTrimmed: "threadTrimmed", fasteningsChecked: "fasteningsChecked", packaged: "packaged", notes: "notes" },
};

export function editableConfirmationFields(toolCode: string): ConfirmationFieldCode[] {
  return isPreviewedConfirmationTool(toolCode) ? Object.keys(EDIT_TARGETS[toolCode] || {}) as ConfirmationFieldCode[] : [];
}

export type ConfirmationEditErrorCode = "EDIT_NOT_ALLOWED" | "EDIT_FIELD_NOT_ALLOWED" | "EDIT_EMPTY" | "EDIT_UNCHANGED";
export class ConfirmationEditError extends Error {
  readonly code: ConfirmationEditErrorCode;
  constructor(code: ConfirmationEditErrorCode) {
    super(code);
    this.code = code;
    this.name = "ConfirmationEditError";
  }
}

/**
 * The arguments of the new confirmation: the stored ones, with only the editable fields
 * replaced. Identifiers, revisions and rows are never taken from the request. The result
 * is validated again by the tool's own input schema before anything is stored.
 */
export function applyConfirmationEdits(toolCode: string, storedArgs: unknown, changes: Record<string, unknown>) {
  const targets = isPreviewedConfirmationTool(toolCode) ? EDIT_TARGETS[toolCode] : undefined;
  if (!targets || !storedArgs || typeof storedArgs !== "object" || Array.isArray(storedArgs)) throw new ConfirmationEditError("EDIT_NOT_ALLOWED");
  const entries = Object.entries(changes || {});
  if (!entries.length) throw new ConfirmationEditError("EDIT_EMPTY");
  const next: Record<string, unknown> = { ...(storedArgs as Record<string, unknown>) };
  let changed = false;
  for (const [code, raw] of entries) {
    const target = Object.prototype.hasOwnProperty.call(targets, code) ? targets[code as ConfirmationFieldCode] : undefined;
    if (!target) throw new ConfirmationEditError("EDIT_FIELD_NOT_ALLOWED");
    let value: unknown = raw;
    if (target === "notes") value = typeof raw === "string" && raw.trim() ? raw : null;
    else if (typeof raw === "string") value = raw.trim();
    if (JSON.stringify(next[target] ?? null) !== JSON.stringify(value ?? null)) changed = true;
    next[target] = value;
  }
  if (!changed) throw new ConfirmationEditError("EDIT_UNCHANGED");
  return next;
}
