import { NextResponse } from "next/server";
import * as bookmark from "@/lib/announcements/actions/bookmark";
import * as read from "@/lib/announcements/actions/read";
import * as history from "@/lib/announcements/actions/history";
import * as moderation from "@/lib/announcements/actions/moderation";
import * as reactions from "@/lib/announcements/actions/reactions";
import * as status from "@/lib/announcements/actions/status";

type Method = "GET" | "POST" | "PUT" | "PATCH";
type Handler = (req: Request, context: { params: Promise<{ id: string }> }) => Promise<Response>;
type Params = { params: Promise<{ id: string; action: string }> };

// Keep the original public URLs, methods and authorization in each handler.
// Unknown actions never dispatch to an arbitrary export or operation.
const actions = new Map<string, Partial<Record<Method, Handler>>>([
  ["bookmark", { PUT: bookmark.PUT }],
  ["read", { POST: read.POST }],
  ["history", { GET: history.GET }],
  ["moderation", { GET: moderation.GET, PATCH: moderation.PATCH }],
  ["reactions", { POST: reactions.POST }],
  ["status", { PATCH: status.PATCH }],
]);

async function dispatch(req: Request, { params }: Params, method: Method | "HEAD" | "OPTIONS" | "DELETE") {
  const { id, action } = await params;
  const handlers = actions.get(action);
  if (!handlers) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const allow = [...Object.keys(handlers), ...(handlers.GET ? ["HEAD"] : []), "OPTIONS"].sort().join(", ");
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: allow } });
  const handler = method === "HEAD" ? handlers.GET : method === "DELETE" ? undefined : handlers[method];
  if (!handler) return new Response(null, { status: 405, headers: { Allow: allow } });
  const response = await handler(req, { params: Promise.resolve({ id }) });
  return method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
}
export const GET = (req: Request, params: Params) => dispatch(req, params, "GET");
export const POST = (req: Request, params: Params) => dispatch(req, params, "POST");
export const PUT = (req: Request, params: Params) => dispatch(req, params, "PUT");
export const PATCH = (req: Request, params: Params) => dispatch(req, params, "PATCH");
export const HEAD = (req: Request, params: Params) => dispatch(req, params, "HEAD");
export const OPTIONS = (req: Request, params: Params) => dispatch(req, params, "OPTIONS");
export const DELETE = (req: Request, params: Params) => dispatch(req, params, "DELETE");
