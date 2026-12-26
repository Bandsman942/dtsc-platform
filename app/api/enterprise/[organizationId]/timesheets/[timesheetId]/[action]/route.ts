import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as decision from "../decision/handler";
import * as withdraw from "../withdraw/handler";

const routes = dispatchRoutes({
  decision: { POST: decision.POST },
  withdraw: { POST: withdraw.POST },
}, "action");

export const GET = routes.GET;
export const POST = routes.POST;
