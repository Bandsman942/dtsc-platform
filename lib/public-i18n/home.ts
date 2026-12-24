// Homepage wording. French and English keep the same keys, links and number of items (qa-public-english-content).
// The three registers are an example: the page says so next to them. Never replace them with a client's figures.
// The Console can publish others (lib/public-content): these ones are shown until then.
type LedgerRow = { label: string; first?: string; second?: string; result: string; signal?: string; tone?: "danger" | "warning" | "success"; firstWritten?: string; resultWritten?: string };
export type LedgerPage = { id: string; /** Set on an English page when the register is not translated yet. */ lang?: "fr"; tab: string; title: string; columns: [string, string, string, string]; rows: LedgerRow[] };
export type ClientNeed = { id: string; quote: string; name: string; answer: string; receive: string[]; href: string; link: string };

const frPages: LedgerPage[] = [
  { id: "cash", tab: "Caisse", title: "Caisse du 23 décembre", columns: ["Opération", "Entrée", "Sortie", "Solde USD"], rows: [
    { label: "Ventes du matin", first: "320", result: "320" },
    { label: "Ventes de midi", first: "410", result: "730" },
    { label: "Facture n° 118", first: "185", result: "915" },
    { label: "Carburant groupe", second: "60", result: "855", signal: "Sortie sans reçu", tone: "warning" },
    { label: "Ventes du soir", first: "325", result: "1 180" },
    { label: "Total du jour", first: "1 240", second: "60", result: "1 180", signal: "Erreur d’addition : 15 USD", tone: "danger", firstWritten: "1 225", resultWritten: "1 165" },
  ] },
  { id: "stock", tab: "Stock", title: "Stock de la pharmacie", columns: ["Article", "Entré", "Sorti", "Reste"], rows: [
    { label: "Paracétamol 500 mg", first: "100", second: "96", result: "4", signal: "À commander aujourd’hui", tone: "danger" },
    { label: "Gants, boîte de 100", first: "40", second: "29", result: "11", signal: "Bientôt épuisé", tone: "warning" },
    { label: "Sérum physiologique", first: "60", second: "22", result: "38" },
    { label: "Amoxicilline 500 mg", first: "80", second: "35", result: "45", signal: "Périme le 31 janvier", tone: "warning" },
    { label: "Seringues 5 ml", first: "200", second: "120", result: "80" },
    { label: "Articles à surveiller", result: "3", signal: "À commander cette semaine", tone: "success", resultWritten: "?" },
  ] },
  { id: "credit", tab: "Crédits", title: "Qui me doit combien", columns: ["Client", "Facturé", "Payé", "Reste USD"], rows: [
    { label: "Boutique A", first: "420", second: "300", result: "120", signal: "En retard de 12 jours", tone: "danger" },
    { label: "Cabinet B", first: "650", second: "650", result: "0" },
    { label: "Dépôt C", first: "900", second: "450", result: "450", signal: "À relancer", tone: "success" },
    { label: "École D", first: "280", second: "0", result: "280", signal: "Échéance vendredi", tone: "warning" },
    { label: "Atelier E", first: "150", second: "100", result: "50" },
    { label: "Total à recevoir", first: "2 400", second: "1 500", result: "900", signal: "30 USD oubliés dans le cahier", tone: "danger", resultWritten: "870" },
  ] },
];

const enPages: LedgerPage[] = [
  { id: "cash", tab: "Cash", title: "Cash book, 23 December", columns: ["Entry", "In", "Out", "Balance USD"], rows: [
    { label: "Morning sales", first: "320", result: "320" },
    { label: "Midday sales", first: "410", result: "730" },
    { label: "Invoice no. 118", first: "185", result: "915" },
    { label: "Generator fuel", second: "60", result: "855", signal: "Expense without a receipt", tone: "warning" },
    { label: "Evening sales", first: "325", result: "1,180" },
    { label: "Total for the day", first: "1,240", second: "60", result: "1,180", signal: "Adding error: 15 USD", tone: "danger", firstWritten: "1,225", resultWritten: "1,165" },
  ] },
  { id: "stock", tab: "Stock", title: "Pharmacy stock", columns: ["Item", "In", "Out", "Left"], rows: [
    { label: "Paracetamol 500 mg", first: "100", second: "96", result: "4", signal: "Order today", tone: "danger" },
    { label: "Gloves, box of 100", first: "40", second: "29", result: "11", signal: "Running low", tone: "warning" },
    { label: "Saline solution", first: "60", second: "22", result: "38" },
    { label: "Amoxicillin 500 mg", first: "80", second: "35", result: "45", signal: "Expires on 31 January", tone: "warning" },
    { label: "Syringes 5 ml", first: "200", second: "120", result: "80" },
    { label: "Items to watch", result: "3", signal: "Order this week", tone: "success", resultWritten: "?" },
  ] },
  { id: "credit", tab: "Credit", title: "Who owes me what", columns: ["Customer", "Billed", "Paid", "Due USD"], rows: [
    { label: "Shop A", first: "420", second: "300", result: "120", signal: "12 days late", tone: "danger" },
    { label: "Practice B", first: "650", second: "650", result: "0" },
    { label: "Warehouse C", first: "900", second: "450", result: "450", signal: "Send a reminder", tone: "success" },
    { label: "School D", first: "280", second: "0", result: "280", signal: "Due on Friday", tone: "warning" },
    { label: "Workshop E", first: "150", second: "100", result: "50" },
    { label: "Total to collect", first: "2,400", second: "1,500", result: "900", signal: "30 USD missing from the notebook", tone: "danger", resultWritten: "870" },
  ] },
];

