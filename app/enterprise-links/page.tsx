import { EnterpriseIdentityUserPanel } from "@/components/enterprise/identity-links/enterprise-identity-user-panel";
import { AppShell } from "@/components/layout/app-shell";
import { requireUser } from "@/lib/auth";
import { getEnterpriseIdentityInvitationPreview } from "@/lib/enterprise/identity-links/queries";
import { listUserIdentityLinksPage } from "@/lib/enterprise/identity-links/service";

export default async function EnterpriseLinksPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; link?: string; view?: string; code?: string; q?: string; page?: string }>;
}) {
  const user = await requireUser();
  const { token: rawToken, link, view, code, q, page } = await searchParams;
  const token = typeof rawToken === "string" && rawToken.length <= 512 ? rawToken : undefined;
  const initialOrganizationCode = typeof code === "string" && code && /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(code) && code.length <= 120 ? code.toLowerCase() : "";
  const [listing, invitation] = await Promise.all([
    listUserIdentityLinksPage(user.id, { view: token ? "ACTION" : initialOrganizationCode ? "REQUESTS" : view, query: q, page, focusedId: link }),
    token ? getEnterpriseIdentityInvitationPreview({ token, userId: user.id }).catch(() => null) : Promise.resolve(null),
  ]);
  const projectedAt = new Date();
  const project = (identityLink: (typeof listing.links)[number]) => ({
    id: identityLink.id,
    organizationId: identityLink.organizationId,
    origin: identityLink.origin,
    requestedRelationType: identityLink.requestedRelationType,
    requestedRoleCode: identityLink.requestedRoleCode,
    status: identityLink.status,
    purpose: identityLink.purpose,
    consentTextVersion: identityLink.consentTextVersion,
    invitationExpired: identityLink.status === "EXPIRED" || (
      ["INVITATION_PENDING", "USER_CONSENT_REQUIRED"].includes(identityLink.status) && Boolean(identityLink.expiresAt && identityLink.expiresAt <= projectedAt)
    ),
    revision: identityLink.revision,
    createdAt: identityLink.createdAt.toISOString(),
    expiresAt: identityLink.expiresAt?.toISOString() || null,
    activatedAt: identityLink.activatedAt?.toISOString() || null,
    revokedAt: identityLink.revokedAt?.toISOString() || null,
    cancelledAt: identityLink.cancelledAt?.toISOString() || null,
    organization: identityLink.organization,
    person: identityLink.person,
    businessRoleSupplier: identityLink.businessRoleSupplier,
  });

  return (
    <AppShell user={user}>
      <EnterpriseIdentityUserPanel
        timezone={user.timezone}
        token={token}
        focusedLinkId={typeof link === "string" ? link : undefined}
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
        initialLinks={listing.links.map(project)}
        focusedLink={listing.focused ? project(listing.focused) : null}
        pagination={{ counts: listing.counts, page: listing.page, pageCount: listing.pageCount, query: listing.query }}
        privateInvitationExtra={Boolean(invitation && invitation.userId !== user.id && !invitation.expired && invitation.status === "INVITATION_PENDING")}
      />
    </AppShell>
  );
}
