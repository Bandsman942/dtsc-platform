import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as people from "../people/handler";
import * as transition from "../transition/handler";

const routes = dispatchRoutes({
  people: { GET: people.GET },
  transition: { POST: transition.POST },
}, "action");

export const GET = routes.GET;
export const POST = routes.POST;
