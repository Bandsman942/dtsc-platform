import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as decision from "../decision/handler";
import * as cancel from "../cancel/handler";

const routes = dispatchRoutes({
  decision: { POST: decision.POST },
  cancel: { POST: cancel.POST },
}, "action");

export const GET = routes.GET;
export const POST = routes.POST;
