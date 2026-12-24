import type { LegalDocument } from "@/lib/legal/types";

export const termsFr: LegalDocument = {
  title: "Conditions d’utilisation",
  intro: "Les règles qui s’appliquent quand vous utilisez le site public, un compte, l’application, le support ou un abonnement DTSC Platform.",
  essentials: [
    { title: "Vos données restent les vôtres", text: "Vous nous autorisez seulement à les héberger et à les afficher pour faire fonctionner le service." },
    { title: "Aucun prélèvement automatique", text: "Un abonnement se renouvelle seulement quand vous le demandez." },
    { title: "L’IA propose, vous décidez", text: "Vérifiez une réponse avant de vous en servir. Une action sensible attend votre confirmation." },
    { title: "Un changement est annoncé", text: "Un contrat en cours ne change pas sans un préavis de 30 jours ouvrables." },
  ],
  sections: [
    {
      id: "editeur",
      title: "Qui propose le service",
      summary: "DTSC, cabinet de conseil numérique basé à Kinshasa, édite DTSC Platform.",
      blocks: [
        { type: "text", text: "DTSC (Data and Tech Solutions Consulting) aide les organisations à améliorer leur performance avec 7 leviers numériques : Data et BI, intelligence artificielle, solutions digitales, audit et optimisation, formations, marketing digital et imprimerie numérique. DTSC Platform est son logiciel en ligne." },
        { type: "text", text: "Les informations d’identification de DTSC figurent en bas de cette page." },
      ],
      references: [{ law: "digitalCode", articles: "3, 52" }],
    },
    {
      id: "acceptation",
      title: "Ce que vous acceptez",
      summary: "Créer un compte vaut accord sur ces conditions et sur la politique de confidentialité.",
      blocks: [
        { type: "text", text: "À l’inscription, vous cochez une case. DTSC enregistre la version acceptée, la date et la langue." },
        { type: "list", items: [
          "Un contrat, un devis ou un bon de commande signé avec DTSC prévaut sur ces conditions pour ce qu’il règle.",
          "Une prestation de conseil, de formation ou de développement fait toujours l’objet d’un accord écrit séparé.",
          "Ces pages existent en français et en anglais. Si les deux versions diffèrent, le français s’applique.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "53 à 56, 196" }],
    },
    {
      id: "compte",
      title: "Votre compte",
      summary: "Un compte par personne, des informations exactes et un mot de passe gardé secret.",
      blocks: [
        { type: "list", items: [
          "Donnez des informations exactes et tenez-les à jour.",
          "Ne partagez pas votre compte. Choisissez un mot de passe d’au moins 12 caractères et activez la double authentification.",
          "Prévenez DTSC dès que vous soupçonnez un accès non autorisé.",
          "L’espace d’une entreprise s’ouvre seulement à ses membres actifs. Un rôle chez DTSC ne donne pas accès aux données privées d’un client.",
          "DTSC Platform s’adresse aux professionnels. Une personne mineure n’ouvre pas de compte sans l’accord de son parent ou de son tuteur.",
        ] },
        { type: "text", text: "DTSC peut limiter ou suspendre un compte en cas de fraude, d’intrusion, d’impayé ou de non-respect de ces règles. Sauf urgence de sécurité, vous êtes prévenu et pouvez répondre." },
      ],
      references: [{ law: "digitalCode", articles: "30, 247" }],
    },
    {
      id: "services",
      title: "Les services",
      summary: "Ce que vous pouvez utiliser dépend de votre offre, de votre rôle et de votre secteur.",
      blocks: [
        { type: "table", caption: "Services de DTSC Platform", head: ["Service", "Ce qu’il permet", "Accès"], rows: [
          ["Site public et documentation", "Découvrir DTSC, lire les ressources et les guides, écrire à l’équipe", "Libre"],
          ["Compte personnel", "Profil, sécurité, chatbot, documents de connaissance, notifications", "Inscription"],
          ["Collaboration", "Messages, groupes, annonces, calendrier, réunions, appels audio et vidéo", "Selon l’offre et l’invitation"],
          ["Gestion d’entreprise", "Clients, ventes, achats, stocks, RH et paie, projets, trésorerie, comptabilité, documents et validations", "Abonnement d’organisation"],
          ["Modules sectoriels", "Santé, pharmacie, commerce, gaming, production et couture, éducation, associations", "Secteur et offre compatibles"],
          ["Support", "Tickets et suivi des demandes", "Compte"],
        ] },
        { type: "text", text: "Un module visible dans une présentation n’est pas forcément inclus dans votre offre. La page Tarifs et votre espace Abonnement indiquent ce qui est réellement ouvert." },
      ],
      references: [{ law: "digitalCode", articles: "29, 31" }],
    },
    {
      id: "paiement",
      title: "Offres, prix et paiement",
      summary: "Le prix est mensuel, affiché en dollars américains, et payé avant l’activation.",
      blocks: [
        { type: "list", items: [
          "Les prix et les limites affichés dans Tarifs sont ceux appliqués à votre compte.",
          "Avant de payer, vérifiez l’offre, la période et le montant. Vous pouvez corriger ou abandonner la commande.",
          "Le paiement se fait en ligne quand cette option est ouverte, par l’intermédiaire du prestataire MaishaPay, ou par un règlement que l’équipe DTSC contrôle.",
          "L’abonnement est actif une fois le paiement confirmé. Vos factures restent dans votre espace.",
          "Aucun renouvellement n’est prélevé automatiquement. À l’échéance, vous demandez le renouvellement ou l’abonnement s’arrête.",
        ] },
        { type: "text", text: "Sans abonnement valide, l’accès peut se réduire à la consultation et au support, jusqu’à la régularisation." },
      ],
      references: [{ law: "digitalCode", articles: "31, 52 à 57" }],
    },
    {
      id: "retractation",
      title: "Rétractation, arrêt et remboursement",
      summary: "Un client non professionnel peut se rétracter, et chacun peut arrêter son abonnement.",
      blocks: [
        { type: "list", items: [
          "Si vous n’agissez pas à titre professionnel, vous pouvez vous rétracter dans les 48 heures qui suivent la commande d’un service, sans donner de motif. Écrivez à DTSC par e-mail.",
          "Le remboursement est fait dans les 72 heures. Si le service a commencé, la part déjà fournie reste due.",
          "Pour arrêter un abonnement, ne le renouvelez pas ou écrivez au support.",
          "Avant la fin, exportez vos données depuis les modules. Pour le reste, demandez une copie au support.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "61 à 65, 211" }],
    },
    {
      id: "usage",
      title: "Les règles d’usage",
      summary: "Utilisez le service légalement, sans nuire aux autres ni à la plateforme.",
      blocks: [
        { type: "text", text: "Il est interdit :" },
        { type: "list", items: [
          "d’accéder aux données d’une autre personne ou d’une autre entreprise sans y être autorisé ;",
          "de contourner la sécurité, de tester des failles sans accord écrit ou de surcharger le service ;",
          "de publier un contenu illicite, trompeur, haineux ou qui porte atteinte aux droits d’autrui ;",
          "d’envoyer des messages publicitaires à des personnes qui ne l’ont pas accepté ;",
          "de revendre l’accès ou de copier le logiciel sans accord.",
        ] },
        { type: "text", text: "L’entreprise cliente répond des données qu’elle saisit sur ses clients, ses patients, ses élèves ou ses salariés. Elle doit avoir le droit de les traiter et doit informer ces personnes." },
      ],
      references: [{ law: "digitalCode", articles: "36, 68 à 72, 192, 193, 220" }],
    },
    {
      id: "contenus",
      title: "Contenus et propriété",
      summary: "Vos contenus sont à vous. Le logiciel et la marque sont à DTSC.",
      blocks: [
        { type: "list", items: [
          "Vous gardez tous les droits sur vos données, vos documents et vos messages. Vous autorisez DTSC à les héberger, les sauvegarder et les afficher, pour fournir le service et pas davantage.",
          "Le logiciel, les modèles, les textes, les visuels et la marque DTSC restent la propriété de DTSC ou de leurs auteurs.",
          "Annonces, commentaires et groupes sont des espaces professionnels. DTSC peut retirer un contenu illicite et vous dit pourquoi.",
          "Pour signaler un contenu, utilisez l’option Signaler ou écrivez au support.",
        ] },
      ],
      references: [{ law: "copyright" }, { law: "digitalCode", articles: "36" }],
    },
    {
      id: "ia",
      title: "Assistants et intelligence artificielle",
      summary: "Une réponse d’IA peut être fausse : elle aide, elle ne remplace pas un professionnel.",
      blocks: [
        { type: "list", items: [
          "Les assistants expliquent, résument, recherchent et préparent des brouillons ou des actions.",
          "Une action sensible, comme envoyer une demande ou modifier une donnée de gestion, attend votre confirmation et respecte vos droits d’accès.",
          "Une réponse n’est ni un diagnostic médical, ni un conseil juridique ou financier, ni un engagement de DTSC.",
          "Chaque offre fixe un volume de messages et de documents.",
          "Ne confiez pas à un assistant un mot de passe, un code ou une information que vous n’avez pas le droit de partager.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "209, 235" }],
    },
    {
      id: "secteurs",
      title: "Santé, pharmacie, éducation et finance",
      summary: "L’outil aide un métier réglementé. Le professionnel garde ses obligations.",
      blocks: [
        { type: "list", items: [
          "Santé et pharmacie : les décisions de soin et de délivrance appartiennent aux professionnels habilités. L’établissement garantit le secret professionnel et la tenue du dossier médical.",
          "Éducation : l’établissement obtient l’accord des parents ou des tuteurs quand la loi l’exige.",
          "Comptabilité, paie et fiscalité : les calculs s’appuient sur vos réglages. Faites-les valider par votre comptable avant une déclaration.",
          "Assurance : un envoi vers un assureur ou un système externe engage l’établissement qui le valide.",
        ] },
      ],
      references: [{ law: "health", articles: "32 à 36" }, { law: "digitalCode", articles: "187, 195, 247" }, { law: "accounting" }],
    },
    {
      id: "disponibilite",
      title: "Disponibilité et responsabilité",
      summary: "DTSC fait fonctionner le service avec soin et répond de ses propres manquements.",
      blocks: [
        { type: "list", items: [
          "Une interruption prévue pour maintenance est annoncée. Une intervention urgente de sécurité peut avoir lieu sans délai.",
          "DTSC s’appuie sur les sauvegardes de ses prestataires. Gardez aussi une copie de vos documents importants.",
          "DTSC répond de l’exécution de son service, y compris quand elle fait appel à un prestataire.",
          "DTSC ne répond pas d’un dommage causé par une faute de l’utilisateur, par un tiers étranger au service ou par un cas de force majeure.",
        ] },
        { type: "text", text: "Rien dans ces conditions ne retire à un consommateur les droits que la loi lui garantit." },
      ],
      references: [{ law: "digitalCode", articles: "29, 51, 59" }],
    },
    {
      id: "evolutions",
      title: "Ce que DTSC prépare",
      summary: "Ces évolutions sont prévues, mais elles ne sont ni disponibles ni promises.",
      blocks: [
        { type: "list", items: [
          "un renouvellement automatique, seulement avec votre accord exprès et une façon simple de l’arrêter ;",
          "une API pour les partenaires, avec un contrat, des identifiants dédiés et des droits limités ;",
          "des connecteurs vers d’autres services, activés et autorisés par vous ;",
          "des automatisations programmées, limitées par les droits de leur auteur ;",
          "de nouveaux métiers du commerce, comme les supermarchés, la mode ou l’électronique ;",
          "une infrastructure renforcée pour continuer le service en cas de panne.",
        ] },
        { type: "text", text: "Achetez une offre pour ce qu’elle contient aujourd’hui. Si une évolution change l’usage de vos données, la politique de confidentialité est mise à jour avant sa mise en service." },
      ],
      references: [{ law: "digitalCode", articles: "193, 196" }],
    },
    {
      id: "modification",
      title: "Modification de ces conditions",
      summary: "Vous êtes prévenu à l’avance et vous pouvez partir sans frais.",
      blocks: [
        { type: "list", items: [
          "Un changement qui touche un contrat en cours est annoncé par écrit au moins 30 jours ouvrables avant son entrée en vigueur.",
          "Vous pouvez résilier sans pénalité jusqu’à 60 jours ouvrables après cette date, sauf si vous avez accepté le changement.",
          "Un changement imposé par la loi s’applique à la date qu’elle fixe.",
          "La version et la date figurent en haut de cette page. Cette version s’applique aux comptes créés à partir de cette date, et aux contrats en cours après le préavis.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "34" }],
    },
    {
      id: "reclamation",
      title: "Réclamation et droit applicable",
      summary: "Écrivez-nous d’abord : vous recevez une réponse sous 72 heures.",
      blocks: [
        { type: "list", items: [
          "Envoyez votre réclamation par e-mail ou par un ticket de support, avec la date et les faits.",
          "Si aucun accord n’est trouvé, vous pouvez saisir l’autorité de régulation compétente ou la justice.",
          "Le droit de la République démocratique du Congo s’applique. Les tribunaux compétents sont ceux de Kinshasa, sauf si la loi vous ouvre un autre tribunal.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "65, 80, 82" }],
    },
  ],
};
