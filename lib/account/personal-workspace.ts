import { RELATIONSHIP_ACCOUNT_STATUSES, getEnterpriseIdentityStatusLabel, type EnterpriseIdentityLinkStatus } from "@/lib/enterprise/identity-links/contracts";
import { TicketStatus } from "@prisma/client";
import { getOrganizationWorkspaceCommercialSummary } from "@/lib/billing/entitlements";
import { getDashboardCopy } from "@/lib/dashboard/i18n";
import { enterpriseBusinessDateStart, formatEnterpriseBusinessDate } from "@/lib/enterprise/business-context";
import { listUserIdentityLinksForWorkspace } from "@/lib/enterprise/identity-links/service";
import { fillExperienceTemplate } from "@/lib/experience-i18n";
import { offerText } from "@/lib/billing/offer-text";
import { buildVisibleNotificationWhereForSession } from "@/lib/notification-access";
import { keptNotifications } from "@/lib/notification-retention";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/session";

export type PersonalWorkspaceContext = "PERSONAL" | "DTSC_INTERNAL" | "ORGANIZATION";
export type WorkspaceActionPriority = "URGENT" | "IMPORTANT" | "NORMAL";

export type WorkspaceAction = {
  id: string;
  title: string;
  description: string;
  href: string;
  category: "INVITATION" | "RELATION" | "NOTIFICATION" | "SUPPORT" | "SUBSCRIPTION" | "SECURITY";
  priority: WorkspaceActionPriority;
  contextLabel: string;
};

export type WorkspaceActivity = {
  id: string;
  title: string;
  description: string;
  href: string;
  category: "NOTIFICATION" | "INVITATION" | "RELATION" | "CONVERSATION" | "SUPPORT";
  occurredAt: string;
};

export type PersonalWorkspaceSummary = {
  context: {
    type: PersonalWorkspaceContext;
    label: string;
    organizationId: string | null;
    organizationName: string | null;
    organizationRole: string | null;
  };
  account: {
    membershipCount: number;
    pendingInvitationCount: number;
    pendingRelationshipCount: number;
    unreadNotificationCount: number;
    openSupportTicketCount: number;
  };
  subscription: {
    source: "PERSONAL" | "ORGANIZATION";
    planLabel: string;
    status: string;
    active: boolean;
    periodStart: string | null;
    periodEnd: string | null;
    cancelAtPeriodEnd: boolean;
    messageLimit: number | null;
    tokenLimit: number | null;
    documentLimit: number | null;
    usedMessagesToday: number;
    usedTokensToday: number;
    usedDocuments: number;
  };
  organizations: Array<{
    id: string;
    name: string;
    type: string;
    role: string;
    active: boolean;
    logoUrl: string | null;
    brandingJson: unknown;
  }>;
  actions: WorkspaceAction[];
  recentActivity: WorkspaceActivity[];
};

type WorkspaceUser = {
  id: string;
  locale?: string | null;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
};

type WorkspaceBillingUsageRow = {
  usedMessagesToday: number;
  usedTokensToday: number;
  usedDocuments: number;
  subscriptionId: string | null;
  subscriptionStatus: string | null;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean | null;
  planName: string | null;
  planNameEn: string | null;
  planDailyMessageLimit: number | null;
  planDailyTokenLimit: number | null;
  planMaxDocuments: number | null;
};

