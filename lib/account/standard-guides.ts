export type StandardGuideSlug =
  | "dashboard"
  | "billing"
  | "company"
  | "profile"
  | "settings"
  | "notifications"
  | "invitations"
  | "company-relationships"
  | "collaborators"
  | "direct-conversations"
  | "group-conversations"
  | "calls"
  | "announcements"
  | "comments-reactions"
  | "collaboration-moderation";

export type StandardGuide = {
  slug: StandardGuideSlug;
  title: string;
  summary: string;
  sections: Array<{ title: string; steps: string[] }>;
};

export const STANDARD_PERSONAL_WORKSPACE_GUIDES: Record<StandardGuideSlug, StandardGuide> = {
  dashboard: {
    slug: "dashboard",
    title: "Guide du tableau de bord",
    summary: "Suivre vos indicateurs, traiter vos actions et personnaliser chaque espace autorisé.",
    sections: [
      { title: "Indicateurs et filtres", steps: ["Utilisez le sélecteur d’espace pour ouvrir votre compte personnel ou une organisation autorisée.", "Dans Indicateurs, choisissez une période. Filtres contient les dates et, lorsque ces choix sont proposés, la boutique, le département et l’entrepôt.", "Une valeur en couleur signale un retard, une rupture ou une échéance.", "Ouvrez le module depuis sa carte pour examiner le détail."] },
      { title: "Actions attendues", steps: ["Ouvrez la tâche, la demande ou la validation à traiter depuis la file de travail.", "La file affiche le total et les premières actions ; la suite s’ouvre à la demande.", "Les invitations, consentements et notifications du compte restent accessibles dans la même page."] },
      { title: "Disposition et favoris", steps: ["Épinglez les applications avec leur étoile.", "Dans Personnaliser, en bas de page, utilisez les flèches ou le glisser-déposer pour déplacer les cartes et choisissez les filtres par défaut.", "Enregistrez la configuration de l’espace actif."] },
    ],
  },
  billing: {
    slug: "billing",
    title: "Guide de l’Abonnement",
    summary: "Lire le plan actif, le statut, les périodes, les limites, les paiements et les factures SaaS.",
    sections: [
      { title: "Plan et statut", steps: ["Distinguez l’abonnement personnel de l’abonnement de l’organisation active.", "Un statut en attente, en retard, annulé ou expiré peut limiter certaines capacités.", "Les fonctionnalités affichées sont alignées sur les entitlements serveur."] },
      { title: "Factures SaaS", steps: ["Les factures de ce module concernent le service DTSC, jamais la comptabilité ERP d’une entreprise.", "Ouvrez ou téléchargez uniquement les documents réellement disponibles.", "Les références, montants, devises et statuts viennent des données de facturation."] },
      { title: "Changement de plan", steps: ["Une action de changement n’est affichée que si le fournisseur de paiement est configuré.", "Vérifiez le récapitulatif avant toute confirmation.", "En cas d’échec fournisseur, conservez la référence et contactez le support."] },
    ],
  },
  company: {
    slug: "company",
    title: "Guide Entreprise du compte",
    summary: "Retrouver vos entreprises, gérer vos relations et personnaliser votre espace privé.",
    sections: [
      { title: "Profil déclaré", steps: ["Renseignez l’entreprise associée à votre propre profil professionnel.", "Ces informations n’accordent aucun accès à une organisation cliente.", "Les documents du chatbot restent privés et limités par votre plan."] },
      { title: "Organisations rejointes", steps: ["Ouvrez la fiche depuis Mes entreprises. Choisissez Ouvrir l’espace si votre accès est actif.", "Le rôle proposé est propre à cette organisation.", "Vous ne pouvez pas modifier ses données administratives sans permission."] },
      { title: "Relations", steps: ["Dans À traiter, examinez les invitations et les demandes de consentement séparément.", "Une relation active n’accorde pas automatiquement un accès ERP, médical ou financier.", "La révocation conserve l’historique tout en retirant les capacités associées."] },
    ],
  },
  profile: {
    slug: "profile",
    title: "Guide du Profil",
    summary: "Gérer l’identité personnelle, la photo, la visibilité et les informations professionnelles.",
    sections: [
      { title: "Informations personnelles", steps: ["Mettez à jour votre nom, téléphone, fonction, localisation et biographie.", "L’adresse e-mail principale ne se modifie pas silencieusement depuis ce formulaire.", "Les champs privés ne sont pas publiés sans politique ou consentement explicite."] },
      { title: "Photo", steps: ["Choisissez une image PNG, JPG ou WebP.", "L’image est recadrée et compressée avant l’envoi.", "L’avatar mis à jour est réutilisé dans la navigation et les surfaces autorisées."] },
      { title: "Visibilité", steps: ["Le consentement public concerne uniquement les éléments clairement indiqués.", "Retirez le consentement pour empêcher les futurs affichages publics autorisés.", "Les informations sensibles restent privées par défaut."] },
    ],
  },
  settings: {
    slug: "settings",
    title: "Guide des Paramètres",
    summary: "Configurer la langue, le fuseau, l’apparence, les notifications, la session, les appels et la confidentialité.",
    sections: [
      { title: "Préférences", steps: ["Modifiez uniquement les options réellement supportées.", "Enregistrez puis rechargez la page pour vérifier la persistance.", "La langue et le fuseau influencent les textes, dates et heures applicables."] },
      { title: "Session", steps: ["Réglez la durée d’inactivité parmi les valeurs autorisées.", "La session signée est renouvelée dans la limite de sa durée absolue.", "La révocation multi-appareils n’est pas affichée tant qu’un registre serveur de sessions n’est pas disponible."] },
      { title: "Web Push", steps: ["Le navigateur, la configuration serveur et votre préférence doivent tous être compatibles.", "Une souscription est propre à un appareil et peut être retirée depuis celui-ci.", "Les notifications Push ne contiennent pas de données sensibles inutiles."] },
    ],
  },
  notifications: {
    slug: "notifications",
    title: "Guide des Notifications",
    summary: "Rechercher, filtrer, lire et ouvrir les objets précis liés aux événements du compte.",
    sections: [
      { title: "Recherche et pagination", steps: ["Utilisez la recherche serveur pour limiter l’historique chargé.", "Parcourez les pages sans charger toutes les notifications en mémoire.", "Les filtres portent sur toutes les notifications conservées. Le bouton Filtres contient les catégories et la période."] },
      { title: "Sélection et classement", steps: ["Touchez Sélectionner, choisissez des lignes, puis marquez-les comme lues ou archivez-les.", "Le menu « … » de la liste marque toute la page affichée comme lue.", "Vider les notifications se trouve dans ce menu et demande une confirmation.", "Une ancienne notification est effacée après la durée affichée sous la liste. Mettez en favori celle que vous voulez garder."] },
      { title: "Liens profonds", steps: ["Cliquez sur une notification pour ouvrir l’objet concerné.", "L’accès est revérifié au moment de l’ouverture.", "Si l’objet n’est plus accessible, revenez au centre de notifications ou au Dashboard."] },
      { title: "Visibilité globale", steps: ["Les invitations et demandes d’une entreprise non encore rejointe restent visibles depuis le compte personnel.", "Les notifications privées d’une organisation restent filtrées par contexte et membership.", "La suppression d’une notification ne supprime jamais son objet métier."] },
    ],
  },
  invitations: {
    slug: "invitations",
    title: "Guide des Invitations entreprise",
    summary: "Examiner, accepter ou refuser une invitation à rejoindre une organisation cliente.",
    sections: [
      { title: "Avant de répondre", steps: ["Vérifiez l’organisation, l’initiateur et le rôle proposé.", "Une invitation reste visible dans le compte personnel avant l’adhésion.", "Une organisation inactive ou supprimée ne peut pas être rejointe."] },
      { title: "Acceptation", steps: ["L’acceptation active le membership prévu.", "Une nouvelle tentative identique retourne le même résultat sans doublon.", "Après acceptation, vous pouvez choisir de basculer vers le nouvel espace."] },
      { title: "Refus", steps: ["Le refus retire l’invitation active et conserve l’audit.", "Le même lien ne peut plus être utilisé comme une invitation en attente.", "L’émetteur peut être notifié sans recevoir de données sensibles."] },
    ],
  },

  collaborators: {
    slug: "collaborators",
    title: "Guide Mes collaborateurs",
    summary: "Rechercher des collaborateurs autorisés, démarrer une conversation et gérer ses groupes.",
    sections: [
      { title: "Recherche autorisée", steps: ["La recherche affiche uniquement les relations permises par votre contexte.", "Choisissez un collaborateur puis démarrez une conversation directe.", "Une conversation existante est réutilisée automatiquement."] },
      { title: "Groupes", steps: ["Créez un groupe et invitez uniquement des utilisateurs autorisés.", "Les rôles propriétaire, administrateur et membre possèdent des capacités distinctes.", "Le propriétaire transfère la propriété avant de quitter."] },
      { title: "Confidentialité", steps: ["Bloquez une relation directe lorsque nécessaire.", "Un blocage empêche les nouveaux messages et appels.", "Un accès révoqué est revérifié à chaque ouverture."] },
    ],
  },
  "direct-conversations": {
    slug: "direct-conversations",
    title: "Guide des conversations directes",
    summary: "Envoyer des messages idempotents, répondre, réagir, joindre des fichiers et consulter les lectures réelles.",
    sections: [
      { title: "Messagerie", steps: ["Rédigez puis envoyez votre message.", "En cas de reprise réseau, réessayez : la clé client empêche le doublon.", "Répondez uniquement à un message de la même conversation."] },
      { title: "Médias et actions", steps: ["Joignez un fichier pris en charge.", "Ouvrez une image dans la visionneuse plein écran.", "Réagissez, épinglez selon vos droits ou signalez le contenu."] },
    ],
  },
  "group-conversations": {
    slug: "group-conversations",
    title: "Guide des groupes collaboratifs",
    summary: "Inviter, administrer les membres, transférer la propriété et suivre une conversation paginée.",
    sections: [
      { title: "Membres", steps: ["Invitez un collaborateur autorisé.", "Promouvez ou rétrogradez selon votre rôle.", "Retirez un membre lorsque la politique du groupe le permet."] },
      { title: "Historique", steps: ["Chargez les messages précédents progressivement.", "Les messages supprimés conservent un placeholder lorsque nécessaire.", "Les mentions ciblent uniquement les participants autorisés."] },
    ],
  },
  calls: {
    slug: "calls",
    title: "Guide des appels audio et vidéo",
    summary: "Lancer, accepter, refuser, annuler, rejoindre et terminer un appel configuré.",
    sections: [
      { title: "Avant l’appel", steps: ["Vérifiez les permissions du microphone et de la caméra.", "Le bouton apparaît seulement lorsque le fournisseur est configuré.", "Une notification ouvre l’appel sans vous connecter automatiquement."] },
      { title: "États", steps: ["Acceptez ou refusez l’appel entrant.", "L’appelant peut annuler avant réponse.", "Après 45 secondes sans réponse, l’appel devient manqué."] },
      { title: "Historique", steps: ["Quitter ne termine pas toujours l’appel pour les autres.", "Terminer ferme l’appel globalement pour un utilisateur autorisé.", "La durée est calculée côté serveur depuis l’acceptation."] },
    ],
  },
  announcements: {
    slug: "announcements",
    title: "Guide des Annonces",
    summary: "Créer un brouillon ou une publication avec une audience explicite, des médias et des commentaires.",
    sections: [
      { title: "Publication", steps: ["Rédigez le titre et le contenu.", "Choisissez l’audience proposée dans votre contexte.", "Publiez maintenant ou gardez un brouillon privé."] },
      { title: "Interactions", steps: ["Ouvrez les images en plein écran.", "Réagissez ou commentez lorsque les commentaires sont activés.", "Utilisez Signaler pour un contenu problématique."] },
    ],
  },
  "comments-reactions": {
    slug: "comments-reactions",
    title: "Guide des commentaires et réactions",
    summary: "Répondre, mentionner, réagir, modifier, supprimer logiquement et restaurer selon ses capacités.",
    sections: [
      { title: "Commentaires", steps: ["Ouvrez le bloc uniquement lorsque nécessaire.", "Répondez à un commentaire existant ou mentionnez une personne autorisée.", "Les commentaires plus anciens se chargent progressivement."] },
      { title: "Suppression", steps: ["Supprimez votre commentaire selon la politique.", "Un placeholder conserve les réponses associées.", "Un modérateur autorisé peut restaurer le commentaire."] },
    ],
  },
  "collaboration-moderation": {
    slug: "collaboration-moderation",
    title: "Guide de modération collaborative",
    summary: "Signaler un contenu et appliquer une décision auditée dans le bon périmètre.",
    sections: [
      { title: "Signalement", steps: ["Choisissez un motif exact.", "Ajoutez une description utile sans recopier de donnée sensible.", "Le signalement est transmis aux modérateurs du contexte."] },
      { title: "Décision", steps: ["Un modérateur peut masquer, restaurer ou supprimer logiquement.", "Un administrateur de groupe ne devient pas modérateur global.", "Chaque décision est historisée et auditée."] },
    ],
  },
  "company-relationships": {
    slug: "company-relationships",
    title: "Guide des Relations avec les entreprises",
    summary: "Traiter les demandes, consentements, activations et révocations issus du moteur canonique de relations.",
    sections: [
      { title: "Demandes et consentements", steps: ["Ouvrez la relation précise depuis le Dashboard ou une notification.", "Lisez l’objectif et les conséquences avant de consentir.", "Aucune relation ne doit être créée par simple ressemblance de nom ou d’e-mail."] },
      { title: "Relation active", steps: ["Consultez l’organisation, le type de relation et le statut.", "Les capacités dérivées restent limitées aux permissions explicitement accordées.", "Une relation ne remplace jamais un membership d’organisation."] },
      { title: "Avantages et services", steps: ["Ouvrez une relation active pour voir uniquement les avantages résolus par le serveur.", "Le serveur revérifie audience, dates, devise, montant minimum, conditions et quotas au moment utile.", "Un avantage Retail automatique apparaît comme appliqué uniquement après son effet réel sur le ticket ; une demande approuvée n’est pas encore une consommation.", "Les points, cartes-cadeaux et avoirs Retail restent calculés par leurs moteurs métier existants."] },
      { title: "Révocation", steps: ["La révocation retire les capacités dérivées.", "Les liens devenus interdits refusent l’accès de manière sûre.", "L’historique reste consultable selon la politique de conservation."] },
    ],
  },
};

