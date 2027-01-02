export type ContextualGuideStep = {
  title: string;
  description: string;
  actions?: string[];
  cautions?: string[];
};

export type ContextualUserGuide = {
  code: string;
  title: string;
  summary: string;
  audience: string;
  updatedAt: string;
  capabilities: string[];
  steps: ContextualGuideStep[];
  limitations?: string[];
};

export const ITERATION04_USER_GUIDES = {
  CALENDAR: {
    code: "CALENDAR",
    title: "Guide du calendrier interne",
    summary: "Organiser son agenda, consulter les disponibilités, inviter des participants, traiter les conflits et suivre les événements dont on est responsable ou participant accepté.",
    audience: "Collaborateurs DTSC et membres actifs des entreprises clientes",
    updatedAt: "2026-08-04",
    capabilities: [
      "Vue personnelle des événements créés, dirigés ou acceptés",
      "Vue d'équipe autorisée selon les responsabilités",
      "Filtres de disponibilités par période, date précise, département et collaborateur",
      "Détection des conflits du responsable et de chaque participant invité",
      "Invitation avec acceptation ou refus avant synchronisation dans le calendrier du participant",
      "CRUD des événements dont l'utilisateur est le créateur responsable",
      "Checklists calculant automatiquement la progression",
      "Commentaires, mentions et historique des dates de création et de modification",
      "Réservation de ressources et suggestions locales de créneaux",
      "Synchronisation externe bloquée proprement tant que la configuration n'est pas disponible",
    ],
    steps: [
      {
        title: "Explorer les disponibilités",
        description: "Ouvrez l'aperçu des disponibilités puis utilisez le rail de période et le rail des départements.",
        actions: [
          "Choisir Aujourd'hui, Cette semaine, Ce mois, Cette année ou Date précise",
          "Sélectionner un département ou Tous les départements",
          "Passer de la vue liste à la synthèse par collaborateur ou par statut",
          "Vérifier les créneaux, exceptions, absences, télétravail et chevauchements",
        ],
      },
      {
        title: "Créer un événement",
        description: "Le créateur reste toujours responsable. Les autres collaborateurs sont ajoutés comme participants invités.",
        actions: [
          "Renseigner le titre, le type, la période, le lieu et la priorité",
          "Sélectionner les participants à inviter",
          "Ajouter une checklist de choses à réaliser",
          "Examiner les conflits détectés avant d'enregistrer",
        ],
        cautions: ["Il n'est pas possible d'imposer un autre collaborateur comme responsable de l'événement."],
      },
      {
        title: "Répondre à une invitation",
        description: "Une invitation en attente ne s'ajoute pas encore au calendrier personnel du participant.",
        actions: [
          "Ouvrir la section Invitations",
          "Consulter les horaires et les conflits éventuels",
          "Accepter pour synchroniser l'événement dans son calendrier",
          "Refuser sans modifier le calendrier du créateur",
        ],
      },
      {
        title: "Modifier ou annuler",
        description: "Seul le créateur responsable peut modifier ou annuler l'événement.",
        actions: [
          "Ouvrir les détails",
          "Modifier les informations, les participants ou la checklist",
          "Contrôler la date de création et la date de dernière modification",
          "Annuler avec confirmation lorsque l'événement ne doit plus avoir lieu",
        ],
      },
    ],
    limitations: [
      "Les fournisseurs de calendriers externes exigent des variables d'environnement et des consentements OAuth. Le bouton reste désactivé avec une explication tant que ces éléments ne sont pas configurés.",
      "Les suggestions automatiques utilisent d'abord les disponibilités internes. Les moteurs externes ne sont pas appelés sans configuration valide.",
    ],
  },
  DTSC_ACTIVITIES: {
    code: "DTSC_ACTIVITIES",
    title: "Guide Activités DTSC",
    summary: "Consulter, exécuter et commenter les tâches, opérations, demandes, réunions, rapports et prestations qui concernent le collaborateur connecté.",
    audience: "Collaborateurs internes DTSC",
    updatedAt: "2026-12-20",
    capabilities: [
      "Ma journée, Mes tâches, agenda, demandes, validations, prestations et pilotage",
      "Prestations hebdomadaires regroupées par mode de travail et historique par statut",
      "Colonnes Kanban filtrables par statut, priorité, entité ou progression",
      "Changement de statut idempotent réservé aux personnes impliquées ou autorisées",
      "Synchronisation avec les mêmes objets canoniques dans Administration DTSC",
      "Checklists calculant automatiquement la progression",
      "Commentaires CRUD, réponses et mentions cliquables",
      "CRUD des événements créés par le collaborateur",
      "Historique des prestations ouvrable en détail",
      "Soumission d'une période passée uniquement avec permission individuelle explicite",
      "Affichage des dates de création et de dernière modification",
    ],
    steps: [
      {
        title: "Trouver une activité",
        description: "Dans Mes tâches, filtrez puis passez de la liste au Kanban. Ouvrez le compteur pour parcourir toute la colonne.",
        actions: [
          "Filtrer par texte, statut, responsable ou période",
          "Ouvrir une carte pour afficher son détail complet",
          "Choisir les colonnes du Kanban selon le statut, la priorité, le type ou la progression",
          "Consulter les prestations de la semaine par mode de travail et l’historique par statut",
        ],
      },
      {
        title: "Faire avancer une opération",
        description: "Le serveur vérifie que vous êtes le destinataire ou le responsable avant toute transition.",
        actions: [
          "Cocher les éléments réellement accomplis dans la checklist",
          "Laisser le système recalculer la progression",
          "Ajouter un commentaire ou signaler un blocage",
          "Changer le statut uniquement lorsqu'une transition est autorisée",
          "Vérifier la même évolution dans le bloc Administration DTSC correspondant",
          "Rejouer une action sans créer un doublon grâce à l’idempotence serveur",
        ],
      },
      {
        title: "Mentionner un collaborateur",
        description: "Tapez @ puis choisissez une personne autorisée dans le contexte de l'activité.",
        actions: [
          "Cliquer sur la mention pour ouvrir les actions professionnelles",
          "Afficher le profil professionnel",
          "Ouvrir ou démarrer une conversation",
          "Consulter le calendrier autorisé ou préparer une invitation à un événement",
        ],
      },
      {
        title: "Consulter les prestations",
        description: "Chaque ligne historique est ouvrable et affiche les entrées, les commentaires de validation, les révisions et les durées.",
        actions: [
          "Ouvrir une semaine passée",
          "Contrôler les prestations déclarées et validées",
          "Soumettre une semaine passée seulement si la permission nominative est active",
        ],
      },
    ],
  },
  ENTERPRISE_ACTIVITIES: {
    code: "ENTERPRISE_ACTIVITIES",
    title: "Guide Activités entreprise",
    summary: "Gérer les activités opérationnelles de l'entreprise active sans sortir de son périmètre multi-tenant.",
    audience: "Membres actifs d'une entreprise cliente",
    updatedAt: "2026-08-04",
    capabilities: [
      "Tâches et opérations tenant-scoped",
      "Vues Liste et Kanban",
      "Progression calculée depuis les checklists et sous-tâches",
      "Commentaires et mentions professionnelles",
      "Transitions réservées au responsable, au destinataire ou au rôle explicitement autorisé",
      "Deep links vers l'objet précis après contrôle d'accès",
    ],
    steps: [
      {
        title: "Choisir le contexte",
        description: "Vérifiez toujours le nom de l'entreprise affiché dans l'en-tête avant de créer ou modifier une activité.",
      },
      {
        title: "Créer et assigner",
        description: "Créez l'activité, choisissez un responsable actif de la même entreprise et ajoutez une checklist mesurable.",
      },
      {
        title: "Exécuter et commenter",
        description: "Le responsable coche les éléments réalisés, répond aux commentaires et demande une validation lorsque le processus l'exige.",
      },
    ],
  },
  TASKS_OPERATIONS: {
    code: "TASKS_OPERATIONS",
    title: "Guide Tâches et opérations",
    summary: "Créer une tâche, la confier, suivre ce qui est en retard ou bloqué, et la terminer.",
    audience: "Collaborateurs et responsables opérationnels autorisés",
    updatedAt: "2027-01-01",
    capabilities: [
      "Mes tâches, celles de l’équipe et ce que les projets attendent de vous",
      "En retard, aujourd’hui et bloquées en un geste",
      "Liste, ou tableau à glisser sur ordinateur",
      "Points à cocher, blocages et tâches à attendre",
      "Historique avec les anciennes valeurs",
      "Rappel avant l’échéance, puis le lendemain",
    ],
    steps: [
      { title: "Créer", description: "Donnez un titre qui commence par un verbe, une personne et une échéance. Cette personne est prévenue." },
      { title: "Avancer", description: "Démarrez la tâche et cochez les points faits. Si quelque chose vous arrête, signalez le blocage et la personne qui peut le résoudre." },
      { title: "Terminer", description: "Une tâche se termine quand ses points sont cochés, ses blocages résolus et les tâches attendues finies. Elle peut être rouverte." },
    ],
  },
  INTERNAL_REQUESTS: {
    code: "INTERNAL_REQUESTS",
    title: "Guide Demandes internes",
    summary: "Envoyer une demande, y répondre et garder ce qui a été dit et fait.",
    audience: "Demandeurs, destinataires et responsables autorisés",
    updatedAt: "2027-01-01",
    capabilities: [
      "À traiter, mes demandes et toutes les demandes",
      "Envoi direct, ou brouillon visible de son auteur seulement",
      "Questions et réponses dans la fiche",
      "Tâche ou validation créée depuis la demande",
      "Rappel quand une demande reste sans réponse",
    ],
    steps: [
      { title: "Envoyer", description: "Décrivez ce que vous demandez. Sans destinataire, le responsable du département ou les administrateurs sont prévenus." },
      { title: "Traiter", description: "Prenez la demande en charge. Demandez une précision si besoin : le demandeur répond dans la fiche." },
      { title: "Répondre", description: "Marquez la demande comme traitée en disant ce qui a été fait. Elle peut être rouverte." },
    ],
  },
  VALIDATIONS: {
    code: "VALIDATIONS",
    title: "Guide Validations",
    summary: "Voir ce qui attend votre décision, avec le montant et le demandeur, puis décider sur la version envoyée.",
    audience: "Demandeurs, validateurs et administrateurs autorisés",
    updatedAt: "2027-01-01",
    capabilities: [
      "À décider, à corriger, mes demandes et décisions prises",
      "Argent, personnel, stock et travail en un geste",
      "Montant, demandeur, ancienneté et budget restant",
      "Version envoyée figée à l’ouverture",
      "Approuver, refuser, demander une correction ou confier la décision",
      "Rappel quand une décision attend",
    ],
    steps: [
      { title: "Ouvrir", description: "La plus ancienne demande est en premier. Sa fiche montre ce qui est soumis et ce qui aide à décider." },
      { title: "Décider", description: "Approuvez, ou dites pourquoi vous refusez. Certaines décisions s’ouvrent dans leur module, avec tous leurs éléments." },
      { title: "Corriger", description: "Une demande à corriger revient à son auteur, qui la modifie puis la renvoie au même validateur." },
    ],
  },
  MEETINGS: {
    code: "MEETINGS",
    title: "Guide Réunions",
    summary: "Préparer l'ordre du jour, inviter les participants, publier le compte rendu et transformer les décisions en tâches.",
    audience: "Organisateurs, participants et responsables de compte rendu",
    updatedAt: "2026-08-04",
    capabilities: [
      "Ordre du jour persistant",
      "Invitations et participation contrôlée",
      "Appels audio et vidéo selon les capacités disponibles",
      "Versions de compte rendu",
      "Décisions et tâches de suivi liées",
    ],
    steps: [
      { title: "Préparer", description: "Renseignez l'ordre du jour, les participants et les objectifs de la réunion." },
      { title: "Tenir", description: "Utilisez les commentaires ou l'appel configuré et consignez les décisions." },
      { title: "Publier", description: "Publiez une version du compte rendu et créez les tâches de suivi nécessaires." },
    ],
  },
  WORKFLOWS: {
    code: "WORKFLOWS",
    title: "Guide Workflows",
    summary: "Un workflow fait les suites tout seul : demander une décision, prévenir, créer une tâche, attendre une date.",
    audience: "Collaborateurs qui suivent, lancent ou préparent des workflows",
    updatedAt: "2027-01-01",
    capabilities: [
      "Passages arrêtés en premier, avec leur cause et quoi faire",
      "Reprise à l’étape arrêtée, sans refaire ce qui est fait",
      "Étapes lues et modifiées comme des phrases, aussi sur téléphone",
      "Version publiée qui travaille tant que la suivante se prépare",
      "Notification aux personnes qui peuvent relancer",
    ],
    steps: [
      { title: "Corriger un arrêt", description: "Dans « À corriger », ouvrez le passage, lisez sa cause, corrigez-la, puis touchez « Relancer »." },
      { title: "Lancer à la main", description: "Ouvrez un workflow actif, touchez « Lancer », puis choisissez la fiche." },
      { title: "Préparer", description: "« Nouveau workflow » crée un brouillon depuis un modèle ou de zéro. Ajoutez, modifiez ou retirez une étape : chaque changement est gardé aussitôt." },
      { title: "Publier", description: "« Vérifier et publier » relit la version qui va travailler et montre ce qui manque." },
    ],
  },
  DOCUMENTS: {
    code: "DOCUMENTS",
    title: "Guide Documents",
    summary: "Téléverser, versionner, prévisualiser, relier et partager des documents privés selon les permissions de l'entreprise.",
    audience: "Utilisateurs autorisés du module Documents",
    updatedAt: "2026-08-04",
    capabilities: [
      "Upload privé avec validation MIME et taille",
      "Versions et historique",
      "Liens vers plusieurs objets sans dupliquer le fichier",
      "Téléchargements audités",
      "Indexation avancée et comparaison visuelle désactivées proprement sans configuration",
    ],
    steps: [
      { title: "Téléverser", description: "Choisissez un fichier autorisé, un titre lisible et la confidentialité appropriée." },
      { title: "Versionner", description: "Ajoutez une nouvelle version plutôt que de remplacer silencieusement l'historique." },
      { title: "Relier", description: "Associez le document aux tâches, demandes, validations ou réunions concernées." },
      { title: "Comparer", description: "La comparaison visuelle n'est disponible que si le fournisseur et le stockage nécessaires sont configurés." },
    ],
  },
  ADMIN_RBAC: {
    code: "ADMIN_RBAC",
    title: "Guide Permissions individuelles DTSC",
    summary: "Donner, ou refuser, un acte précis à un collègue sans changer son rôle ni son poste.",
    audience: "Administrateurs DTSC",
    updatedAt: "2026-08-04",
    capabilities: [
      "Ouvrir une rubrique, ou autoriser un acte précis",
      "Refuser un droit que le rôle ou le poste ouvre",
      "Motif obligatoire, date de fin conseillée",
      "Retrait immédiat, avec son motif dans le journal",
      "Origine de chaque droit visible dans la fiche du compte",
    ],
    steps: [
      { title: "Ouvrir « Droits d’accès », « Permissions individuelles »", description: "Touchez « Donner une permission ». Le collègue a un dossier RH et un compte actifs." },
      { title: "Choisir la permission", description: "Pour une rubrique de l’équipe DTSC, « Consulter » ouvre la lecture et « Gérer » ajoute les modifications. Ailleurs, « Gérer » se donne avec « Consulter »." },
      { title: "Justifier et limiter", description: "Écrivez le motif et, pour un remplacement, la date de fin." },
      { title: "Vérifier, puis retirer", description: "La fiche du compte montre ce que la personne ouvre et pourquoi. Retirez la permission dès qu’elle ne sert plus." },
    ],
  },
} satisfies Record<string, ContextualUserGuide>;

export type Iteration04GuideCode = keyof typeof ITERATION04_USER_GUIDES;

export function getIteration04UserGuide(code: string | null | undefined) {
  if (!code) return null;
  return ITERATION04_USER_GUIDES[code as Iteration04GuideCode] || null;
}

export const ENTERPRISE_MODULE_GUIDE_MAP: Record<string, Iteration04GuideCode> = {
  TASKS_OPERATIONS: "TASKS_OPERATIONS",
  INTERNAL_REQUESTS: "INTERNAL_REQUESTS",
  VALIDATIONS: "VALIDATIONS",
  MEETINGS: "MEETINGS",
  WORKFLOWS: "WORKFLOWS",
  DOCUMENTS: "DOCUMENTS",
};