const frNeeds: ClientNeed[] = [
  { id: "data", quote: "« Je découvre mes chiffres en fin de mois. »", name: "Données et tableaux de bord", answer: "Vos ventes, vos stocks et vos dépenses dans un tableau de bord, mis à jour chaque jour.",
    receive: ["Un tableau de bord pour le dirigeant", "La définition de chaque chiffre, écrite avec vous", "Un rapport qui se prépare tout seul", "Une séance pour apprendre à le lire"], href: "/bi-kpi", link: "Voir ce service" },
  { id: "ai", quote: "« On répond dix fois à la même question. »", name: "Intelligence artificielle", answer: "Un assistant répond aux demandes simples. Votre équipe garde les cas importants.",
    receive: ["Un assistant nourri par vos documents", "Un relais vers votre équipe", "Un relevé de ce qu’il sait et ne sait pas faire", "Des règles claires sur vos données"], href: "/ia-entreprise", link: "Voir ce service" },
  { id: "applications", quote: "« Tout est dans des fichiers Excel. »", name: "Applications sur mesure", answer: "Une application faite pour votre façon de travailler, sur téléphone et sur ordinateur.",
    receive: ["Une application pour votre métier", "Un espace pour vos clients", "Des formulaires à la place du papier", "Une prise en main avec vos équipes"], href: "/solutions", link: "Voir ce service" },
  { id: "audit", quote: "« Je perds de l’argent sans savoir où. »", name: "Audit et organisation", answer: "Nous suivons une opération du début à la fin et vous montrons où ça coince.",
    receive: ["Un rapport court et clair", "Le parcours réel de vos opérations", "Un plan d’action, du plus urgent au moins urgent", "Les chiffres à surveiller ensuite"], href: "/services#audit-optimisation", link: "Voir ce service" },
  { id: "training", quote: "« L’équipe n’utilise pas nos outils. »", name: "Formations", answer: "Des séances courtes, sur vos propres dossiers, jusqu’à ce que chacun soit à l’aise.",
    receive: ["Une formation adaptée à votre équipe", "Un support à garder", "Des exercices sur vos vrais dossiers", "Un point quelques semaines après"], href: "/services#formations", link: "Voir ce service" },
  { id: "marketing", quote: "« Personne ne nous trouve sur internet. »", name: "Marketing digital", answer: "Un site, des publications et des campagnes qui amènent de vraies demandes.",
    receive: ["Un calendrier de publications", "Les textes et les visuels", "Une campagne quand elle est utile", "Un point sur les demandes reçues"], href: "/services#marketing-digital", link: "Voir ce service" },
  { id: "printing", quote: "« Nos supports ne nous ressemblent pas. »", name: "Imprimerie numérique", answer: "Cartes, brochures et affiches imprimées avec la même image que votre site.",
    receive: ["Cartes et flyers", "Brochures", "Affiches et supports institutionnels", "Les fichiers prêts pour la prochaine impression"], href: "/services#imprimerie-numerique", link: "Voir ce service" },
  { id: "expert", quote: "« Je ne sais pas par où commencer. »", name: "Parler à un expert", answer: "Racontez-nous une journée de travail. Nous repérons avec vous le premier point à régler.",
    receive: ["Un premier échange", "Une réponse claire, même si vous n’avez pas besoin de nous", "Une proposition écrite"], href: "/contact", link: "Nous écrire" },
];

