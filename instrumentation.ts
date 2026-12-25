import type { Instrumentation } from "next";
import { buildRequestErrorRecord } from "@/lib/observability/request-error";

// One structured line per uncaught server error, visible in Vercel runtime
// logs. Logging must never throw or slow the failing request further.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  try {
    const record = buildRequestErrorRecord({
      error,
      method: request.method,
      requestId: request.headers["x-vercel-id"],
      routePath: context.routePath,
      routeType: context.routeType,
      routerKind: context.routerKind,
      renderSource: "renderSource" in context ? context.renderSource : undefined,
    });
    console.error(JSON.stringify(record));
  } catch {
    // Never let observability turn one error into two.
  }
};