async function getWorkspaceBillingUsageSnapshot(
  userId: string,
  organizationId: string | null,
  today: Date,
): Promise<WorkspaceBillingUsageRow> {
  const rows = await prisma.$queryRaw<WorkspaceBillingUsageRow[]>`
    SELECT
      usage."usedMessagesToday",
      usage."usedTokensToday",
      (
        SELECT COUNT(*)::int
        FROM "KnowledgeDocument"
        WHERE "userId" = ${userId}
          AND "organizationId" IS NOT DISTINCT FROM ${organizationId}
      ) AS "usedDocuments",
      latest."subscriptionId",
      latest."subscriptionStatus",
      latest."currentPeriodStart",
      latest."currentPeriodEnd",
      latest."cancelAtPeriodEnd",
      latest."planName",
      latest."planNameEn",
      latest."planDailyMessageLimit",
      latest."planDailyTokenLimit",
      latest."planMaxDocuments"
    FROM (VALUES (1)) AS seed(value)
    CROSS JOIN LATERAL (
      SELECT
        COUNT(*)::int AS "usedMessagesToday",
        COALESCE(SUM("totalTokens"), 0)::float8 AS "usedTokensToday"
      FROM "UsageLog"
      WHERE "userId" = ${userId}
        AND "organizationId" IS NOT DISTINCT FROM ${organizationId}
        AND "createdAt" >= ${today}
    ) AS usage
    LEFT JOIN LATERAL (
      SELECT
        subscription."id" AS "subscriptionId",
        subscription."status"::text AS "subscriptionStatus",
        subscription."currentPeriodStart",
        subscription."currentPeriodEnd",
        subscription."cancelAtPeriodEnd",
        plan."name" AS "planName",
        plan."nameEn" AS "planNameEn",
        plan."dailyMessageLimit" AS "planDailyMessageLimit",
        plan."dailyTokenLimit" AS "planDailyTokenLimit",
        plan."maxDocuments" AS "planMaxDocuments"
      FROM "Subscription" AS subscription
      JOIN "BillingPlan" AS plan ON plan."id" = subscription."planId"
      WHERE subscription."userId" = ${userId}
      ORDER BY subscription."createdAt" DESC
      LIMIT 1
    ) AS latest ON TRUE
  `;

  return rows[0] ?? {
    usedMessagesToday: 0,
    usedTokensToday: 0,
    usedDocuments: 0,
    subscriptionId: null,
    subscriptionStatus: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: null,
    planName: null,
    planNameEn: null,
    planDailyMessageLimit: null,
    planDailyTokenLimit: null,
    planMaxDocuments: null,
  };
}


function resolveContext(session: SessionPayload, copy: ReturnType<typeof getDashboardCopy>): PersonalWorkspaceSummary["context"] {
  if (session.activeContext === "DTSC_INTERNAL") {
    return {
      type: "DTSC_INTERNAL",
      label: copy.workspaceInternal,
      organizationId: session.activeOrganizationId || null,
      organizationName: session.activeOrganizationName || "DTSC",
      organizationRole: session.activeOrganizationRole || null,
    };
  }
  if (session.activeContext === "ORGANIZATION" && session.activeOrganizationId) {
    return {
      type: "ORGANIZATION",
      label: fillExperienceTemplate(copy.workspaceOrganization, { name: session.activeOrganizationName || copy.workspaceOrganizationName }),
      organizationId: session.activeOrganizationId,
      organizationName: session.activeOrganizationName || copy.workspaceOrganizationName,
      organizationRole: session.activeOrganizationRole || null,
    };
  }
  return {
    type: "PERSONAL",
    label: copy.workspacePersonal,
    organizationId: null,
    organizationName: null,
    organizationRole: null,
  };
}

function priorityForNotification(type: string, title: string, body: string): WorkspaceActionPriority {
  const searchable = `${type} ${title} ${body}`.toUpperCase();
  if (/CRITICAL|URGENT|SECURITY|PAST_DUE|SUSPEND/.test(searchable)) return "URGENT";
  if (/INVITATION|CONSENT|RELATION|ACTION|PAYMENT|SUPPORT/.test(searchable)) return "IMPORTANT";
  return "NORMAL";
}

