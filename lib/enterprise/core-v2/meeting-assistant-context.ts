import { getOrganizationEntitlements } from "@/lib/billing/entitlements";
import { getEnterpriseCoreV2Access, enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { meetingIdFromCoordinationLink } from "@/lib/standard-work-coordination/deep-links";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

// Read-only presentation gate. The Enterprise AI chat/tool gateway still
// rechecks all access, settings, limits and source permissions on execution.
export async function canOfferMeetingAssistant(session: SessionPayload, organizationId: string) {
  if(session.activeContext!=="ORGANIZATION"||session.activeOrganizationId!==organizationId)return false;
  const [access,entitlements,settings]=await Promise.all([
    getEnterpriseCoreV2Access({session,organizationId,moduleCode:"AI_ASSISTANT",action:"read"}),
    getOrganizationEntitlements(organizationId),
    prisma.enterpriseAiSetting.findUnique({where:{organizationId},select:{enabled:true,allowReadTools:true}}),
  ]);
  return Boolean(access&&entitlements&&!entitlements.isDtscInternal&&entitlements.subscriptionActive&&entitlements.limits.enterpriseAiReadToolsEnabled&&settings?.enabled!==false&&settings?.allowReadTools!==false);
}

export async function authorizedMeetingAssistantLink(session: SessionPayload, organizationId: string, value: unknown) {
  if(typeof value!=="string"||value.length>200)return null;
  const id=meetingIdFromCoordinationLink(value);
  if(!id||!await canOfferMeetingAssistant(session,organizationId))return null;
  const access=await getEnterpriseCoreV2Access({session,organizationId,moduleCode:"MEETINGS",action:"read"});
  if(!access)return null;
  const meeting=await prisma.enterpriseMeeting.findFirst({where:{id,...enterpriseMeetingVisibilityWhere({organizationId,userId:session.userId,canSeeAll:access.canSeeAll})},select:{id:true}});
  return meeting?value:null;
}
