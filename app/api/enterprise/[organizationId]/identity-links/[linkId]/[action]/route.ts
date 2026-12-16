import { NextResponse } from "next/server";
import * as decision from "../decision/handler";
import * as history from "../history/handler";
import * as overview from "../overview/handler";

type Params = { params: Promise<{ organizationId: string; linkId: string; action: string }> };
type Handler = (req: Request, context: { params: Promise<{ organizationId: string; linkId: string }> }) => Promise<Response>;
type Method = "GET" | "POST";
const actions = new Map<string, Partial<Record<Method, Handler>>>([
  ["decision", { POST: decision.POST }],
  ["history", { GET: history.GET }],
  ["overview", { GET: overview.GET }],
]);

async function dispatch(req: Request, { params }: Params, method: Method | "HEAD" | "OPTIONS" | "PUT" | "PATCH" | "DELETE") {
  const { organizationId, linkId, action } = await params;
  const handlers = actions.get(action);
  if (!handlers) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  const allow = [...Object.keys(handlers), ...(handlers.GET ? ["HEAD"] : []), "OPTIONS"].sort().join(", ");
  if (method === "OPTIONS") return new Response(null, { status: 204, headers: { Allow: allow } });
  const handler = method === "HEAD" ? handlers.GET : method === "GET" || method === "POST" ? handlers[method] : undefined;
  if (!handler) return new Response(null, { status: 405, headers: { Allow: allow } });
  const response = await handler(req, { params: Promise.resolve({ organizationId, linkId }) });
  return method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
}
export const GET = (req: Request, ctx: Params) => dispatch(req, ctx, "GET");
export const POST = (req: Request, ctx: Params) => dispatch(req, ctx, "POST");
export const HEAD = (req: Request, ctx: Params) => dispatch(req, ctx, "HEAD");
export const OPTIONS = (req: Request, ctx: Params) => dispatch(req, ctx, "OPTIONS");
export const PUT = (req: Request, ctx: Params) => dispatch(req, ctx, "PUT");
export const PATCH = (req: Request, ctx: Params) => dispatch(req, ctx, "PATCH");
export const DELETE = (req: Request, ctx: Params) => dispatch(req, ctx, "DELETE");
