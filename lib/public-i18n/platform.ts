// The DTSC Platform page. Every feature named here exists in the application: check the module list before adding one.
const fr = {
  metadata: {
    title: "DTSC Platform : ventes, stocks, factures et équipe dans une application",
    description: "Ventes, stocks, factures, équipe et messages dans une seule application, sur téléphone et sur ordinateur, en français et en anglais. Commencez gratuitement.",
  },
  title: "Cinq cahiers en moins. Une seule application.",
  lead: "DTSC Platform réunit vos ventes, vos stocks, vos factures, votre équipe et vos messages. Elle s’ouvre sur téléphone et sur ordinateur, en français et en anglais.",
  start: "Créer un compte gratuit",
  demo: "Demander une démonstration",
  subject: "Démonstration de DTSC Platform",
  screens: {
    title: "Regardez avant d’essayer",
    caption: "Écrans réels de DTSC Platform, avec des données d’exemple.",
    dashboard: { title: "Tableau de bord", alt: "Le tableau de bord de DTSC Platform : les actions attendues, leur échéance et celles en retard." },
    stock: { title: "Stock", alt: "L’écran Stock de DTSC Platform : articles, quantités disponibles et alertes." },
  },
  day: {
    title: "Une journée avec DTSC Platform",
    items: [
      { hour: "7 h 30", title: "Vous ouvrez le tableau de bord", text: "Ce qui attend votre accord, les articles au minimum et les tâches en retard sont sur le premier écran." },
      { hour: "9 h", title: "La caisse s’ouvre", text: "Chaque vente sort du stock au moment où elle est enregistrée." },
      { hour: "11 h", title: "Un achat attend votre accord", text: "Vous voyez qui demande, combien et pourquoi, puis vous validez depuis votre téléphone." },
      { hour: "15 h", title: "Une réunion à distance", text: "Vous lancez l’appel dans l’application, avec les personnes de votre entreprise." },
      { hour: "18 h", title: "La caisse se ferme", text: "Le total attendu est calculé. Il reste à compter l’argent, et l’écart s’affiche." },
    ],
  },
  modules: {
    title: "Vous activez ce dont vous avez besoin",
    items: [
      { title: "Ventes et caisse", text: "Devis, factures, tickets et plusieurs boutiques." },
      { title: "Stocks et achats", text: "Entrées, sorties, commandes et fournisseurs." },
      { title: "Clients et contrats", text: "Les échanges, les offres en cours et les échéances." },
      { title: "Finances", text: "Dépenses, paiements, trésorerie et comptabilité." },
      { title: "Équipe", text: "Collaborateurs, postes, présences et paie." },
      { title: "Projets et tâches", text: "Qui fait quoi, et pour quand." },
      { title: "Documents et rapports", text: "Classés, partagés et retrouvés rapidement." },
      { title: "Assistant", text: "Il lit, résume et prépare. Vous confirmez." },
      { title: "Santé et pharmacie", text: "Des outils propres aux cliniques et aux officines." },
    ],
    note: "Certains modules demandent une offre précise.",
    prices: "Voir ce que contient chaque offre",
  },
  data: {
    title: "Vos données restent les vôtres",
    text: "Vous nous autorisez seulement à les héberger et à les afficher pour faire fonctionner le service.",
    terms: "Lire les conditions",
    items: [
      { title: "Chaque entreprise a son espace", text: "Il s’ouvre seulement à ses membres actifs." },
      { title: "Chacun voit ce qui le concerne", text: "Vous fixez les droits selon les postes." },
      { title: "Aucun prélèvement automatique", text: "Un abonnement se renouvelle seulement quand vous le demandez." },
      { title: "L’assistant propose, vous décidez", text: "Une action sensible attend votre confirmation." },
    ],
  },
  begin: {
    title: "Trois étapes pour commencer",
    items: [
      { title: "Créez votre compte", text: "L’accès individuel de découverte est gratuit." },
      { title: "Ajoutez votre entreprise", text: "Son nom, son secteur, puis les personnes qui travaillent avec vous." },
      { title: "Posez l’icône sur l’écran", text: "Le navigateur vous propose d’installer l’application." },
    ],
    guides: "Ouvrir les guides d’utilisation",
  },
  questions: {
    title: "Avant de vous lancer",
    items: [
      { question: "Et si la connexion est lente ou coupée ?", answer: "Une caisse préparée à l’avance peut noter des ventes pendant la coupure, puis les envoyer au retour du réseau pour contrôle. Le reste de l’application a besoin d’internet." },
      { question: "Peut-on reprendre nos fichiers Excel ?", answer: "Dites-nous ce que vous avez. Nous regardons avec vous ce qui peut être repris et ce qu’il vaut mieux saisir proprement." },
      { question: "Et si DTSC Platform ne couvre pas notre métier ?", answer: "Nous construisons aussi des applications sur mesure. Nous vous dirons laquelle des deux voies vous convient." },
    ],
  },
};

