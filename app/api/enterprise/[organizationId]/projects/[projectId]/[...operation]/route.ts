import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as deliverables from "../deliverables/handler";
import * as details from "../details/handler";
import * as history from "../history/handler";
import * as issues from "../issues/handler";
import * as items from "../items/handler";
import * as members from "../members/handler";
import * as milestoneTransition from "../milestones/[milestoneId]/transition/handler";
import * as milestones from "../milestones/handler";
import * as overview from "../overview/handler";
import * as risks from "../risks/handler";
import * as transition from "../transition/handler";

/** Every address of one project. Each handler keeps its own checks. */
const routes = dispatchRoutes({
  overview: { GET: overview.GET, PATCH: overview.PATCH },
  history: { GET: history.GET },
  details: { PATCH: details.PATCH },
  items: { PATCH: items.PATCH },
  members: { POST: members.POST },
  milestones: { POST: milestones.POST },
  "milestones/:milestoneId/transition": { POST: milestoneTransition.POST },
  deliverables: { POST: deliverables.POST },
  risks: { POST: risks.POST },
  issues: { POST: issues.POST },
  transition: { POST: transition.POST },
}, "operation");

export const GET = routes.GET;
export const POST = routes.POST;
export const PATCH = routes.PATCH;
