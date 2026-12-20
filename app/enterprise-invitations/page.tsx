import Link from "next/link";
import { AppShell } from "@/components/layout/app-shell";
import { EnterpriseInvitationsClient, type EnterpriseInvitationItem } from "@/components/enterprise/enterprise-invitations-client";
import { Button } from "@/components/ui/button";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { EmptyState } from "@/components/workspace/empty-state";
import { ModuleMetric, ModuleMetrics } from "@/components/workspace/module-metrics";
import { ModuleContent, ModuleHeader, ModuleSection, ModuleWorkspace } from "@/components/workspace/module-workspace";
import { StatusBadge } from "@/components/workspace/status-badge";
import { requireUser } from "@/lib/auth";
import { getPendingEnterpriseInvitationsForUser } from "@/lib/enterprise-invitations";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { prisma } from "@/lib/prisma";

export default async function EnterpriseInvitationsPage({
  searchParams,
}: {
  searchParams?: Promise<{ organizationId?: string }>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const highlightedOrganizationId = params?.organizationId || "";
  const en = user.locale === "en";
  const t = (fr: string, english: string) => en ? english : fr;
  const date = (value: Date) => new Intl.DateTimeFormat(en ? "en" : "fr", { dateStyle: "medium", timeZone: user.timezone }).format(value);
  const [invitations, invitationHistory, acceptedCount, declinedCount] = await Promise.all([
    getPendingEnterpriseInvitationsForUser(user.id),
    prisma.organizationMember.findMany({
      where: {
        userId: user.id,
        status: { in: ["ACTIVE", "REMOVED", "SUSPENDED"] },
        organization: { organizationType: "CLIENT" },
      },
      select: {
        id: true,
        role: true,
        status: true,
        joinedAt: true,
        removedAt: true,
        createdAt: true,
        updatedAt: true,
        organization: { select: { id: true, name: true, status: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 30,
    }),
    prisma.organizationMember.count({ where: { userId: user.id, status: "ACTIVE", removedAt: null, organization: { status: "ACTIVE", deletedAt: null } } }),
    prisma.organizationMember.count({ where: { userId: user.id, status: "REMOVED", organization: { organizationType: "CLIENT" } } }),
  ]);
  const inviterIds = Array.from(new Set(invitations.map((invitation) => invitation.invitedBy).filter((value): value is string => Boolean(value))));
  const inviters = inviterIds.length
    ? await prisma.user.findMany({
      where: { id: { in: inviterIds } },
      select: { id: true, name: true },
    })
    : [];
  const inviterById = new Map(inviters.map((inviter) => [inviter.id, inviter.name]));
  const invitationItems: EnterpriseInvitationItem[] = invitations.map((invitation) => ({
    id: invitation.id,
    organizationId: invitation.organizationId,
    organizationName: invitation.organization.name,
    organizationSlug: invitation.organization.slug,
    logoUrl: invitation.organization.logoUrl,
    role: invitation.role,
    invitedByName: invitation.invitedBy ? inviterById.get(invitation.invitedBy) || null : null,
    createdAt: invitation.createdAt.toISOString(),
    highlighted: invitation.organizationId === highlightedOrganizationId,
  }));
  invitationItems.sort((a, b) => Number(b.highlighted) - Number(a.highlighted));

  return (
    <AppShell user={user}>
      <ModuleWorkspace density="compact">
        <ModuleHeader
          compact
          title={t("Invitations entreprise", "Company invitations")}
          count={invitations.length}
          description={t("Acceptez une invitation pour rejoindre un espace de travail.", "Accept an invitation to join a workspace.")}
          secondaryActions={(
            <Button asChild variant="outline" className="rounded-xl border-dtsc-border bg-dtsc-surface text-dtsc-blue hover:bg-dtsc-soft">
              <Link href="/help/standard?guide=invitations">{t("Guide des Invitations", "Invitation guide")}</Link>
            </Button>
          )}
        />
        <ModuleMetrics paired label={t("Synthèse des invitations", "Invitation summary")}>
          <ModuleMetric className="!min-w-0 !w-auto" label={t("À traiter", "To review")} value={invitations.length} />
          <ModuleMetric className="!min-w-0 !w-auto" label={t("Accès actifs", "Workspaces")} value={acceptedCount} />
          <ModuleMetric className="!min-w-0 !w-auto" label={t("Retraits", "Removed")} value={declinedCount} />
          <Link href="/company" className="flex min-h-11 items-center gap-1 text-sm font-bold text-dtsc-blue">{t("Mes entreprises", "My companies")}</Link>
        </ModuleMetrics>
        <ModuleContent density="compact">
          <ModuleSection key={highlightedOrganizationId} defaultOpen={invitationItems.some(item => item.highlighted)} density="compact" title={t("Invitations reçues", "Received invitations")}>
            <EnterpriseInvitationsClient timezone={user.timezone} invitations={invitationItems} />
          </ModuleSection>
          <ModuleSection title={t("Historique récent", "Recent history")} description={t("Les 30 dernières mises à jour des accès aux entreprises clientes.", "The 30 latest client workspace access updates.")}>
            {invitationHistory.length ? (
              <BusinessList ariaLabel={t("Historique des invitations entreprise", "Company invitation history")}>
                {invitationHistory.map((item) => (
                  <BusinessListItem
                    key={item.id}
                    title={item.organization.name}
                    description={formatEnumLabelForLocale(item.role, user.locale)}
                    meta={date(item.updatedAt)}
                    actions={item.status === "ACTIVE" ? <Link href={`/company?org=${encodeURIComponent(item.organization.id)}`} className="inline-flex min-h-11 items-center text-dtsc-blue">{t("Fiche", "Details")}</Link> : undefined}
                    status={<StatusBadge tone={item.status === "ACTIVE" ? "success" : item.status === "SUSPENDED" ? "warning" : "neutral"}>{formatEnumLabelForLocale(item.status, user.locale)}</StatusBadge>}
                  />
                ))}
              </BusinessList>
            ) : <EmptyState compact title={t("Aucun historique d’invitation", "No invitation history")} />}
          </ModuleSection>
        </ModuleContent>
      </ModuleWorkspace>
    </AppShell>
  );
}
