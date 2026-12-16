import { EnterpriseIdentityUserPanel } from "@/components/enterprise/identity-links/enterprise-identity-user-panel";
import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth";
import { getEnterpriseIdentityInvitationPreview } from "@/lib/enterprise/identity-links/queries";
import { listUserIdentityLinks } from "@/lib/enterprise/identity-links/service";

export default async function EnterpriseLinksPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; link?: string; view?: string; code?: string }>;
}) {
  const user = await requireUser();
  const { token, link, view, code } = await searchParams;
  const initialOrganizationCode = code && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(code) && code.length <= 120 ? code.toLowerCase() : "";
  const [links, invitation] = await Promise.all([
    listUserIdentityLinks(user.id),
    token
      ? getEnterpriseIdentityInvitationPreview({ token, userId: user.id }).catch(() => null)
      : Promise.resolve(null),
  ]);

  return (
    <AppShell user={user}>
      <EnterpriseIdentityUserPanel
        token={token}
        focusedLinkId={link}
        initialView={initialOrganizationCode ? "requests" : view}
        initialOrganizationCode={initialOrganizationCode}
        invitation={
          invitation
            ? {
                id: invitation.id,
                requestedRelationType: invitation.requestedRelationType,
                requestedRoleCode: invitation.requestedRoleCode,
                status: invitation.status,
                purpose: invitation.purpose,
                consentTextVersion: invitation.consentTextVersion,
                expired: invitation.expired,
                organization: invitation.organization,
                person: invitation.person,
                expiresAt: invitation.expiresAt?.toISOString() || null,
              }
            : null
        }
        initialLinks={links.map((identityLink) => ({
          id: identityLink.id,
          organizationId: identityLink.organizationId,
          origin: identityLink.origin,
          requestedRelationType: identityLink.requestedRelationType,
          requestedRoleCode: identityLink.requestedRoleCode,
          status: identityLink.status,
          purpose: identityLink.purpose,
          revision: identityLink.revision,
          createdAt: identityLink.createdAt.toISOString(),
          expiresAt: identityLink.expiresAt?.toISOString() || null,
          activatedAt: identityLink.activatedAt?.toISOString() || null,
          revokedAt: identityLink.revokedAt?.toISOString() || null,
          cancelledAt: identityLink.cancelledAt?.toISOString() || null,
          organization: identityLink.organization,
          person: identityLink.person,
          businessRoleSupplier: identityLink.businessRoleSupplier,
        }))}
      />
    </AppShell>
  );
}
