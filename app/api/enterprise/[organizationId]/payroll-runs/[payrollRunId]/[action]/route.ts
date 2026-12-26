import { dispatchRoutes } from "@/lib/enterprise/common/route-dispatch";
import * as submit from "../submit/handler";
import * as decision from "../decision/handler";
import * as cancel from "../cancel/handler";
import * as withdraw from "../withdraw/handler";
import * as postLiability from "../post-liability/handler";

const routes = dispatchRoutes({
  submit: { POST: submit.POST },
  decision: { POST: decision.POST },
  cancel: { POST: cancel.POST },
  withdraw: { POST: withdraw.POST },
  "post-liability": { POST: postLiability.POST },
}, "action");

export const GET = routes.GET;
export const POST = routes.POST;
