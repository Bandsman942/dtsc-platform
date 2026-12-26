import type { LegalDocument } from "@/lib/legal/types";

export const cookiesFr: LegalDocument = {
  title: "Politique des cookies",
  intro: "Les cookies et les informations que le site et l’application DTSC Platform gardent sur votre appareil, avec leur but et leur durée.",
  essentials: [
    { title: "Aucun cookie publicitaire", text: "Ni pixel de réseau social, ni outil de mesure d’une autre société." },
    { title: "Sept cookies", text: "Ils servent à vous connecter, à protéger votre compte ou à garder un choix." },
    { title: "Pas de bandeau à cliquer", text: "Rien de facultatif n’est déposé. Si cela change, votre accord sera demandé avant." },
  ],
  sections: [
    {
      id: "liste",
      title: "Les cookies utilisés",
      summary: "Chaque cookie a une tâche et une durée.",
      blocks: [
        { type: "table", caption: "Cookies de DTSC Platform", head: ["Nom", "À quoi il sert", "Durée"], rows: [
          ["dtsc_session", "Vous garder connecté et vérifier vos droits", "Durée d’inactivité choisie dans Paramètres, 30 minutes par défaut, 30 jours au plus"],
          ["dtsc_mfa_challenge", "Terminer une connexion avec double authentification", "5 minutes"],
          ["dtsc_stepup", "Confirmer votre identité avant une opération sensible", "5 minutes"],
          ["dtsc_known_browser", "Reconnaître ce navigateur et vous alerter d’une nouvelle connexion", "180 jours"],
          ["dtsc_locale", "Garder votre langue", "1 an"],
          ["dtsc_companies_…", "Garder vos entreprises favorites", "1 an"],
          ["dtsc-retail-customer", "Garder le client choisi au point de vente", "8 heures"],
        ] },
        { type: "text", text: "Les cookies de connexion et de sécurité ne sont pas lisibles par le code de la page. Ils sont partagés entre les adresses officielles de DTSC Platform, pour éviter de vous reconnecter sur chacune." },
        { type: "text", text: "En cas de trafic suspect, l’hébergeur peut vérifier votre navigateur et déposer un cookie technique de courte durée pour ne pas recommencer à chaque page." },
      ],
      references: [{ law: "digitalCode", articles: "193, 220, 221" }],
    },
    {
      id: "stockage",
      title: "Les informations gardées dans le navigateur",
      summary: "Des réglages d’affichage restent sur votre appareil.",
      blocks: [
        { type: "table", caption: "Stockage local", head: ["Information", "Pourquoi", "Durée"], rows: [
          ["Thème clair ou sombre", "Garder l’apparence choisie", "Jusqu’à son effacement"],
          ["Proposition d’installation refusée", "Ne pas la montrer trop souvent", "Jusqu’à son effacement"],
          ["Notifications déjà affichées", "Éviter les doublons entre onglets", "Jusqu’à son effacement"],
          ["Raccourcis et filtres", "Retrouver vos modules et vos listes", "Jusqu’à son effacement"],
          ["Dernière activité", "Déconnecter tous les onglets en même temps", "Jusqu’à son effacement"],
          ["Position dans une page et appel en cours", "Revenir au bon endroit, changer de page pendant un appel", "Jusqu’à la fermeture de l’onglet"],
          ["Annonce des nouveaux textes légaux déjà vue", "Ne pas la remontrer pendant que vous travaillez", "Jusqu’à la fermeture de l’onglet"],
          ["Reprise d’une caisse ou d’un import bancaire", "Ne pas perdre une saisie en cours", "Jusqu’à la fermeture de l’onglet"],
          ["Caisse hors ligne, si votre entreprise l’active", "Continuer sans connexion, avec des brouillons chiffrés", "Jusqu’à l’envoi des brouillons ou à leur effacement"],
        ] },
      ],
      references: [{ law: "digitalCode", articles: "193, 220" }],
    },
    {
      id: "application",
      title: "Application installée et notifications",
      summary: "L’application garde des fichiers d’affichage, jamais vos pages privées.",
      blocks: [
        { type: "list", items: [
          "Le cache contient des images, des icônes, du code et une page hors ligne sans donnée personnelle.",
          "Les pages privées et les réponses qui contiennent vos données ne sont pas mises en cache par l’application.",
          "Une notification est envoyée seulement si vous l’autorisez dans votre navigateur. L’abonnement est retiré de l’appareil quand vous vous déconnectez.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "196, 243" }],
    },
    {
      id: "audience",
      title: "Mesure de la fréquentation",
      summary: "Nous comptons les visites sans cookie et sans suivre une personne.",
      blocks: [
        { type: "text", text: "Pour chaque visite d’une page publique, le serveur enregistre la page, la page d’origine et le type de navigateur. Aucun identifiant de visiteur n’est créé, et ces chiffres ne sont partagés avec aucune régie publicitaire." },
        { type: "text", text: "Les journaux techniques, qui contiennent l’adresse IP, servent à la sécurité et au dépannage. La politique de confidentialité les décrit." },
      ],
      references: [{ law: "digitalCode", articles: "193, 219" }],
    },
    {
      id: "gerer",
      title: "Gérer ou effacer",
      summary: "Tout s’efface depuis les réglages de votre navigateur.",
      blocks: [
        { type: "list", items: [
          "Ouvrez les réglages de confidentialité du navigateur, puis effacez les données du site dtsc-platform.com.",
          "Vous serez déconnecté. La langue, le thème et les raccourcis reviendront à leur réglage de départ.",
          "Bloquer les cookies de connexion empêche d’ouvrir votre espace. Le site public reste lisible.",
          "Pour fermer vos autres sessions, utilisez Paramètres, puis Sécurité.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "196, 215" }],
    },
    {
      id: "avenir",
      title: "Si un cookie facultatif arrive un jour",
      summary: "Il attendra votre accord, et refuser sera aussi simple qu’accepter.",
      blocks: [
        { type: "text", text: "Mesure par une autre société, vidéo intégrée ou publicité : avant tout dépôt, DTSC expliquerait le but, la durée et le destinataire. Vous pourriez changer d’avis à tout moment. Cette page serait mise à jour avant." },
      ],
      references: [{ law: "digitalCode", articles: "196, 202" }, { law: "gdpr", articles: "7" }],
    },
  ],
};
