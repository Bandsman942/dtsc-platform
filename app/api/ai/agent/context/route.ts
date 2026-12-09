import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getActiveOrganizationId } from "@/lib/organizations";
import {getEnterpriseAiAccess} from "@/lib/enterprise-ai/access";
import {AI_TOOL_REGISTRY} from "@/lib/ai/tool-registry";
import {availableIntelligenceProfiles} from "@/lib/ai/agent/intelligence-profiles";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const organizationId=getActiveOrganizationId(session);
  const access=organizationId&&session.activeContext==="ORGANIZATION"?await getEnterpriseAiAccess(session,organizationId,"chat"):null;
  const profiles=access?.canChat?availableIntelligenceProfiles({role:access.role,sectorCode:access.sectorCode,accessibleModuleCodes:access.accessibleModuleCodes,canUseReadTools:access.canUseReadTools,registry:AI_TOOL_REGISTRY}):[];
  return NextResponse.json({activeContext:session.activeContext,organizationId,profiles},{headers:{"Cache-Control":"private, no-store"}});
}