export async function getPersonalWorkspaceSummary({
  user,
  session,
  timezone = "UTC",
}: {
  user: WorkspaceUser;
  session: SessionPayload;
  timezone?: string;
}): Promise<PersonalWorkspaceSummary> {
  const copy = getDashboardCopy(user.locale);
  const context = resolveContext(session, copy);
  const activeOrganizationId = getActiveOrganizationId(session);
  const today = enterpriseBusinessDateStart(formatEnterpriseBusinessDate(new Date(), timezone), timezone);

  const membershipRowsPromise = prisma.organizationMember.findMany({
    where: {
      userId: user.id,
      status: { in: ["ACTIVE", "INVITED"] },
      removedAt: null,
      organization: { status: "ACTIVE", deletedAt: null },
    },
    select: {
      id: true,
      organizationId: true,
      status: true,
      role: true,
      invitedBy: true,
      createdAt: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          logoUrl: true,
          brandingJson: true,
          organizationType: true,
        },
      },
    },
    orderBy: { organization: { name: "asc" } },
  });
  const keptNotificationsPromise = keptNotifications();
  const independentWorkspaceReads = Promise.all([
    listUserIdentityLinksForWorkspace(user.id),
    prisma.supportTicket.count({
      where: { userId: user.id, status: { in: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS] } },
    }),
    prisma.supportTicket.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, subject: true, status: true, updatedAt: true },
    }),
    prisma.conversation.findMany({
      where: { userId: user.id, organizationId: activeOrganizationId },
      orderBy: { updatedAt: "desc" },
      take: 5,
      select: { id: true, title: true, updatedAt: true, _count: { select: { messages: true } } },
    }),
    getWorkspaceBillingUsageSnapshot(user.id, activeOrganizationId, today),
    getOrganizationWorkspaceCommercialSummary(activeOrganizationId),
  ] as const);

  const membershipRows = await membershipRowsPromise;
  const memberships = membershipRows.filter((membership) => membership.status === "ACTIVE");
  const pendingInvitations = membershipRows
    .filter((membership) => membership.status === "INVITED" && membership.organization.organizationType === "CLIENT")
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  const notificationWhere = buildVisibleNotificationWhereForSession(session, membershipRows);
  notificationWhere.AND = [await keptNotificationsPromise];

  const [
    unreadNotificationCount,
    recentNotifications,
    [
      identityLinks,
      openSupportTicketCount,
      recentTickets,
      recentConversations,
      billingUsage,
      organizationCommercialSummary,
    ],
  ] = await Promise.all([
    prisma.notification.count({ where: { ...notificationWhere, readAt: null, archivedAt: null } }),
    prisma.notification.findMany({
      where: {...notificationWhere,archivedAt:null},
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, title: true, body: true, type: true, targetUrl: true, organizationId: true, readAt: true, createdAt: true },
    }),
    independentWorkspaceReads,
  ]);

  const personalSubscription = billingUsage.subscriptionId
    ? {
        status: billingUsage.subscriptionStatus || "PENDING_PAYMENT",
        currentPeriodStart: billingUsage.currentPeriodStart,
        currentPeriodEnd: billingUsage.currentPeriodEnd,
        cancelAtPeriodEnd: billingUsage.cancelAtPeriodEnd || false,
        plan: {
          name: billingUsage.planName ? offerText({ name: billingUsage.planName, nameEn: billingUsage.planNameEn }, user.locale).name : copy.workspaceFreePlan,
          dailyMessageLimit: billingUsage.planDailyMessageLimit ?? user.dailyMessageLimit,
          dailyTokenLimit: billingUsage.planDailyTokenLimit ?? user.dailyTokenLimit,
          maxDocuments: billingUsage.planMaxDocuments ?? 0,
        },
      }
    : null;

  const actionableRelationshipStatuses = new Set<string>(RELATIONSHIP_ACCOUNT_STATUSES.ACTION);
  const relationshipsWithOrganization = identityLinks.filter((identityLink) => Boolean(identityLink.organization));
  const pendingRelationships = relationshipsWithOrganization.filter((identityLink) => actionableRelationshipStatuses.has(identityLink.status));

  const actions: WorkspaceAction[] = [];
  for (const invitation of pendingInvitations.slice(0, 5)) {
    actions.push({
      id: `invitation:${invitation.id}`,
      title: fillExperienceTemplate(copy.workspaceInvitation, { name: invitation.organization.name }),
      description: `Examiner le rôle ${invitation.role} proposé avant de rejoindre cet espace.`,
      href: `/enterprise-invitations?organizationId=${encodeURIComponent(invitation.organizationId)}`,
      category: "INVITATION",
      priority: "IMPORTANT",
      contextLabel: copy.workspacePersonal,
    });
  }
  for (const identityLink of pendingRelationships.slice(0, 5)) {
    const organization = identityLink.organization;
    if (!organization) continue;
    actions.push({
      id: `relationship:${identityLink.id}`,
      title: fillExperienceTemplate(copy.workspaceRelationship, { name: organization.name }),
      description: user.locale === "en" ? "Review this relationship." : "Une relation attend votre décision.",
      href: `/enterprise-links?link=${encodeURIComponent(identityLink.id)}`,
      category: "RELATION",
      priority: "IMPORTANT",
      contextLabel: copy.workspacePersonal,
    });
  }
  for (const notification of recentNotifications.filter((item) => !item.readAt).slice(0, 5)) {
    const priority = priorityForNotification(notification.type, notification.title, notification.body);
    if (priority === "NORMAL") continue;
    actions.push({
      id: `notification:${notification.id}`,
      title: notification.title,
      description: notification.body,
      href: notification.targetUrl || `/notifications?notificationId=${encodeURIComponent(notification.id)}`,
      category: "NOTIFICATION",
      priority,
      contextLabel: notification.organizationId ? copy.workspaceOrganizationName : copy.workspacePersonal,
    });
  }
  if (openSupportTicketCount > 0) {
    actions.push({
      id: "support:open",
      title: fillExperienceTemplate(copy.workspaceSupportOpen, { count: openSupportTicketCount }),
      description: "Consultez les réponses et complétez les informations demandées lorsque nécessaire.",
      href: "/support",
      category: "SUPPORT",
      priority: "NORMAL",
      contextLabel: "Support DTSC",
    });
  }
  if (personalSubscription?.status === "PAST_DUE" || personalSubscription?.status === "PENDING_PAYMENT") {
    actions.push({
      id: "subscription:payment",
      title: copy.workspaceBillingAction,
      description: "Le statut de votre abonnement nécessite une intervention avant la poursuite de certains usages.",
      href: "/billing",
      category: "SUBSCRIPTION",
      priority: personalSubscription.status === "PAST_DUE" ? "URGENT" : "IMPORTANT",
      contextLabel: copy.workspacePersonal,
    });
  }

  const relationshipActivity: WorkspaceActivity[] = relationshipsWithOrganization.slice(0, 6).flatMap((identityLink) => {
    const organization = identityLink.organization;
    if (!organization) return [];
    return [{
      id: `relationship:${identityLink.id}`,
      title: fillExperienceTemplate(copy.workspaceRelationship, { name: organization.name }),
      description: getEnterpriseIdentityStatusLabel(identityLink.status as EnterpriseIdentityLinkStatus, user.locale),
      href: `/enterprise-links?link=${encodeURIComponent(identityLink.id)}`,
      category: "RELATION" as const,
      occurredAt: identityLink.createdAt.toISOString(),
    }];
  });

  const recentActivity: WorkspaceActivity[] = [
    ...recentNotifications.map((notification) => ({
      id: `notification:${notification.id}`,
      title: notification.title,
      description: notification.body,
      href: notification.targetUrl || "/notifications",
      category: "NOTIFICATION" as const,
      occurredAt: notification.createdAt.toISOString(),
    })),
    ...pendingInvitations.map((invitation) => ({
      id: `invitation:${invitation.id}`,
      title: fillExperienceTemplate(copy.workspaceInvitation, { name: invitation.organization.name }),
      description: `Rôle proposé : ${invitation.role}`,
      href: `/enterprise-invitations?organizationId=${encodeURIComponent(invitation.organizationId)}`,
      category: "INVITATION" as const,
      occurredAt: invitation.createdAt.toISOString(),
    })),
    ...relationshipActivity,
    ...recentConversations.map((conversation) => ({
      id: `conversation:${conversation.id}`,
      title: conversation.title,
      description: `${conversation._count.messages} message${conversation._count.messages > 1 ? "s" : ""}`,
      href: `/chat?conversationId=${encodeURIComponent(conversation.id)}`,
      category: "CONVERSATION" as const,
      occurredAt: conversation.updatedAt.toISOString(),
    })),
    ...recentTickets.map((ticket) => ({
      id: `support:${ticket.id}`,
      title: ticket.subject,
      description: `Ticket support · ${ticket.status}`,
      href: `/support?ticketId=${encodeURIComponent(ticket.id)}`,
      category: "SUPPORT" as const,
      occurredAt: ticket.updatedAt.toISOString(),
    })),
  ]
    .sort((left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime())
    .slice(0, 12);

  const organizationSubscription = organizationCommercialSummary && !organizationCommercialSummary.isDtscInternal
    ? organizationCommercialSummary
    : null;
  const plan = personalSubscription?.plan || null;
  const subscription = organizationSubscription
    ? {
        source: "ORGANIZATION" as const,
        planLabel: organizationSubscription.planLabel,
        status: organizationSubscription.subscriptionStatus,
        active: organizationSubscription.subscriptionActive,
        periodStart: organizationSubscription.startedAt,
        periodEnd: organizationSubscription.expiresAt || organizationSubscription.trialEndsAt,
        cancelAtPeriodEnd: false,
        messageLimit: null,
        tokenLimit: null,
        documentLimit: organizationSubscription.limits.maxDocuments,
        usedMessagesToday: billingUsage.usedMessagesToday,
        usedTokensToday: billingUsage.usedTokensToday,
        usedDocuments: billingUsage.usedDocuments,
      }
    : {
        source: "PERSONAL" as const,
        planLabel: plan?.name || copy.workspaceFreePlan,
        status: personalSubscription?.status || "FREE",
        active: personalSubscription?.status === "ACTIVE" || !personalSubscription,
        periodStart: personalSubscription?.currentPeriodStart?.toISOString() || null,
        periodEnd: personalSubscription?.currentPeriodEnd?.toISOString() || null,
        cancelAtPeriodEnd: personalSubscription?.cancelAtPeriodEnd || false,
        messageLimit: plan?.dailyMessageLimit ?? user.dailyMessageLimit,
        tokenLimit: plan?.dailyTokenLimit ?? user.dailyTokenLimit,
        documentLimit: plan?.maxDocuments ?? 0,
        usedMessagesToday: billingUsage.usedMessagesToday,
        usedTokensToday: billingUsage.usedTokensToday,
        usedDocuments: billingUsage.usedDocuments,
      };

  return {
    context,
    account: {
      membershipCount: memberships.length,
      pendingInvitationCount: pendingInvitations.length,
      pendingRelationshipCount: identityLinks[0]?.actionCount ?? 0,
      unreadNotificationCount,
      openSupportTicketCount,
    },
    subscription,
    organizations: memberships.map((membership) => ({
      id: membership.organization.id,
      name: membership.organization.name,
      type: membership.organization.organizationType,
      role: membership.role,
      active: membership.organization.id === activeOrganizationId,
      logoUrl: membership.organization.logoUrl,
      brandingJson: membership.organization.brandingJson,
    })),
    actions: actions
      .sort((left, right) => {
        const weight: Record<WorkspaceActionPriority, number> = { URGENT: 0, IMPORTANT: 1, NORMAL: 2 };
        return weight[left.priority] - weight[right.priority];
      })
      .slice(0, 12),
    recentActivity,
  };
}
