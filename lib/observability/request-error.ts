// Structured, privacy-safe server error records.
//
// Next.js calls onRequestError (instrumentation.ts) for every uncaught error in
// a route handler, server component, server action or middleware. Vercel keeps
// these lines in its runtime logs, where one JSON object per error can be
// searched and counted. The record never carries the concrete URL, query,
// headers, cookies, bodies or identifiers: only the route template.

export type RequestErrorInput = {
  error: unknown;
  method?: string;
  requestId?: string | string[] | null;
  routePath?: string;
  routeType?: string;
  routerKind?: string;
  renderSource?: string;
  now?: Date;
};

export type RequestErrorRecord = {
  level: "error";
  event: "request_error";
  at: string;
  method: string;
  route: string;
  routeType: string;
  routerKind: string;
  renderSource?: string;
  errorName: string;
  message: string;
  digest?: string;
  code?: string;
  requestId?: string;
};

const MAX_MESSAGE = 300;
const MAX_FIELD = 120;

function clip(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

// Removes values that can identify a person or a record from an error
// message: e-mail addresses, bearer tokens, URLs with their query, UUIDs and
// long digit runs (phone, account or card numbers).
export function redactErrorMessage(message: string): string {
  return clip(
    message
      .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
      .replace(/\b(?:bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[credential]")
      .replace(/\bhttps?:\/\/[^\s"'<>]+/gi, "[url]")
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[uuid]")
      .replace(/\b[a-z0-9]{24,}\b/gi, "[id]")
      .replace(/\d{6,}/g, "[number]")
      .replace(/\s+/g, " ")
      .trim(),
    MAX_MESSAGE,
  );
}

function stringField(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? clip(value.trim(), MAX_FIELD) : fallback;
}

export function buildRequestErrorRecord(input: RequestErrorInput): RequestErrorRecord {
  const error = input.error as { name?: unknown; message?: unknown; digest?: unknown; code?: unknown } | null;
  const isObject = typeof error === "object" && error !== null;
  const rawMessage = isObject && typeof error.message === "string"
    ? error.message
    : typeof input.error === "string" ? input.error : "Unknown error";
  const requestId = Array.isArray(input.requestId) ? input.requestId[0] : input.requestId;

  const record: RequestErrorRecord = {
    level: "error",
    event: "request_error",
    at: (input.now ?? new Date()).toISOString(),
    method: stringField(input.method, "UNKNOWN").toUpperCase(),
    route: stringField(input.routePath, "unknown"),
    routeType: stringField(input.routeType, "unknown"),
    routerKind: stringField(input.routerKind, "unknown"),
    errorName: isObject ? stringField(error.name, "Error") : "Error",
    message: redactErrorMessage(rawMessage),
  };
  if (input.renderSource) record.renderSource = stringField(input.renderSource, "unknown");
  if (isObject && typeof error.digest === "string") record.digest = clip(error.digest, MAX_FIELD);
  if (isObject && typeof error.code === "string" && /^[A-Z0-9_]{1,40}$/i.test(error.code)) record.code = error.code;
  if (typeof requestId === "string" && /^[A-Za-z0-9:._-]{1,128}$/.test(requestId)) record.requestId = requestId;
  return record;
}
