import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as assignments from "../assignments/handler";
import * as details from "../details/handler";
import * as history from "../history/handler";
import * as incidents from "../incidents/handler";
import * as lifecycle from "../lifecycle/handler";
import * as maintenance from "../maintenance/handler";
import * as overview from "../overview/handler";

/** Every address of one asset. Each handler keeps its own checks. */
const routes = dispatchRoutes({
  overview: { GET: overview.GET },
  history: { GET: history.GET },
  details: { PATCH: details.PATCH },
  lifecycle: { POST: lifecycle.POST },
  assignments: { POST: assignments.POST },
  maintenance: { POST: maintenance.POST },
  incidents: { POST: incidents.POST },
}, "operation");

export const GET = routes.GET;
export const POST = routes.POST;
export const PATCH = routes.PATCH;
