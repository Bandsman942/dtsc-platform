import type { LegalDocument } from "@/lib/legal/types";

export const privacyFr: LegalDocument = {
  title: "Politique de confidentialité",
  intro: "Quelles données DTSC traite, pourquoi, avec qui, pendant combien de temps, et comment exercer vos droits.",
  essentials: [
    { title: "Aucune vente, aucune publicité ciblée", text: "Vos données servent à fournir, sécuriser et améliorer le service." },
    { title: "Chaque entreprise est isolée", text: "Une organisation ne voit pas les données d’une autre. DTSC n’ouvre pas les modules privés d’un client sans y être autorisée." },
    { title: "Hébergement hors de la RDC", text: "Des prestataires techniques hébergent les données à l’étranger. Nous disons lesquels et pourquoi." },
    { title: "Une réponse sous 30 jours", text: "Vous pouvez consulter, corriger, récupérer ou faire effacer vos données, sans frais." },
  ],
  sections: [
    {
      id: "responsable",
      title: "Qui est responsable de vos données",
      summary: "DTSC pour votre compte. L’entreprise qui vous a enregistré pour ses propres fichiers.",
      blocks: [
        { type: "table", caption: "Responsable selon le cas", head: ["Situation", "Responsable", "Rôle de DTSC"], rows: [
          ["Site public, compte, abonnement, support, newsletter", "DTSC", "Décide des usages décrits ici"],
          ["Clients, salariés, patients, élèves ou fournisseurs saisis par une entreprise cliente", "L’entreprise cliente", "Sous-traitant : traite ces données sur ses instructions"],
          ["Groupe commun à plusieurs entreprises", "Chaque participant pour ce qu’il partage", "Héberge les échanges"],
        ] },
        { type: "text", text: "Si une entreprise vous a enregistré, adressez-lui d’abord votre demande. DTSC l’aide à y répondre." },
      ],
      references: [{ law: "digitalCode", articles: "2, 184, 224, 229" }],
    },
    {
      id: "donnees",
      title: "Les données traitées",
      summary: "Ce que vous nous donnez, ce que votre usage produit et ce que votre entreprise saisit.",
      blocks: [
        { type: "table", caption: "Catégories de données", head: ["Catégorie", "Exemples"], rows: [
          ["Compte", "Nom, e-mail, téléphone, entreprise, photo, langue, fuseau horaire, préférences"],
          ["Sécurité", "Mot de passe sous forme hachée, double authentification, appareils connectés, navigateurs reconnus"],
          ["Échanges", "Messages, messages vocaux, photos, fichiers, commentaires, tickets, conversations avec les assistants"],
          ["Appels et réunions", "Participants, heure, durée et événements de l’appel. DTSC Platform n’enregistre pas le son ni l’image des appels"],
          ["Abonnement", "Offre, factures, paiements, références de règlement. DTSC ne conserve pas vos codes de paiement"],
          ["Données de gestion", "Clients, ventes, stocks, contrats, présences, paie, comptabilité, saisis par votre entreprise"],
          ["Données de secteur", "Patients, ordonnances, élèves, tuteurs, bénéficiaires, saisis par l’établissement"],
          ["Contact", "Coordonnées et demande envoyées par le formulaire, la newsletter ou l’assistant du site"],
          ["Technique", "Adresse IP, navigateur, page ou route appelée, date, statut, durée, journal des actions sensibles"],
        ] },
        { type: "text", text: "Pour les visites du site public, DTSC enregistre la page, la page d’origine et le type de navigateur, sans cookie de suivi." },
      ],
      references: [{ law: "digitalCode", articles: "183, 194, 220" }],
    },
    {
      id: "finalites",
      title: "Pourquoi nous les utilisons",
      summary: "Chaque usage a une raison précise, et nous ne réutilisons pas vos données pour autre chose.",
      blocks: [
        { type: "table", caption: "Usages et fondements", head: ["Usage", "Fondement"], rows: [
          ["Créer votre compte et fournir le service demandé", "Votre accord à l’inscription et l’exécution du service"],
          ["Facturer, tenir la comptabilité, répondre à une autorité", "Obligation légale"],
          ["Protéger les comptes, détecter les abus, garder une trace des actions sensibles", "Obligation de sécurité"],
          ["Répondre à une demande ou à un ticket", "Votre demande"],
          ["Répondre avec un assistant", "Votre demande, dans la limite de vos droits d’accès"],
          ["Envoyer la newsletter", "Votre consentement, que vous pouvez retirer"],
          ["Mesurer la fréquentation et améliorer le service", "Statistiques sans publicité ni profil commercial"],
        ] },
      ],
      references: [{ law: "digitalCode", articles: "192, 193, 196" }, { law: "constitution", articles: "31" }],
    },
    {
      id: "sensibles",
      title: "Santé et autres données sensibles",
      summary: "Ces données ont un accès réduit et restent sous la responsabilité de l’établissement.",
      blocks: [
        { type: "text", text: "Les modules Santé et Pharmacie contiennent des dossiers de patients, des analyses, des ordonnances et des prises en charge. Ils s’adressent aux établissements et aux professionnels habilités." },
        { type: "list", items: [
          "Le détail clinique est masqué aux personnes qui n’ont pas le droit de le voir, y compris aux administrateurs de l’entreprise.",
          "Les consultations de documents médicaux sont journalisées.",
          "L’établissement effectue les démarches et obtient les autorisations exigées pour les données médicales, les données biométriques et les numéros d’identification nationale.",
          "Le dossier médical est couvert par le secret professionnel.",
        ] },
        { type: "text", text: "N’écrivez pas d’information médicale, politique, religieuse ou judiciaire dans un ticket, un commentaire ou une conversation générale." },
      ],
      references: [{ law: "digitalCode", articles: "187, 195, 203, 206" }, { law: "health", articles: "32 à 36" }],
    },
    {
      id: "mineurs",
      title: "Enfants et élèves",
      summary: "Les données d’un mineur sont traitées avec l’accord d’un parent ou d’un tuteur.",
      blocks: [
        { type: "text", text: "DTSC Platform ne s’adresse pas aux enfants. Le module Éducation permet à une école de gérer ses élèves et leurs tuteurs : l’école recueille l’accord nécessaire, informe les familles et limite l’accès à son personnel." },
        { type: "text", text: "Si un enfant a créé un compte sans accord, écrivez-nous pour le faire supprimer." },
      ],
      references: [{ law: "digitalCode", articles: "237, 247" }],
    },
    {
      id: "ia",
      title: "Intelligence artificielle",
      summary: "Votre question et les extraits utiles sont envoyés à un fournisseur de modèle, qui produit la réponse.",
      blocks: [
        { type: "list", items: [
          "L’assistant reçoit votre message, une partie de la conversation et les extraits de documents ou de données que vous avez le droit de consulter.",
          "Les modèles viennent d’OpenAI ou d’autres fournisseurs reliés par OpenRouter. DTSC désactive l’enregistrement des réponses chez OpenAI et demande à OpenRouter des fournisseurs qui ne conservent ni ne collectent le contenu.",
          "L’assistant du site public ne voit aucun compte ni aucune donnée d’entreprise.",
          "Aucune décision qui vous concerne n’est prise par l’IA seule.",
          "Vous pouvez supprimer une conversation.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "209, 224, 235" }],
    },
    {
      id: "acces",
      title: "Qui voit vos données",
      summary: "Seulement les personnes qui en ont besoin, selon leur rôle.",
      blocks: [
        { type: "list", items: [
          "Dans une entreprise : les membres actifs, selon leur poste et leurs droits. L’administrateur gère ces droits.",
          "Chez DTSC : les personnes chargées des comptes, des abonnements, du support et de la sécurité. Un ticket montre seulement ce que vous y mettez.",
          "Dans un groupe : les membres qui ont accepté l’invitation.",
          "Une autorité : seulement si la loi l’exige, après vérification de la demande.",
        ] },
        { type: "text", text: "DTSC ne vend pas vos données et ne les loue pas." },
      ],
      references: [{ law: "digitalCode", articles: "37, 197 à 200, 219" }],
    },
    {
      id: "prestataires",
      title: "Nos prestataires techniques",
      summary: "Ils agissent pour DTSC, chacun pour une tâche précise.",
      blocks: [
        { type: "table", caption: "Prestataires", head: ["Prestataire", "Tâche", "Données concernées"], rows: [
          ["Vercel", "Hébergement de l’application", "Requêtes et journaux techniques"],
          ["Neon", "Base de données", "Données du compte et de gestion"],
          ["Supabase", "Stockage de fichiers", "Documents, photos, messages vocaux"],
          ["Upstash", "Limitation des abus et présence en ligne", "Identifiants techniques de courte durée"],
          ["LiveKit", "Appels audio et vidéo", "Flux de l’appel, sans enregistrement par DTSC"],
          ["OpenAI, OpenRouter", "Réponses des assistants", "Messages et extraits utiles"],
          ["Zoho Mail", "E-mails de service et de contact", "Adresse et contenu du message"],
          ["MaishaPay", "Paiement en ligne, quand il est ouvert", "Référence, montant et statut"],
        ] },
        { type: "text", text: "Un prestataire intervient seulement si la fonction correspondante est activée. Les notifications passent aussi par le service de votre navigateur." },
      ],
      references: [{ law: "digitalCode", articles: "224, 229 à 231" }],
    },
    {
      id: "transferts",
      title: "Hébergement et transferts hors de la RDC",
      summary: "Vos données quittent la RDC, car nos prestataires hébergent à l’étranger.",
      blocks: [
        { type: "text", text: "Le Code du numérique pose le principe d’un hébergement des données personnelles en RDC et encadre les transferts vers un autre pays. Aujourd’hui, l’application, la base de données et les fichiers sont hébergés hors de la RDC, notamment aux États-Unis et dans l’Union européenne." },
        { type: "list", items: [
          "Le transfert est nécessaire pour exécuter le service que vous demandez. Il comporte un risque : la protection et les recours peuvent être différents de ceux de la RDC.",
          "Chaque prestataire reçoit seulement ce que sa tâche exige.",
          "Les démarches auprès de l’autorité relèvent de DTSC pour ses propres traitements et de l’entreprise cliente pour les siens. DTSC lui fournit les informations nécessaires.",
          "DTSC étudie une seconde infrastructure et mettra cette page à jour avant tout changement de pays.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "186 à 191, 201, 202" }, { law: "malabo" }],
    },
    {
      id: "conservation",
      title: "Combien de temps nous les gardons",
      summary: "Aussi longtemps que l’usage ou la loi l’exige, pas davantage.",
      blocks: [
        { type: "table", caption: "Durées de conservation", head: ["Données", "Durée"], rows: [
          ["Compte et préférences", "Tant que le compte existe, puis effacement sur demande"],
          ["Session de connexion", "30 jours au plus"],
          ["Navigateur reconnu", "180 jours"],
          ["Factures et pièces comptables", "10 ans"],
          ["Dossier médical", "Au moins 10 ans, sous la responsabilité de l’établissement"],
          ["Données de gestion d’une entreprise", "Durée du contrat, puis restitution ou effacement selon ses instructions et ses obligations"],
          ["Messages, documents et conversations", "Jusqu’à leur suppression par vous ou par l’entreprise"],
          ["Demandes de contact et newsletter", "Le temps de traiter la demande, ou jusqu’à votre retrait"],
          ["Journaux de sécurité", "Le temps nécessaire à la sécurité et à la preuve"],
          ["Preuve de votre accord", "Tant que le compte existe et que l’accord peut être contesté"],
        ] },
        { type: "text", text: "Une donnée effacée peut rester un court moment dans une sauvegarde, avant d’être remplacée." },
      ],
      references: [{ law: "digitalCode", articles: "193, 215, 220" }, { law: "accounting" }, { law: "health", articles: "35" }],
    },
    {
      id: "securite",
      title: "Comment nous les protégeons",
      summary: "Accès limités, connexions chiffrées et trace des actions sensibles.",
      blocks: [
        { type: "list", items: [
          "Connexions chiffrées entre votre appareil et la plateforme.",
          "Mots de passe hachés : DTSC ne peut pas les lire.",
          "Double authentification, codes de secours, alerte de nouvelle connexion et déconnexion à distance.",
          "Nouvelle vérification d’identité avant une opération sensible.",
          "Contrôle des droits sur le serveur et séparation des données par entreprise.",
          "Limitation des tentatives et journal des actions importantes.",
        ] },
        { type: "text", text: "Aucun système n’est infaillible. En cas de violation de données, DTSC prévient l’autorité et les personnes concernées sans délai. Signalez une faille à l’adresse de contact." },
      ],
      references: [{ law: "digitalCode", articles: "219, 221, 223, 243, 244" }],
    },
    {
      id: "droits",
      title: "Vos droits",
      summary: "Une demande par e-mail suffit, et elle est gratuite.",
      blocks: [
        { type: "table", caption: "Droits et délais", head: ["Droit", "Ce que vous pouvez demander", "Délai", "Article du Code"], rows: [
          ["Accès", "Savoir quelles données nous avons, et pourquoi", "30 jours", "209, 239"],
          ["Copie", "Recevoir une copie de ces informations", "60 jours", "210"],
          ["Rectification", "Corriger une donnée fausse ou incomplète", "30 jours", "214"],
          ["Effacement", "Supprimer une donnée qui n’est plus nécessaire", "30 jours", "215"],
          ["Opposition", "Refuser un usage pour un motif légitime, ou toute prospection", "30 jours", "70, 213"],
          ["Portabilité", "Récupérer vos données dans un format réutilisable", "30 jours", "211, 239"],
          ["Retrait du consentement", "Revenir sur votre accord aussi simplement que vous l’avez donné", "À tout moment", "196"],
          ["Après le décès", "Laisser des instructions sur vos données", "À tout moment", "208"],
        ] },
        { type: "text", text: "Une demande complexe peut prendre 60 jours de plus : vous en êtes prévenu dans les 30 premiers jours. Un refus est toujours expliqué, par exemple quand la loi impose de garder une facture." },
      ],
      references: [{ law: "digitalCode", articles: "208 à 216, 238 à 241" }, { law: "gdpr", articles: "12 à 22" }],
    },
    {
      id: "reclamation",
      title: "Écrire à DTSC ou à l’autorité",
      summary: "Un e-mail avec l’objet « Données personnelles » arrive à la bonne personne.",
      blocks: [
        { type: "list", items: [
          "Écrivez à DTSC depuis l’adresse de votre compte. Nous pouvons vérifier votre identité avant de répondre.",
          "Vous pouvez aussi saisir l’autorité. Le Code prévoit une Autorité de protection des données. En attendant sa création, un arrêté ministériel du 17 août 2024 a confié ses missions à l’autorité de régulation des postes et télécommunications (ARPTIC, anciennement ARPTC).",
          "Vous pouvez demander réparation en justice si un traitement vous a causé un dommage.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "249 à 252, 262, 263" }],
    },
    {
      id: "prospection",
      title: "Newsletter et messages",
      summary: "Aucune publicité sans votre accord, et un arrêt gratuit à tout moment.",
      blocks: [
        { type: "list", items: [
          "La newsletter est envoyée seulement si vous l’avez demandée.",
          "Pour ne plus la recevoir, écrivez à DTSC : la demande est confirmée et votre choix est gardé.",
          "Les messages de sécurité, de facturation et de support sont nécessaires au service. Les autres notifications se règlent dans Paramètres.",
        ] },
      ],
      references: [{ law: "digitalCode", articles: "68 à 72" }],
    },
    {
      id: "evolutions",
      title: "Évolutions de cette politique",
      summary: "Un nouvel usage de vos données est annoncé avant de commencer.",
      blocks: [
        { type: "text", text: "DTSC prépare des connecteurs, une API pour les partenaires, un renouvellement automatique et des automatisations. Avant l’ouverture de chacun, cette page dira quelles données il utilise, et votre accord sera demandé quand la loi l’exige." },
        { type: "text", text: "La version et la date figurent en haut de la page. Un changement important est annoncé dans l’application ou par e-mail." },
      ],
      references: [{ law: "digitalCode", articles: "34, 193, 196" }],
    },
  ],
};