const enNeeds: ClientNeed[] = [
  { id: "data", quote: "“I only see my figures at the end of the month.”", name: "Data and dashboards", answer: "Your sales, stock and expenses in one dashboard, updated every day.",
    receive: ["A dashboard for the manager", "A definition of every figure, written with you", "A report that prepares itself", "A session to learn how to read it"], href: "/bi-kpi", link: "See this service" },
  { id: "ai", quote: "“We answer the same question ten times.”", name: "Artificial intelligence", answer: "An assistant answers the simple requests. Your team keeps the cases that matter.",
    receive: ["An assistant that works from your documents", "A handover to your team", "A record of what it can and cannot do", "Clear rules for your data"], href: "/ia-entreprise", link: "See this service" },
  { id: "applications", quote: "“Everything is in Excel files.”", name: "Custom applications", answer: "An application built around the way you work, on phones and computers.",
    receive: ["An application for your trade", "A space for your customers", "Forms instead of paper", "Hands-on training with your teams"], href: "/solutions", link: "See this service" },
  { id: "audit", quote: "“I am losing money and I cannot see where.”", name: "Audit and organization", answer: "We follow one operation from start to finish and show you where it gets stuck.",
    receive: ["A short, clear report", "The path your operations really take", "An action plan, most urgent first", "The figures to watch afterwards"], href: "/services#audit-optimisation", link: "See this service" },
  { id: "training", quote: "“The team does not use our tools.”", name: "Training", answer: "Short sessions, on your own files, until everyone is comfortable.",
    receive: ["Training suited to your team", "A guide to keep", "Exercises on your real files", "A check-in a few weeks later"], href: "/services#formations", link: "See this service" },
  { id: "marketing", quote: "“Nobody finds us online.”", name: "Digital marketing", answer: "A website, posts and campaigns that bring real enquiries.",
    receive: ["A publishing calendar", "The texts and the visuals", "A campaign when it is useful", "A review of the enquiries received"], href: "/services#marketing-digital", link: "See this service" },
  { id: "printing", quote: "“Our printed materials do not look like us.”", name: "Digital printing", answer: "Cards, brochures and posters printed with the same look as your website.",
    receive: ["Cards and flyers", "Brochures", "Posters and corporate materials", "Files ready for the next print run"], href: "/services#imprimerie-numerique", link: "See this service" },
  { id: "expert", quote: "“I do not know where to start.”", name: "Talk to an expert", answer: "Tell us about a day at work. Together we find the first thing to fix.",
    receive: ["A first conversation", "A clear answer, even if you do not need us", "A written proposal"], href: "/contact", link: "Write to us" },
];

const fr = {
  metadata: {
    title: "Du cahier et d’Excel à des chiffres à jour",
    description: "À Kinshasa, DTSC aide les entreprises, les cliniques et les pharmacies à suivre leur caisse, leur stock et leurs factures : tableaux de bord, applications, IA, formations et DTSC Platform.",
  },
  hero: {
    title: ["Votre cahier note.", "DTSC vous prévient."],
    lead: "À Kinshasa, nous aidons les entreprises, les cliniques et les pharmacies à passer du papier et d’Excel à des chiffres à jour, sur téléphone et sur ordinateur.",
    action: "Parler à un expert",
  },
  ledger: {
    label: "Registres d’exemple",
    choose: "Registre à montrer",
    example: "Exemple, données fictives",
    signals: "Ce que DTSC vous signale",
    ruler: "Faites descendre la règle",
    play: "Lecture",
    pause: "Pause",
    pages: frPages,
  },
  needs: { title: "Dites-nous ce qui coince. Nous avons la page qu’il faut.", receive: "Ce que vous recevez", items: frNeeds },
  platform: {
    title: "DTSC Platform remplace cinq cahiers par une application",
    items: [
      { before: "Cahier de caisse", after: "Ventes", text: "Chaque ticket compté, chaque boutique visible" },
      { before: "Cahier de stock", after: "Stocks", text: "Une alerte avant la rupture" },
      { before: "Facturier à souches", after: "Factures", text: "Payées, en retard, à relancer" },
      { before: "Cahier de présence", after: "Équipe", text: "Horaires et tâches de chacun" },
      { before: "Groupe de discussion", after: "Messages", text: "Les échanges de travail au même endroit" },
    ],
    screen: "L’écran Stock de DTSC Platform : articles, quantités disponibles et alertes.",
    caption: "Écran réel de DTSC Platform, avec des données d’exemple.",
    prices: "Voir les prix",
    open: "Ouvrir DTSC Platform",
    help: "Vous l’utilisez déjà ?",
    install: "L’installer sur un autre appareil",
  },
  industries: {
    title: "Chaque métier a son cahier. Nous connaissons les vôtres.",
    items: [
      { id: "health", quote: "« Le médicament manque, et on l’apprend devant le patient. »", name: "Santé et pharmacies", text: "Dates de péremption, ruptures, caisse et dossiers patients suivis sans cahier." },
      { id: "retail", quote: "« Trois caisses, trois totaux. Lequel est le bon ? »", name: "Commerce et distribution", text: "Plusieurs boutiques et plusieurs caisses, en dollars et en francs congolais." },
      { id: "insurance", quote: "« Un contrat expire et personne n’a appelé le client. »", name: "Assurances", text: "Contrats à renouveler, sinistres en attente et factures médicales à contrôler." },
    ],
    all: "Voir les sept secteurs",
  },
  method: {
    title: "Nous avons construit l’outil que nous voulions utiliser",
    text: "DTSC Platform est née de nos propres besoins : gérer les ventes, les équipes et les documents sans passer d’une application à l’autre. Elle est en service, en français et en anglais.",
    projects: "Voir les réalisations",
    stepsTitle: "Comment ça se passe",
    steps: [
      { title: "Nous écoutons", text: "Un premier échange pour comprendre votre journée." },
      { title: "Nous proposons", text: "Une page claire : quoi, en combien de temps, à quel prix." },
      { title: "Nous construisons", text: "Vous essayez une première version, puis nous corrigeons avec vous." },
      { title: "Nous restons", text: "Vos équipes sont formées et savent qui appeler." },
    ],
  },
};

