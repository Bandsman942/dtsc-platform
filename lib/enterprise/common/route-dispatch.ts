import { NextResponse } from "next/server";

type Method = "GET" | "POST" | "PATCH";
/** Each handler names its own parameters: the table only knows which ones it fills. */
type Handler = (req: Request, context: { params: Promise<never> }) => Promise<Response>;
type Context = { params: Promise<Record<string, string | string[]>> };

/**
 * One route file for a family of addresses (ROUTES-02): the platform limits how many a deployment can hold.
 * The addresses and methods are a fixed list. A handler keeps its own checks, and receives the request as it came.
 * A segment written `:name` is passed to the handler under that name.
 */
export function dispatchRoutes(table: Record<string, Partial<Record<Method, Handler>>>, segmentKey: "action" | "operation") {
  const routes = Object.entries(table).map(([path, handlers]) => ({ path: path.split("/"), handlers }));
  const answer = (method: Method) => async (req: Request, { params }: Context) => {
    const { [segmentKey]: rest, ...outer } = await params;
    const segments = Array.isArray(rest) ? rest : [rest];
    const route = routes.find(({ path }) => path.length === segments.length && path.every((part, index) => part.startsWith(":") ? Boolean(segments[index]) : part === segments[index]));
    if (!route) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    const handler = route.handlers[method];
    if (!handler) return new Response(null, { status: 405, headers: { Allow: Object.keys(route.handlers).join(", ") } });
    const named = Object.fromEntries(route.path.flatMap((part, index) => part.startsWith(":") ? [[part.slice(1), segments[index]]] : []));
    return handler(req, { params: Promise.resolve({ ...outer, ...named } as never) });
  };
  return { GET: answer("GET"), POST: answer("POST"), PATCH: answer("PATCH") };
}
