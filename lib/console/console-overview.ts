import { currentSubscriptions } from "./current-subscriptions";
import { DocumentStatus, PaymentStatus, TicketPriority, TicketStatus, UserStatus } from "@prisma/client";
import { getConsoleAiAlertSnapshot } from "@/lib/ai/governance-alerts";
import { auditLabel, auditTopicActions, dtscAuditRows } from "@/lib/console/audit-catalog";
import { requestLabel, webhookLabel } from "@/lib/console/audit-words";
import { getConsoleSectionHref } from "@/lib/console/console-routes";
import { buildMetricPoints, type RawMetricRow } from "@/lib/console/console-utils";
import { countContactMessagesToHandle } from "@/lib/contact-messages/console-messages";
import { consoleCopy } from "@/lib/i18n";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";
import { prisma } from "@/lib/prisma";

type RawModelRow = { model: string; count: number | bigint; tokens: number | bigint };

export type ConsoleMetric = {
  code: string;
  label: string;
  value: number | string;
  helper: string;
  icon: "organizations" | "subscriptions" | "expiring" | "tickets" | "critical" | "users" | "modules" | "platform";
  source: string;
  definition: string;
  period: string;
  freshness: string;
  unit: string;
  href: string;
};

export type ConsoleActionItem = {
  id: string;
  source: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
  title: string;
  detail: string;
  count: number;
  href: string;
  capability: string;
  dueAt: string | null;
};

export type ConsoleHealthSignal = {
  code: string;
  label: string;
  status: "OPERATIONAL" | "DEGRADED" | "PARTIAL_OUTAGE" | "MAJOR_OUTAGE" | "MAINTENANCE" | "UNKNOWN";
  source: string;
  detail: string;
  checkedAt: string;
};

export async function getVisits(input: { selectedDate?: string; start: Date; end: Date; days: number }) {
  const rows = await prisma.$queryRaw<RawMetricRow[]>`SELECT DATE("createdAt"+interval '1 hour') AS date, COUNT(*)::int AS count
    FROM "SiteVisit" WHERE "createdAt" BETWEEN ${input.start} AND ${input.end} GROUP BY 1`;
  return { visitPoints: buildMetricPoints({ rows, selectedDate: input.selectedDate, selectedPeriod: input.days }),
    visitTotal: rows.reduce((sum, row) => sum + Number(row.count), 0) };
}

