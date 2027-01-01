import { DEPARTMENT_VIEWS } from "@/lib/console/registers/catalog";

/**
 * What the log of the Console shows, and how it says it. The table of the audit log also holds what every client company
 * does inside its own space: an action that is not named here stays in the log of that company, out of the screen, the
 * overview and the export. Naming an action gives it a sentence, so no technical code reaches the reader.
 */
export const AUDIT_TOPICS = {
  accounts: ["Comptes et droits", "Accounts and rights"],
  signin: ["Connexions et sécurité", "Sign-in and security"],
  clients: ["Clients et abonnements", "Clients and subscriptions"],
  team: ["Équipe DTSC", "DTSC team"],
  site: ["Messages, support et site", "Messages, support and site"],
  platform: ["Réglages, IA et exports", "Settings, AI and exports"],
} as const satisfies Record<string, readonly [string, string]>;
export type AuditTopic = keyof typeof AUDIT_TOPICS;

const LABELS: Record<AuditTopic, Record<string, readonly [string, string]>> = {
  accounts: {
    ADMIN_USER_CREATED: ["Compte créé", "Account created"],
    CONSOLE_USER_CREATE_REJECTED: ["Création de compte refusée", "Account creation refused"],
    CONSOLE_USER_ROLE_UPDATED: ["Rôle modifié", "Role changed"],
    CONSOLE_USER_ROLE_CHANGE_DENIED: ["Changement de rôle refusé", "Role change refused"],
    CONSOLE_USER_STATUS_UPDATED: ["État du compte modifié", "Account state changed"],
    CONSOLE_USER_STATUS_CHANGE_DENIED: ["Changement d’état refusé", "State change refused"],
    CONSOLE_USER_LIMITS_UPDATED: ["Limites de l’assistant modifiées", "Assistant limits changed"],
    ADMIN_ACCESS_UPDATED: ["Accès des rôles modifiés", "Role access changed"],
    DTSC_INDIVIDUAL_PERMISSION_GRANTED: ["Permission individuelle enregistrée", "Individual permission saved"],
    DTSC_INDIVIDUAL_PERMISSION_REVOKED: ["Permission individuelle retirée", "Individual permission removed"],
    CONSOLE_SECOND_APPROVAL_TURNED_ON: ["Second accord activé", "Second approval turned on"],
    CONSOLE_SECOND_APPROVAL_TURNED_OFF: ["Second accord désactivé", "Second approval turned off"],
    CONSOLE_APPROVAL_REQUESTED: ["Second accord demandé", "Second approval requested"],
    CONSOLE_APPROVAL_APPROVED: ["Second accord donné", "Second approval given"],
    CONSOLE_APPROVAL_REJECTED: ["Second accord refusé", "Second approval refused"],
    CONSOLE_APPROVAL_CANCELED: ["Demande de second accord retirée", "Second approval request withdrawn"],
    CONSOLE_APPROVAL_EXPIRED: ["Demande de second accord expirée", "Second approval request expired"],
    CONSOLE_APPROVAL_OBSOLETE: ["Demande de second accord dépassée", "Second approval request out of date"],
    CONSOLE_APPROVAL_DECISION_DENIED: ["Décision de second accord refusée", "Second approval decision denied"],
  },
  signin: {
    AUTH_STEPUP_COMPLETED: ["Identité confirmée", "Identity confirmed"],
    AUTH_STEPUP_REJECTED: ["Confirmation d’identité refusée", "Identity check refused"],
    AUTH_CRITICAL_MUTATION_STEPUP_DENIED: ["Action sensible bloquée : identité à confirmer", "Sensitive action blocked: identity to confirm"],
    AUTH_MFA_CHALLENGE_CREATED: ["Double authentification demandée", "Two-factor check requested"],
    AUTH_MFA_LOGIN_COMPLETED: ["Connexion avec double authentification", "Signed in with two-factor"],
    AUTH_MFA_CODE_REJECTED: ["Code de double authentification refusé", "Two-factor code refused"],
    AUTH_MFA_POLICY_CHANGE_DENIED: ["Changement de la règle de double authentification refusé", "Two-factor rule change refused"],
    AUTH_GLOBAL_MFA_POLICY_UPDATED: ["Règle de double authentification modifiée", "Two-factor rule changed"],
    AUTH_TOTP_ENROLL_STARTED: ["Application de double authentification en cours d’ajout", "Two-factor app being added"],
    AUTH_TOTP_ENABLED: ["Double authentification activée", "Two-factor turned on"],
    AUTH_TOTP_DISABLED: ["Double authentification désactivée", "Two-factor turned off"],
    AUTH_ADMIN_MFA_RECOVERY_REQUESTED: ["Récupération de compte demandée", "Account recovery requested"],
    AUTH_ADMIN_MFA_RECOVERY_APPROVED: ["Récupération de compte accordée", "Account recovery approved"],
    AUTH_ADMIN_MFA_RECOVERY_REJECTED: ["Récupération de compte refusée", "Account recovery refused"],
    AUTH_ADMIN_MFA_RECOVERY_DECISION_DENIED: ["Décision de récupération bloquée", "Recovery decision blocked"],
    AUTH_ADMIN_MFA_RECOVERY_ALERT_FAILED: ["Alerte de récupération non envoyée", "Recovery alert not sent"],
    AUTH_BROWSER_FIRST_SEEN: ["Première connexion depuis un appareil", "First sign-in from a device"],
    AUTH_BROWSER_TRUSTED: ["Appareil reconnu", "Device trusted"],
    AUTH_BROWSER_REVOKED: ["Appareil retiré", "Device removed"],
    AUTH_BROWSER_ALERT_DELIVERY_FAILED: ["Alerte de nouvel appareil non envoyée", "New device alert not sent"],
    AUTH_SESSION_REVOKED: ["Session fermée par la personne", "Session closed by the person"],
    AUTH_OTHER_SESSIONS_REVOKED: ["Autres sessions fermées par la personne", "Other sessions closed by the person"],
    AUTH_ADMIN_SESSION_REVOKED: ["Session fermée par DTSC", "Session closed by DTSC"],
    AUTH_ADMIN_REVOCATION_DENIED: ["Fermeture de session refusée", "Session closing refused"],
    PASSWORD_RESET_REQUESTED: ["Nouveau mot de passe demandé", "Password reset requested"],
    PASSWORD_RESET_COMPLETED: ["Mot de passe réinitialisé", "Password reset"],
    PASSWORD_RESET_EMAIL_NOT_DELIVERED: ["E-mail de mot de passe non envoyé", "Password e-mail not sent"],
    ACCOUNT_PASSWORD_UPDATED: ["Mot de passe changé", "Password changed"],
    ACCOUNT_SESSION_POLICY_UPDATE: ["Durée de connexion modifiée", "Session length changed"],
    SIGNUP_OTP_SENT: ["Code d’inscription envoyé", "Sign-up code sent"],
    SIGNUP_COMPLETED: ["Inscription terminée", "Sign-up completed"],
    SIGNUP_COMPLETED_WITH_OTP: ["Inscription terminée", "Sign-up completed"],
    ORGANIZATION_LOGIN_DENIED: ["Connexion à une entreprise refusée", "Sign-in to a company refused"],
    ORGANIZATION_CONTEXT_SWITCH_DENIED: ["Ouverture d’une entreprise refusée", "Opening a company refused"],
  },
  clients: {
    CLIENT_ORGANIZATION_CREATED: ["Entreprise créée", "Company created"],
    CLIENT_ORGANIZATION_UPDATED: ["Entreprise modifiée", "Company changed"],
    CLIENT_ORGANIZATION_STATUS_CHANGED: ["État de l’entreprise modifié", "Company state changed"],
    CLIENT_ORGANIZATION_SOFT_DELETED: ["Entreprise archivée", "Company archived"],
    CLIENT_ORGANIZATION_SECTOR_TEMPLATE_APPLIED: ["Modèle de secteur appliqué", "Sector template applied"],
    CLIENT_ORGANIZATION_ADMIN_INVITED: ["Administrateur de l’entreprise invité", "Company administrator invited"],
    CLIENT_ORGANIZATION_ADMIN_GRANTED: ["Administrateur de l’entreprise ajouté", "Company administrator added"],
    CLIENT_ORGANIZATION_ADMIN_REVOKED: ["Administrateur de l’entreprise retiré", "Company administrator removed"],
    CLIENT_ORGANIZATION_SUBSCRIPTION_UPDATED: ["Abonnement modifié", "Subscription changed"],
    ORGANIZATION_SUBSCRIPTION_CREATED: ["Abonnement créé", "Subscription created"],
    ORGANIZATION_SUBSCRIPTION_UPDATE: ["Abonnement modifié", "Subscription changed"],
    ORGANIZATION_SUBSCRIPTION_RENEWED: ["Abonnement renouvelé", "Subscription renewed"],
    ORGANIZATION_SUBSCRIPTION_ACTIVATE: ["Abonnement activé", "Subscription activated"],
    ORGANIZATION_SUBSCRIPTION_START_TRIAL: ["Essai démarré", "Trial started"],
    ORGANIZATION_SUBSCRIPTION_SUSPEND: ["Abonnement suspendu", "Subscription suspended"],
    ORGANIZATION_SUBSCRIPTION_MARK_PAST_DUE: ["Abonnement marqué en retard", "Subscription marked past due"],
    ORGANIZATION_SUBSCRIPTION_CANCEL: ["Abonnement résilié", "Subscription cancelled"],
    ORGANIZATION_SUBSCRIPTION_EXPIRE: ["Abonnement expiré", "Subscription expired"],
    ORGANIZATION_SUBSCRIPTION_CHECKOUT_CREATED: ["Paiement d’abonnement commencé", "Subscription payment started"],
    MANUAL_SUBSCRIPTION_PAYMENT_REQUESTED: ["Paiement manuel déclaré", "Manual payment declared"],
    MANUAL_SUBSCRIPTION_PAYMENT_APPROVED: ["Paiement manuel validé", "Manual payment approved"],
    MANUAL_SUBSCRIPTION_PAYMENT_REJECTED: ["Paiement manuel refusé", "Manual payment refused"],
    MANUAL_SUBSCRIPTION_PAYMENT_REJECTD: ["Paiement manuel refusé", "Manual payment refused"],
    SUBSCRIPTION_ACTIVATED_FREEMIUM: ["Offre gratuite activée", "Free offer activated"],
    SUBSCRIPTION_RENEWAL_REQUESTED: ["Renouvellement demandé", "Renewal requested"],
    DTSC_RETAIL_EXTENSION_ENABLED: ["Extension Commerce activée", "Retail extension turned on"],
    DTSC_RETAIL_EXTENSION_DISABLED: ["Extension Commerce désactivée", "Retail extension turned off"],
    DTSC_RETAIL_CLASSIFICATION_CHANGED: ["Type de commerce modifié", "Retail type changed"],
    MAISHAPAY_CHECKOUT_CREATED: ["Paiement en ligne commencé", "Online payment started"],
    MAISHAPAY_PAYMENT_CONFIRMED: ["Paiement en ligne confirmé", "Online payment confirmed"],
    MAISHAPAY_PAYMENT_CALLBACK_FAILED: ["Paiement en ligne non confirmé", "Online payment not confirmed"],
    BILLING_PLAN_UPDATED: ["Offre modifiée", "Offer changed"],
    CONSOLE_BILLING_RECONCILIATION_COMPLETED: ["Vérification des paiements terminée", "Payment check completed"],
    CONSOLE_BILLING_RECONCILIATION_FAILED: ["Vérification des paiements interrompue", "Payment check failed"],
  },
  team: {
    COO_MEETING_DECISION_CREATED: ["Décision de réunion ajoutée", "Meeting decision added"],
    COO_MEETING_MINUTES_PUBLISHED: ["Compte rendu de réunion publié", "Meeting minutes published"],
    CEO_OBJECTIVE_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un objectif modifié", "Objective state changed"],
    COO_TASK_STATUS_CHANGED: ["État d’une tâche modifié", "Task state changed"],
    COO_TASK_PLAN_CHANGED: ["Dates d’une tâche modifiées", "Task dates changed"],
    MEETING_CREATED_FROM_ACTIVITIES: ["Réunion proposée", "Meeting proposed"],
    LEGAL_CASE_CREATED_FROM_ACTIVITIES: ["Dossier juridique transmis", "Legal case sent"],
    LEGAL_CONTRACT_CREATED_FROM_ACTIVITIES: ["Contrat transmis", "Contract sent"],
    LEGAL_RISK_CREATED_FROM_ACTIVITIES: ["Risque juridique signalé", "Legal risk reported"],
    LEGAL_DISPUTE_CREATED_FROM_ACTIVITIES: ["Litige transmis", "Dispute sent"],
    LEGAL_REQUEST_CREATED_FROM_ACTIVITIES: ["Demande juridique transmise", "Legal request sent"],
    COLLAB_REQUEST_CREATED: ["Demande entre collègues créée", "Colleague request created"],
    COLLAB_REQUEST_UPDATED: ["Demande entre collègues modifiée", "Colleague request changed"],
    OPERATION_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une opération modifié", "Operation state changed"],
    DEPARTMENT_REQUEST_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une demande entre départements modifié", "Department request state changed"],
    BLOCKER_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un blocage modifié", "Blocker state changed"],
    MEETING_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une réunion modifié", "Meeting state changed"],
    CEO_SUPERVISION_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un suivi de la direction modifié", "Management follow-up state changed"],
    SCO_PURCHASE_REQUEST_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une demande d’achat modifié", "Purchase request state changed"],
    SCO_LOGISTICS_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une livraison modifié", "Delivery state changed"],
    MPO_PROJECT_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un projet modifié", "Project state changed"],
    MPO_RECORD_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un dossier de projet modifié", "Project record state changed"],
    CTO_PROJECT_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un projet technique modifié", "Technical project state changed"],
    CTO_RECORD_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’un dossier technique modifié", "Technical record state changed"],
    COLLAB_REQUEST_STATUS_CHANGED_FROM_ACTIVITIES: ["État d’une demande modifié", "Request state changed"],
    PAYROLL_DRAFT_CREATED: ["Paie préparée", "Payroll prepared"],
    PAYROLL_UPDATED: ["Paie modifiée", "Payroll changed"],
    PAYROLL_SUBMITTED: ["Paie soumise à validation", "Payroll submitted"],
    PAYROLL_RESUBMITTED: ["Paie soumise de nouveau", "Payroll submitted again"],
    PAYROLL_CHANGES_REQUESTED: ["Correction de paie demandée", "Payroll correction requested"],
    PAYROLL_APPROVED: ["Paie validée", "Payroll approved"],
    PAYROLL_REJECTED: ["Paie refusée", "Payroll refused"],
    PAYROLL_PAID: ["Paie versée", "Payroll paid"],
    PAYROLL_CANCELLED: ["Paie annulée", "Payroll cancelled"],
    PAYROLL_WORK_EVIDENCE_LINKED: ["Prestations rattachées à une paie", "Work linked to a payroll"],
    WORK_ENTRY_CREATED: ["Prestation saisie", "Work entry added"],
    WORK_ENTRY_UPDATED: ["Prestation modifiée", "Work entry changed"],
    WORK_ENTRY_DELETED: ["Prestation retirée", "Work entry removed"],
    WORK_SUBMISSION_CREATED: ["Semaine de prestations préparée", "Work week prepared"],
    WORK_SUBMISSION_SUBMITTED: ["Prestations soumises à validation", "Work submitted"],
    WORK_SUBMISSION_RESUBMITTED: ["Prestations soumises de nouveau", "Work submitted again"],
    WORK_SUBMISSION_CHANGES_REQUESTED: ["Correction de prestations demandée", "Work correction requested"],
    WORK_SUBMISSION_APPROVED: ["Prestations validées", "Work approved"],
    WORK_SUBMISSION_REJECTED: ["Prestations refusées", "Work refused"],
    WORK_AVAILABILITY_CREATED: ["Disponibilité ajoutée", "Availability added"],
    WORK_AVAILABILITY_UPDATED: ["Disponibilité modifiée", "Availability changed"],
    WORK_AVAILABILITY_DELETED: ["Disponibilité retirée", "Availability removed"],
    WORK_SCHEDULE_EXCEPTION_CREATED: ["Exception d’horaire ajoutée", "Schedule exception added"],
    WORK_SCHEDULE_EXCEPTION_UPDATED: ["Exception d’horaire modifiée", "Schedule exception changed"],
    WORK_SCHEDULE_EXCEPTION_DELETED: ["Exception d’horaire retirée", "Schedule exception removed"],
    OPERATIONAL_CHECKLIST_ITEM_CREATED: ["Étape ajoutée", "Step added"],
    OPERATIONAL_CHECKLIST_ITEM_UPDATED: ["Étape modifiée", "Step changed"],
    OPERATIONAL_CHECKLIST_ITEM_DELETED: ["Étape retirée", "Step removed"],
    OPERATIONAL_COMMENT_UPDATED: ["Commentaire modifié", "Comment changed"],
    OPERATIONAL_COMMENT_DELETED: ["Commentaire retiré", "Comment removed"],
    OPERATIONAL_SLA_POLICY_CREATED: ["Délai de traitement créé", "Response time created"],
    OPERATIONAL_SLA_POLICY_ARCHIVED: ["Délai de traitement archivé", "Response time archived"],
    OPERATIONAL_SLA_INSTANCE_BOUND: ["Délai appliqué à un dossier", "Response time applied to a record"],
    OPERATIONAL_SLA_EVALUATED: ["Délais vérifiés", "Response times checked"],
    OPERATION_FILE_UPLOADED: ["Pièce ajoutée à un dossier", "File added to a record"],
    ACTIVITY_FILE_UPLOADED: ["Pièce ajoutée à une activité", "File added to an activity"],
    ACTIVITY_FILE_DOWNLOADED: ["Pièce d’une activité téléchargée", "Activity file downloaded"],
  },
  site: {
    SUPPORT_TICKET_CREATED: ["Demande de support reçue", "Support request received"],
    PRIVATE_CHAT_TICKET_CREATED: ["Demande de support créée avec l’assistant", "Support request created with the assistant"],
    AI_TOOL_SUPPORT_TICKET_CREATED: ["Demande de support créée avec l’assistant", "Support request created with the assistant"],
    SUPPORT_TICKET_REOPENED: ["Demande de support rouverte", "Support request reopened"],
    SUPPORT_TICKET_PHOTO_ADDED: ["Photo ajoutée à une demande", "Photo added to a request"],
    CONSOLE_SUPPORT_TICKET_UPDATED: ["Demande de support modifiée", "Support request changed"],
    SUPPORT_NOTE_ADDED: ["Note interne ajoutée", "Internal note added"],
    SUPPORT_MESSAGE_UPDATED: ["Message de support modifié", "Support message changed"],
    SUPPORT_MESSAGE_DELETED: ["Message de support retiré", "Support message removed"],
    SUPPORT_RATED: ["Support évalué", "Support rated"],
    SITE_MESSAGE_HANDLED: ["Message du site traité", "Site message handled"],
    SITE_MESSAGE_REOPENED: ["Message du site rouvert", "Site message reopened"],
    SITE_MESSAGE_RESENT: ["E-mail d’un message renvoyé", "Message e-mail sent again"],
    CONSOLE_BROADCAST_QUEUED: ["Diffusion lancée", "Broadcast started"],
    CONSOLE_BROADCAST_RETRIED: ["Diffusion relancée", "Broadcast retried"],
    CONSOLE_NEWSLETTER_QUEUED: ["Newsletter lancée", "Newsletter started"],
    NEWSLETTER_SUBSCRIBER_UPDATED: ["Abonné à la newsletter modifié", "Newsletter subscriber changed"],
    NEWSLETTER_SUBSCRIBER_UPDATE: ["Abonné à la newsletter modifié", "Newsletter subscriber changed"],
    NEWSLETTER_SUBSCRIBER_CONVERT_EXISTING: ["Abonné à la newsletter relié à un compte", "Newsletter subscriber linked to an account"],
    NEWSLETTER_SUBSCRIBER_ARCHIVE: ["Abonné à la newsletter archivé", "Newsletter subscriber archived"],
    NEWSLETTER_SUBSCRIBER_UNSUBSCRIBE: ["Abonné à la newsletter désinscrit", "Newsletter subscriber unsubscribed"],
    PUBLIC_PUBLICATION_CREATED: ["Publication créée", "Publication created"],
    PUBLIC_PUBLICATION_UPDATED: ["Publication modifiée", "Publication changed"],
    PUBLIC_PUBLICATION_ARCHIVED: ["Publication archivée", "Publication archived"],
    PUBLIC_PUBLICATION_DELETED: ["Publication supprimée", "Publication deleted"],
    PUBLIC_PUBLICATION_RETURNED_TO_DRAFT: ["Publication remise en brouillon", "Publication back to draft"],
    PUBLIC_PUBLICATION_IMAGE_UPLOADED: ["Image de publication ajoutée", "Publication image added"],
    PUBLIC_PUBLICATION_VERSION_CREATED: ["Version de publication enregistrée", "Publication version saved"],
    PUBLIC_PUBLICATION_VERSION_RESTORED: ["Version de publication restaurée", "Publication version restored"],
    PROMOTIONAL_BANNER_CREATED: ["Bannière créée", "Banner created"],
    PROMOTIONAL_BANNER_UPDATED: ["Bannière modifiée", "Banner changed"],
    PROMOTIONAL_BANNER_ARCHIVED: ["Bannière archivée", "Banner archived"],
    CONSOLE_PUBLIC_SITE_UPDATED: ["Contenu du site modifié", "Site content changed"],
  },
  platform: {
    CONSOLE_SETTINGS_UPDATED: ["Réglages modifiés", "Settings changed"],
    ADMIN_SETTINGS_UPDATED: ["Réglages modifiés", "Settings changed"],
    CONSOLE_PUBLIC_IDENTITY_UPDATED: ["Identité de DTSC modifiée", "DTSC identity changed"],
    CONSOLE_PLATFORM_INCIDENT_CREATED: ["Incident ouvert", "Incident opened"],
    CONSOLE_PLATFORM_INCIDENT_UPDATED: ["Incident mis à jour", "Incident updated"],
    CONSOLE_WEBHOOK_RETRY_APPLIED: ["Notification externe relancée", "External notification retried"],
    CONSOLE_WEBHOOK_RETRY_REJECTED: ["Relance d’une notification refusée", "Notification retry refused"],
    AI_RUNTIME_POLICY_UPDATED: ["Politique de l’IA publiée", "AI policy published"],
    AI_ALERT_RULE_PUBLISHED: ["Alerte de l’IA réglée", "AI alert set"],
    AI_ALERT_RULE_DISABLED: ["Alerte de l’IA désactivée", "AI alert turned off"],
    MCP_SERVER_SUSPENDED: ["Connecteur de l’IA suspendu", "AI connector suspended"],
    MCP_SERVER_RESUMED: ["Connecteur de l’IA réactivé", "AI connector resumed"],
    // Partners and keys belong to DTSC (#1538). The consent of a company, PARTNER_API_GRANT_*, stays in its own log.
    PARTNER_API_PARTNER_CREATED: ["Partenaire créé", "Partner created"],
    PARTNER_API_PARTNER_SUSPENDED: ["Partenaire suspendu", "Partner suspended"],
    PARTNER_API_PARTNER_RESUMED: ["Partenaire réactivé", "Partner resumed"],
    PARTNER_API_KEY_ISSUED: ["Clé de partenaire créée", "Partner key created"],
    PARTNER_API_KEY_ROTATED: ["Clé de partenaire remplacée", "Partner key replaced"],
    PARTNER_API_KEY_REVOKED: ["Clé de partenaire retirée", "Partner key revoked"],
    COLLABORATION_VOICE_SETTINGS_UPDATED: ["Réglages des appels modifiés", "Call settings changed"],
    COMMERCIAL_MATURITY_TRANSITION_APPLIED: ["Maturité d’un module modifiée", "Module maturity changed"],
    NOTIFICATION_RETENTION_APPLIED: ["Anciennes notifications effacées", "Old notifications erased"],
    MAIL_CONTENT_ERASED: ["Contenu d’anciens e-mails effacé", "Old e-mail content erased"],
    CONSOLE_FEATURE_FLAG_CREATED: ["Fonctionnalité activable créée", "Feature switch created"],
    CONSOLE_FEATURE_FLAG_UPDATED: ["Fonctionnalité activable modifiée", "Feature switch changed"],
    CONSOLE_AUDIT_EXPORTED: ["Journal exporté", "Log exported"],
    CONSOLE_USERS_EXPORTED: ["Comptes exportés", "Accounts exported"],
    CONSOLE_ORGANIZATIONS_EXPORTED: ["Entreprises exportées", "Companies exported"],
    CONSOLE_PAYMENTS_EXPORTED: ["Paiements exportés", "Payments exported"],
  },
};

