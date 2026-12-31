import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as details from "../details/handler";
import * as transition from "../transition/handler";

/** Every address of one work. Each handler keeps its own checks. */
const routes = dispatchRoutes({ details: { PATCH: details.PATCH }, transition: { POST: transition.POST } }, "operation");

export const POST = routes.POST;
export const PATCH = routes.PATCH;