const en: typeof fr = {
  metadata: {
    title: "From paper and Excel to up-to-date figures",
    description: "In Kinshasa, DTSC helps companies, clinics and pharmacies keep track of their cash, stock and invoices: dashboards, applications, AI, training and DTSC Platform.",
  },
  hero: {
    title: ["Your notebook records.", "DTSC warns you."],
    lead: "In Kinshasa, we help companies, clinics and pharmacies move from paper and Excel to up-to-date figures, on phones and computers.",
    action: "Talk to an expert",
  },
  ledger: {
    label: "Sample registers",
    choose: "Register to show",
    example: "Example with fictional data",
    signals: "What DTSC points out",
    ruler: "Slide the ruler down",
    play: "Play",
    pause: "Pause",
    pages: enPages,
  },
  needs: { title: "Tell us what is not working. We have the right page.", receive: "What you receive", items: enNeeds },
  platform: {
    title: "DTSC Platform replaces five notebooks with one application",
    items: [
      { before: "Cash book", after: "Sales", text: "Every receipt counted, every shop visible" },
      { before: "Stock book", after: "Inventory", text: "An alert before you run out" },
      { before: "Invoice pad", after: "Invoices", text: "Paid, late, to follow up" },
      { before: "Attendance book", after: "Team", text: "Everyone’s hours and tasks" },
      { before: "Group chat", after: "Messages", text: "Work conversations in one place" },
    ],
    screen: "The Inventory screen of DTSC Platform: items, available quantities and alerts.",
    caption: "Actual DTSC Platform screen, with sample data.",
    prices: "See the prices",
    open: "Open DTSC Platform",
    help: "Already using it?",
    install: "Install it on another device",
  },
  industries: {
    title: "Every trade has its notebook. We know yours.",
    items: [
      { id: "health", quote: "“The medicine is out of stock, and we find out in front of the patient.”", name: "Healthcare and pharmacies", text: "Expiry dates, shortages, cash and patient files, followed without a notebook." },
      { id: "retail", quote: "“Three tills, three totals. Which one is right?”", name: "Retail and distribution", text: "Several shops and several tills, in US dollars and Congolese francs." },
      { id: "insurance", quote: "“A contract expires and nobody called the client.”", name: "Insurance", text: "Contracts to renew, pending claims and medical bills to check." },
    ],
    all: "See the seven industries",
  },
  method: {
    title: "We built the tool we wanted to use",
    text: "DTSC Platform grew out of our own needs: managing sales, teams and documents without jumping between applications. It is in service, in French and in English.",
    projects: "See our work",
    stepsTitle: "How it works",
    steps: [
      { title: "We listen", text: "A first conversation to understand your day." },
      { title: "We propose", text: "One clear page: what, how long, at what price." },
      { title: "We build", text: "You try a first version, then we adjust it with you." },
      { title: "We stay", text: "Your teams are trained and know who to call." },
    ],
  },
};

export const publicHomeCopy = { fr, en };