const REGISTER_PREFIX = { "hr-cfo": "HR_CFO", coo: "COO", sco: "SCO", mpo: "MPO", cto: "CTO", legal: "LA", ceo: "CEO" } as const;
const REGISTER_EVENTS = {
  CREATED: ["ajout", "added"], UPDATED: ["modification", "changed"], DELETED: ["suppression", "deleted"], ARCHIVED: ["archivage", "archived"],
  RESTORED: ["remise en service", "restored"], CANCELED: ["annulation", "cancelled"], EXITED: ["fin de collaboration", "left"],
} as const;
// Every register writes the same seven moves. Payroll had a register of its own before #1512.
for (const [section, views] of Object.entries(DEPARTMENT_VIEWS)) {
  const registers = [...views.filter((view) => view.register), ...(section === "hr-cfo" ? [{ id: "payrolls", label: ["Paie", "Payroll"] as const }] : [])];
  for (const view of registers) for (const [event, [fr, en]] of Object.entries(REGISTER_EVENTS)) {
    LABELS.team[`${REGISTER_PREFIX[section as keyof typeof REGISTER_PREFIX]}_${view.id.toUpperCase()}_${event}`] = [`${view.label[0]} : ${fr}`, `${view.label[1]}: ${en}`];
  }
}

const TOPIC_OF = new Map<string, AuditTopic>(Object.entries(LABELS).flatMap(([topic, actions]) => Object.keys(actions).map((action) => [action, topic as AuditTopic])));
export const AUDIT_ACTIONS: readonly string[] = [...TOPIC_OF.keys()];

/**
 * The rows that DTSC may read. A blocked sensitive action carries the same name everywhere: one that was blocked on a
 * payment or a payroll of a client company belongs to that company.
 */
export const dtscAuditRows = (actions: readonly string[] = AUDIT_ACTIONS) => ({ action: { in: [...actions] }, NOT: { entity: { startsWith: "Enterprise" } } });

export const isAuditTopic = (value: string | null | undefined): value is AuditTopic => Boolean(value && Object.prototype.hasOwnProperty.call(AUDIT_TOPICS, value));
export const auditTopicOf = (action: string) => TOPIC_OF.get(action) ?? null;
export const auditTopicActions = (topic: AuditTopic) => Object.keys(LABELS[topic]);

export function auditLabel(action: string, locale: "fr" | "en") {
  const topic = TOPIC_OF.get(action);
  return topic ? LABELS[topic][action][locale === "en" ? 1 : 0] : null;
}

/** The actions whose sentence contains the words searched, in the language of the reader. */
export function searchAuditActions(search: string, locale: "fr" | "en") {
  const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").replace(/’/g, "'").toLowerCase();
  const wanted = plain(search);
  return AUDIT_ACTIONS.filter((action) => plain(auditLabel(action, locale)!).includes(wanted));
}