const englishDashboardGuide: (typeof STANDARD_PERSONAL_WORKSPACE_GUIDES)["dashboard"] = {
  slug: "dashboard",
  title: "Dashboard guide",
  summary: "Track indicators, work through your queue and customize each available workspace.",
  sections: [
    { title: "Indicators and filters", steps: ["Use the workspace switcher to open your personal account or an available organization.", "In Indicators, pick a period. Filters holds the dates and, when available, the store, department and warehouse.", "A coloured figure points to a delay, a shortage or a deadline.", "Open the module from the card to see the underlying records."] },
    { title: "Pending actions", steps: ["Open a task, request or approval from your work queue.", "The queue shows the total and the first actions; the rest opens on demand.", "Your account invitations, consents and notifications remain on the same page."] },
    { title: "Layout and favorites", steps: ["Pin apps with the star button.", "In Customize, at the bottom of the page, use the arrows or drag and drop to reorder cards and choose default filters.", "Save the layout for the active workspace."] },
  ],
};

export function getStandardPersonalWorkspaceGuide(value: string | undefined, locale?: string) {
  const slug = value as StandardGuideSlug | undefined;
  if (locale === "en" && (slug === "company" || slug === "company-relationships")) return {
    slug, title: slug === "company" ? "Professional workspace guide" : "Company relationships guide",
    summary: "Check workspace access and manage your relationships.",
    sections: [
      { title: "Companies", steps: ["Search by company, role or sector. Open the company record to see your access and relationships.", "Favorites stay on this device."] },
      { title: "Decisions", steps: ["Review invitations separately from consent. A relationship never grants workspace access.", "Use the relationship history to check changes. Review benefits and usage on active records."] },
      { title: "Private information", steps: ["Edit your profile in five steps. Check the current workspace before uploading documents.", "Wait for the ready status before using a document with AI."] },
    ],
  };
  if (slug === "dashboard" && locale === "en") return englishDashboardGuide;
  return slug ? STANDARD_PERSONAL_WORKSPACE_GUIDES[slug] || null : null;
}