export async function getConsoleOverviewMetrics(input: {
  selectedDate?: string;
  selectedPeriod: number;
  visitEnd: Date;
  visitStart: Date;
  locale?: string | null;
}) {
  const tr = consoleCopy(input.locale);
  const language = input.locale === "en" ? "en" : "fr";
  const { selectedDate, selectedPeriod, visitEnd, visitStart } = input;
  const periodWhere = { createdAt: { gte: visitStart, lte: visitEnd } };
  const now = new Date();
  const freshness = now.toISOString();
  const periodLabel = selectedDate ? selectedDate : tr("{0} jours", [selectedPeriod]);
  const interval = { from: visitStart.toISOString(), until: visitEnd.toISOString() };

  const [
    visitRows, messageRows, tokenRows,
    userCount, activeUserCount, usersInPeriod, conversationCount, conversationsInPeriod, messageCount, messagesInPeriod,
    totalTokenAggregate, periodTokenAggregate, periodAiCostAggregate, visitTotal, ticketsInPeriod, resolvedTicketsInPeriod,
    contactsInPeriod, subscribersInPeriod, paidPaymentsInPeriod, failedPayments, apiErrorsInPeriod, webhookFailures,
    readyDocuments, publishedPublicationsCount, draftPublicationsCount, roleBreakdown, ticketBreakdown, paymentBreakdown, topModels,
    activeClientOrganizations, clientOrganizations, subscriptions, incidentCount,
    openTickets, criticalTickets, enabledModules, persistedIncidents, recentApiIncidents, recentWebhookIncidents, sensitiveAudits, securityEvents, aiAlerts,
    averageResolutionRows, maturityEvidencePending, siteMessagesToHandle, siteMessageEmails,
  ] = await Promise.all([
    prisma.$queryRaw<RawMetricRow[]>`SELECT DATE("createdAt" + interval '1 hour') AS date, COUNT(*)::int AS count FROM "SiteVisit" WHERE "createdAt" >= ${visitStart} AND "createdAt" <= ${visitEnd} GROUP BY DATE("createdAt" + interval '1 hour') ORDER BY DATE("createdAt" + interval '1 hour') ASC`,
    prisma.$queryRaw<RawMetricRow[]>`SELECT DATE("createdAt" + interval '1 hour') AS date, COUNT(*)::int AS count FROM "Message" WHERE "createdAt" >= ${visitStart} AND "createdAt" <= ${visitEnd} GROUP BY DATE("createdAt" + interval '1 hour') ORDER BY DATE("createdAt" + interval '1 hour') ASC`,
    prisma.$queryRaw<RawMetricRow[]>`SELECT DATE("createdAt" + interval '1 hour') AS date, COALESCE(SUM("totalTokens"), 0)::int AS count FROM "UsageLog" WHERE "createdAt" >= ${visitStart} AND "createdAt" <= ${visitEnd} GROUP BY DATE("createdAt" + interval '1 hour') ORDER BY DATE("createdAt" + interval '1 hour') ASC`,
    prisma.user.count(),
    prisma.user.count({ where: { status: UserStatus.ACTIVE } }),
    prisma.user.count({ where: periodWhere }),
    prisma.conversation.count(),
    prisma.conversation.count({ where: periodWhere }),
    prisma.message.count(),
    prisma.message.count({ where: periodWhere }),
    prisma.usageLog.aggregate({ _sum: { totalTokens: true } }),
    prisma.usageLog.aggregate({ where: periodWhere, _sum: { totalTokens: true } }),
    prisma.usageLog.aggregate({ where: periodWhere, _sum: { estimatedCost: true } }),
    prisma.siteVisit.count({ where: periodWhere }),
    prisma.supportTicket.count({ where: periodWhere }),
    prisma.supportTicket.count({ where: { resolvedAt: { gte: visitStart, lte: visitEnd } } }),
    prisma.contactMessage.count({ where: periodWhere }),
    prisma.newsletterSubscriber.count({ where: periodWhere }),
    prisma.payment.groupBy({ by: ["currency"], where: { paidAt: { gte: visitStart, lte: visitEnd }, status: PaymentStatus.PAID }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.payment.count({ where: { ...periodWhere, status: PaymentStatus.FAILED } }),
    prisma.apiLog.count({ where: { ...periodWhere, statusCode: { gte: 400 } } }),
    prisma.webhookEvent.count({ where: { ...periodWhere, status: { in: ["FAILED", "ERROR", "RETRY_REQUIRED"] } } }),
    prisma.knowledgeDocument.count({ where: { status: DocumentStatus.READY } }),
    prisma.publicPublication.count({ where: { published: true } }),
    prisma.publicPublication.count({ where: { published: false } }),
    prisma.user.groupBy({ by: ["role"], where: periodWhere, _count: { _all: true } }),
    prisma.supportTicket.groupBy({ by: ["status"], where: periodWhere, _count: { _all: true } }),
    prisma.payment.groupBy({ by: ["status"], where: periodWhere, _count: { _all: true } }),
    prisma.$queryRaw<RawModelRow[]>`SELECT "model", COUNT(*)::int AS count, COALESCE(SUM("totalTokens"), 0)::int AS tokens FROM "UsageLog" WHERE "createdAt" >= ${visitStart} AND "createdAt" <= ${visitEnd} GROUP BY "model" ORDER BY tokens DESC LIMIT 5`,
    prisma.organization.count({ where: { organizationType: "CLIENT", status: "ACTIVE", deletedAt: null } }),
    prisma.organization.count({ where: { organizationType: "CLIENT", deletedAt: null } }),
    currentSubscriptions({ page: 1, pageSize: 1, date: now }),
    prisma.platformIncident.count({ where: { status: { notIn: ["RESOLVED","CLOSED"] } } }),
    prisma.supportTicket.count({ where: { status: { in: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS] } } }),
    prisma.supportTicket.count({ where: { priority: TicketPriority.URGENT, status: { in: [TicketStatus.OPEN, TicketStatus.IN_PROGRESS] } } }),
    prisma.enterpriseModule.count({ where: { isEnabled: true, organization: { organizationType: "CLIENT", deletedAt: null } } }),
    prisma.platformIncident.findMany({ where: { status: { notIn: ["RESOLVED", "CLOSED"] } }, orderBy: [{ severity: "desc" }, { startedAt: "desc" }], take: 8 }),
    prisma.apiLog.findMany({ where: { statusCode: { gte: 500 } }, orderBy: { createdAt: "desc" }, select: { id: true, method: true, path: true, statusCode: true, createdAt: true }, take: 5 }),
    prisma.webhookEvent.findMany({ where: { status: { in: ["FAILED", "ERROR", "RETRY_REQUIRED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, provider: true, eventType: true, status: true, lastError: true, createdAt: true }, take: 5 }),
    // The same lines as the log of the Console: nothing of what a client does in its own space.
    prisma.auditLog.findMany({ where: dtscAuditRows(auditTopicActions("accounts")), orderBy: { createdAt: "desc" }, select: { id: true, action: true, result: true, createdAt: true, user: { select: { name: true } } }, take: 6 }),
    prisma.auditLog.findMany({ where: { ...dtscAuditRows(auditTopicActions("signin")), result: { not: "SUCCESS" } }, orderBy: { createdAt: "desc" }, select: { id: true, action: true, result: true, createdAt: true, user: { select: { name: true } } }, take: 6 }),
    getConsoleAiAlertSnapshot({ from: new Date(now.getTime() - 86_400_000), to: now }).then(({ alerts }) => alerts.filter((alert) => alert.state === "TRIGGERED").length),
    prisma.supportTicket.findMany({ where: { resolvedAt: { not: null } }, select: { createdAt: true, resolvedAt: true }, orderBy: { resolvedAt: "desc" }, take: 1000 }),
    // The list behind this count shows modules, so it counts modules.
    prisma.commercialMaturityEvidence.groupBy({ by: ["moduleType", "moduleCode"], where: { ownerValidated: false } }).then((modules) => modules.length),
    countContactMessagesToHandle(),
    prisma.contactMessage.groupBy({ by: ["emailStatus"], where: { ...periodWhere, emailStatus: { in: ["SENT", "FAILED"] } }, _count: { _all: true } }),
  ]);

  const { active: activeSubscriptions, trial: trialSubscriptions, expiring: expiringSubscriptions, attention: pastDueSubscriptions } = subscriptions;
  const resolutionHours = averageResolutionRows
    .map((ticket) => ticket.resolvedAt ? (ticket.resolvedAt.getTime() - ticket.createdAt.getTime()) / 3_600_000 : null)
    .filter((value): value is number => value !== null && value >= 0);
  const averageResolutionHours = resolutionHours.length ? Number((resolutionHours.reduce((sum, value) => sum + value, 0) / resolutionHours.length).toFixed(1)) : null;
  const totalTokens = totalTokenAggregate._sum.totalTokens || 0;
  const periodTokens = periodTokenAggregate._sum.totalTokens || 0;
  const aiCost = Number(periodAiCostAggregate._sum.estimatedCost || 0);
  const revenuesByCurrency = paidPaymentsInPeriod.map((row) => ({ currency: row.currency, amount: Number(row._sum.amount || 0), count: row._count._all }));
  const usdRevenue = revenuesByCurrency.find((row) => row.currency === "USD")?.amount || 0;
  const paidPaymentCount = revenuesByCurrency.reduce((sum, row) => sum + row.count, 0);

  const metric = (data: Omit<ConsoleMetric, "period" | "freshness">): ConsoleMetric => ({ ...data, period: ["API_ERRORS","VALIDATED_REVENUE","AI_USAGE"].includes(data.code) ? periodLabel : tr("À ce jour"), freshness });
  const metrics: ConsoleMetric[] = [
    metric({ code: "ACTIVE_CLIENT_ORGANIZATIONS", label: tr("Entreprises clientes actives"), value: activeClientOrganizations, helper: tr("{0} entreprise(s) cliente(s) enregistrée(s).", [clientOrganizations]), icon: "organizations", source: tr("Entreprises"), definition: "Organisation CLIENT, ACTIVE et non supprimée.", unit: tr("organisations"), href: getConsoleSectionHref("organizations", { status: "ACTIVE" }) }),
    metric({ code: "ACTIVE_SUBSCRIPTIONS", label: tr("Abonnements actifs"), value: activeSubscriptions, helper: tr("{0} essai(s) actif(s).", [trialSubscriptions]), icon: "subscriptions", source: tr("Abonnements des entreprises"), definition: "Abonnement organisationnel ACTIVE non expiré.", unit: tr("abonnements"), href: getConsoleSectionHref("subscriptions", { status: "ACTIVE" }) }),
    metric({ code: "EXPIRING_SUBSCRIPTIONS", label: tr("Expirent bientôt"), value: expiringSubscriptions, helper: tr("Échéance dans les 30 prochains jours."), icon: "expiring", source: tr("Abonnements des entreprises"), definition: "Abonnement ACTIVE dont l’échéance est comprise entre maintenant et J+30.", unit: tr("abonnements"), href: getConsoleSectionHref("subscriptions", { status: "EXPIRING" }) }),
    metric({ code: "OPEN_TICKETS", label: tr("Tickets ouverts"), value: openTickets, helper: averageResolutionHours === null ? tr("Temps moyen indisponible.") : tr("{0} h de résolution moyenne.", [averageResolutionHours]), icon: "tickets", source: tr("Demandes de support"), definition: "Ticket OPEN ou IN_PROGRESS.", unit: tr("tickets"), href: getConsoleSectionHref("support", { open: "1" }) }),
    metric({ code: "URGENT_TICKETS", label: tr("Tickets urgents"), value: criticalTickets, helper: tr("Priorité urgente encore ouverte."), icon: "critical", source: tr("Demandes de support"), definition: "Ticket URGENT, OPEN ou IN_PROGRESS.", unit: tr("tickets"), href: getConsoleSectionHref("support", { priority: "URGENT", open: "1" }) }),
    metric({ code: "ACTIVE_USERS", label: tr("Utilisateurs actifs"), value: activeUserCount, helper: tr("{0} nouvelle(s) inscription(s) sur la période.", [usersInPeriod]), icon: "users", source: tr("Comptes utilisateurs"), definition: "Compte utilisateur au statut ACTIVE.", unit: tr("utilisateurs"), href: getConsoleSectionHref("users", { status: "ACTIVE" }) }),
    metric({ code: "ENABLED_MODULES", label: tr("Modules activés"), value: enabledModules, helper: tr("Modules entreprise actifs chez les clients."), icon: "modules", source: tr("Modules des entreprises"), definition: "Module entreprise activé pour une organisation CLIENT non supprimée.", unit: tr("modules"), href: getConsoleSectionHref("organizations", { modules: "enabled" }) }),
    metric({ code: "API_ERRORS", label: tr("Erreurs API"), value: apiErrorsInPeriod, helper: tr("{0} webhook(s) en échec sur la période.", [webhookFailures]), icon: "platform", source: tr("Journaux techniques"), definition: "Réponse HTTP ≥ 400 et webhook au statut d’échec.", unit: tr("événements"), href: getConsoleSectionHref("security-audit", { source: tr("API"), result: "ERROR", ...interval }) }),
    metric({ code: "VALIDATED_REVENUE", label: tr("Encaissements confirmés"), value: revenuesByCurrency.length ? revenuesByCurrency.map((row) => `${row.amount.toFixed(2)} ${row.currency}`).join(" · ") : "0.00 USD", helper: tr("{0} règlement(s) confirmé(s), par devise.", [paidPaymentCount]), icon: "subscriptions", source: tr("Paiements"), definition: "Paiements PAID par date de règlement effectif et devise, sans conversion implicite.", unit: tr("par devise"), href: getConsoleSectionHref("subscriptions", { paymentStatus: "PAID", ...interval }) }),
    metric({ code: "AI_USAGE", label: tr("Quota IA consommé"), value: periodTokens, helper: tr("{0} USD de coût estimé.", [aiCost.toFixed(4)]), icon: "platform", source: tr("Consommation IA"), definition: "Somme des tokens et du coût estimé sur la période.", unit: tr("tokens"), href: getConsoleSectionHref("overview", { period: selectedPeriod }) }),
  ];

  const actionQueue = ([
    { id: "site-messages", source: tr("Site public"), priority: "HIGH", title: tr("Messages du site à traiter"), detail: tr("Demandes de la page Contact qui attendent une réponse."), count: siteMessagesToHandle, href: getConsoleSectionHref("site-messages"), capability: "CONSOLE_USERS_MANAGE", dueAt: null },
    { id: "past-due", source: tr("Abonnements des entreprises"), priority: "HIGH", title: tr("Abonnements à traiter"), detail: tr("Retards, paiements en attente ou suspensions."), count: pastDueSubscriptions, href: getConsoleSectionHref("subscriptions", { status: "ATTENTION" }), capability: "CONSOLE_SUBSCRIPTIONS_MANAGE", dueAt: null },
    { id: "failed-payments", source: tr("Paiements"), priority: "HIGH", title: tr("Paiements échoués"), detail: tr("Paiements refusés sur la période sélectionnée."), count: failedPayments, href: getConsoleSectionHref("subscriptions", { paymentStatus: "FAILED", ...interval }), capability: "CONSOLE_SUBSCRIPTIONS_MANAGE", dueAt: null },
    { id: "urgent-tickets", source: tr("Demandes de support"), priority: "CRITICAL", title: tr("Tickets urgents"), detail: tr("Tickets urgents encore ouverts."), count: criticalTickets, href: getConsoleSectionHref("support", { priority: "URGENT", open: "1" }), capability: "CONSOLE_SUPPORT_MANAGE", dueAt: null },
    { id: "webhooks", source: tr("Notifications des services externes"), priority: "HIGH", title: tr("Webhooks en échec"), detail: tr("Événements à examiner ou à relancer."), count: webhookFailures, href: getConsoleSectionHref("security-audit", { source: "WEBHOOK", result: "FAILED", ...interval }), capability: "CONSOLE_WEBHOOK_RETRY", dueAt: null },
    { id: "incidents", source: tr("Incidents de la plateforme"), priority: "CRITICAL", title: tr("Incidents ouverts"), detail: tr("Incidents de la plateforme non résolus."), count: incidentCount, href: getConsoleSectionHref("security-audit", { incidents: "open", focus: "security-incidents" }), capability: "CONSOLE_SECURITY_MANAGE", dueAt: null },
    { id: "ai-alerts", source: tr("Assistant IA"), priority: "HIGH", title: tr("Alertes de l’IA"), detail: tr("Seuil atteint ces dernières 24 heures."), count: aiAlerts, href: getConsoleSectionHref("ai-control-center", { focus: "ai-safety", period: "1" }), capability: "CONSOLE_AI_READ", dueAt: null },
    { id: "maturity", source: tr("Preuves de maturité"), priority: "MEDIUM", title: tr("Preuves de maturité en attente"), detail: tr("Preuves non validées ou recette non exécutée."), count: maturityEvidencePending, href: getConsoleSectionHref("module-maturity", { validation: "pending" }), capability: "CONSOLE_MODULE_MATURITY_MANAGE", dueAt: null },
  ] satisfies ConsoleActionItem[]).filter((item) => item.count > 0);

  const siteEmails = (status: string) => siteMessageEmails.find((row) => row.emailStatus === status)?._count._all ?? 0;
  const [emailsSent, emailsFailed] = [siteEmails("SENT"), siteEmails("FAILED")];
  const healthSignals: ConsoleHealthSignal[] = [
    { code: "APPLICATION", label: tr("Erreurs HTTP observées"), status: apiErrorsInPeriod > 0 ? "DEGRADED" : "UNKNOWN", source: tr("Journaux techniques"), detail: tr("{0} erreur(s) HTTP sur la période.", [apiErrorsInPeriod]), checkedAt: freshness },
    { code: "DATABASE", label: tr("Lecture des indicateurs"), status: "OPERATIONAL", source: tr("Indicateurs de la Console"), detail: tr("Les indicateurs de la Console ont répondu."), checkedAt: freshness },
    { code: "WEBHOOKS", label: tr("Webhooks"), status: webhookFailures > 0 ? "DEGRADED" : "OPERATIONAL", source: tr("Notifications des services externes"), detail: tr("{0} événement(s) en échec.", [webhookFailures]), checkedAt: freshness },
    { code: "PAYMENTS", label: tr("Paiements"), status: failedPayments > 0 ? "DEGRADED" : "OPERATIONAL", source: tr("Paiements"), detail: tr("{0} paiement(s) échoué(s) sur la période.", [failedPayments]), checkedAt: freshness },
    { code: "AI", label: tr("Fournisseurs IA"), status: apiErrorsInPeriod > 0 && periodTokens === 0 ? "UNKNOWN" : "OPERATIONAL", source: tr("Consommation IA et journaux techniques"), detail: tr("{0} token(s) consommé(s).", [periodTokens]), checkedAt: freshness },
    { code: "EMAIL", label: tr("E-mails"), status: emailsFailed ? "DEGRADED" : emailsSent ? "OPERATIONAL" : "UNKNOWN", source: tr("Messages du site"), detail: emailsSent || emailsFailed ? tr("{0} e-mail(s) du site partis, {1} non partis sur la période.", [emailsSent, emailsFailed]) : tr("Aucun e-mail envoyé par le site sur la période."), checkedAt: freshness },
    { code: "PUSH", label: tr("Web Push"), status: "UNKNOWN", source: tr("Aucune mesure du fournisseur"), detail: tr("Aucun état affiché sans mesure réelle."), checkedAt: freshness },
    { code: "CALLS", label: tr("Appels audio/vidéo"), status: "UNKNOWN", source: tr("Aucune mesure du fournisseur"), detail: tr("État inconnu sans mesure du fournisseur."), checkedAt: freshness },
  ];

  const event = (row: { id: string; action: string; result: string; createdAt: Date; user: { name: string } | null }) => ({ id: row.id, title: auditLabel(row.action, language) ?? "—", detail: row.user?.name ?? tr("Action système"), severity: row.result, createdAt: row.createdAt.toISOString() });
  const incidentEvents = [
    ...persistedIncidents.map((event) => ({ id: event.id, title: event.title, detail: `${event.service} · ${formatEnumLabelForLocale(event.status, language)}`, severity: event.severity, createdAt: event.startedAt.toISOString() })),
    ...recentApiIncidents.map((event) => ({ id: event.id, title: requestLabel(event.path, event.statusCode, language), detail: tr("Demandes techniques"), severity: "CRITICAL", createdAt: event.createdAt.toISOString() })),
    ...recentWebhookIncidents.map((event) => ({ id: event.id, title: webhookLabel(event.provider, event.eventType, language), detail: formatEnumLabelForLocale(event.status, language), severity: "ERROR", createdAt: event.createdAt.toISOString() })),
  ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, 10);

  return {
    visitPoints: buildMetricPoints({ rows: visitRows, selectedDate, selectedPeriod }),
    visitTotal,
    overviewMetrics: {
      totals: { users: userCount, activeUsers: activeUserCount, conversations: conversationCount, messages: messageCount, tokens: totalTokens },
      period: {
        users: usersInPeriod, conversations: conversationsInPeriod, messages: messagesInPeriod, tokens: periodTokens, tickets: ticketsInPeriod,
        resolvedTickets: resolvedTicketsInPeriod, visits: visitTotal, contacts: contactsInPeriod, subscribers: subscribersInPeriod,
        payments: paidPaymentCount, revenue: usdRevenue, revenuesByCurrency, apiErrors: apiErrorsInPeriod, readyDocuments,
        publishedPublications: publishedPublicationsCount, draftPublications: draftPublicationsCount,
      },
      series: {
        visits: buildMetricPoints({ rows: visitRows, selectedDate, selectedPeriod }).map((point) => ({ label: point.label, value: point.count })),
        messages: buildMetricPoints({ rows: messageRows, selectedDate, selectedPeriod }).map((point) => ({ label: point.label, value: point.count })),
        tokens: buildMetricPoints({ rows: tokenRows, selectedDate, selectedPeriod }).map((point) => ({ label: point.label, value: point.count })),
      },
      breakdowns: {
        roles: roleBreakdown.map((item) => ({ label: item.role, value: item._count._all })),
        tickets: ticketBreakdown.map((item) => ({ label: item.status, value: item._count._all })),
        payments: paymentBreakdown.map((item) => ({ label: item.status, value: item._count._all })),
      },
      topModels: topModels.map((item) => ({ model: item.model, count: Number(item.count), tokens: Number(item.tokens) })),
    },
    consoleSaasOverview: {
      metrics,
      actionQueue,
      healthSignals,
      incidents: incidentEvents,
      sensitiveAudits: sensitiveAudits.map(event),
      securityEvents: securityEvents.map(event),
      freshness,
    },
  };
}