const en: typeof fr = {
  metadata: {
    title: "DTSC Platform: sales, stock, invoices and team in one application",
    description: "Sales, stock, invoices, team and messages in one application, on phones and computers, in French and English. Start for free.",
  },
  title: "Five fewer notebooks. One application.",
  lead: "DTSC Platform brings together your sales, stock, invoices, team and messages. It opens on phones and computers, in French and in English.",
  start: "Create a free account",
  demo: "Ask for a demonstration",
  subject: "DTSC Platform demonstration",
  screens: {
    title: "Look before you try",
    caption: "Actual DTSC Platform screens, with sample data.",
    dashboard: { title: "Dashboard", alt: "The DTSC Platform dashboard: pending actions, their due dates and the late ones." },
    stock: { title: "Inventory", alt: "The Inventory screen of DTSC Platform: items, available quantities and alerts." },
  },
  day: {
    title: "A day with DTSC Platform",
    items: [
      { hour: "7:30", title: "You open the dashboard", text: "What needs your approval, items at their minimum and late tasks are on the first screen." },
      { hour: "9:00", title: "The till opens", text: "Every sale leaves the stock as soon as it is recorded." },
      { hour: "11:00", title: "A purchase needs your approval", text: "You see who is asking, how much and why, then approve it from your phone." },
      { hour: "15:00", title: "A remote meeting", text: "You start the call in the application, with the people of your company." },
      { hour: "18:00", title: "The till closes", text: "The expected total is calculated. You count the money, and any difference shows." },
    ],
  },
  modules: {
    title: "You turn on what you need",
    items: [
      { title: "Sales and tills", text: "Quotes, invoices, receipts and several shops." },
      { title: "Stock and purchasing", text: "Goods in, goods out, orders and suppliers." },
      { title: "Customers and contracts", text: "Conversations, current offers and due dates." },
      { title: "Finance", text: "Expenses, payments, cash flow and accounting." },
      { title: "Team", text: "Staff, positions, attendance and payroll." },
      { title: "Projects and tasks", text: "Who does what, and by when." },
      { title: "Documents and reports", text: "Filed, shared and quick to find." },
      { title: "Assistant", text: "It reads, summarizes and prepares. You confirm." },
      { title: "Healthcare and pharmacy", text: "Tools made for clinics and pharmacies." },
    ],
    note: "Some modules require a specific plan.",
    prices: "See what each plan includes",
  },
  data: {
    title: "Your data stays yours",
    text: "You only allow us to host and display it so that the service can work.",
    terms: "Read the terms",
    items: [
      { title: "Every company has its own space", text: "It only opens to its active members." },
      { title: "People see what concerns them", text: "You set access rights according to positions." },
      { title: "No automatic payment", text: "A subscription is only renewed when you ask for it." },
      { title: "The assistant suggests, you decide", text: "A sensitive action waits for your confirmation." },
    ],
  },
  begin: {
    title: "Three steps to get started",
    items: [
      { title: "Create your account", text: "Individual discovery access is free." },
      { title: "Add your company", text: "Its name, its industry, then the people who work with you." },
      { title: "Put the icon on your screen", text: "Your browser offers to install the application." },
    ],
    guides: "Open the user guides",
  },
  questions: {
    title: "Before you start",
    items: [
      { question: "What if the connection is slow or cut?", answer: "A till prepared in advance can note sales while the network is down, then send them for checking when it comes back. The rest of the application needs the internet." },
      { question: "Can you bring in our Excel files?", answer: "Tell us what you have. Together we look at what can be brought in and what is better entered again properly." },
      { question: "What if DTSC Platform does not cover our trade?", answer: "We also build custom applications. We will tell you which of the two suits you." },
    ],
  },
};

export const platformCopy = { fr, en };
