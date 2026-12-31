import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as details from "../details/handler";
import * as reopen from "../reopen/handler";
import * as resolve from "../resolve/handler";

/** Every address of one issue. Each handler keeps its own checks. */
const routes = dispatchRoutes({ details: { PATCH: details.PATCH }, resolve: { POST: resolve.POST }, reopen: { POST: reopen.POST } }, "operation");

export const POST = routes.POST;
export const PATCH = routes.PATCH;
