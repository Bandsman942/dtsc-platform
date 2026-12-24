// The seven DTSC services: one page each, one line on /services, one sentence on the home page.
// French and English keep the same keys and number of items (qa-public-english-content).
// Every sample is fictional and says so on the page. A usual delay, a starting price or a real example is entered in the Console, never here.
import type { ServiceId } from "@/lib/public-urls";

export type SampleRow = { cells: [string, string, string]; tone?: "danger" | "warning" | "success" };
export type PublicService = {
  id: ServiceId;
  /** What the client says today, between quotation marks. */
  quote: string;
  name: string;
  answer: string;
  description: string;
  receive: [string, string, string, string];
  changes: Array<{ before: string; after: string }>;
  sample: { title: string; columns: [string, string, string]; rows: SampleRow[] };
  tasks: string[];
  questions: Array<{ question: string; answer: string }>;
};

const frItems: PublicService[] = [
  {
    id: "data", quote: "« Je découvre mes chiffres en fin de mois. »", name: "Données et tableaux de bord",
    answer: "Vos ventes, vos stocks et vos dépenses dans un tableau de bord, mis à jour chaque jour.",
    description: "DTSC réunit vos ventes, vos stocks et vos dépenses dans un tableau de bord clair, avec des chiffres définis une fois pour toutes.",
    receive: ["Un tableau de bord pour le dirigeant", "La définition de chaque chiffre, écrite avec vous", "Un rapport qui se prépare tout seul", "Une séance pour apprendre à le lire"],
    changes: [
      { before: "Le rapport arrive le 5 du mois suivant", after: "Les chiffres de la veille vous attendent le matin" },
      { before: "Trois fichiers donnent trois totaux", after: "Un seul chiffre, défini une fois pour toutes" },
      { before: "On discute du calcul", after: "On discute de la décision" },
    ],
    sample: { title: "Les boutiques, hier soir", columns: ["Boutique", "Ventes USD", "À regarder"], rows: [
      { cells: ["Boutique A", "1 240", "Meilleure journée du mois"], tone: "success" },
      { cells: ["Boutique B", "860", "Deux articles en rupture"], tone: "warning" },
      { cells: ["Boutique C", "310", "Moitié d’un jeudi habituel"], tone: "danger" },
      { cells: ["Total", "2 410", "Trois caisses fermées sur trois"] },
    ] },
    tasks: ["Les ventes par boutique", "La trésorerie", "Les ruptures de stock", "Les factures en retard"],
    questions: [
      { question: "Faut-il abandonner nos fichiers Excel ?", answer: "Pas tout de suite. Nous partons de ce que vous avez, et nous corrigeons ce qui fausse les totaux." },
      { question: "Nos données sont incomplètes. Est-ce un problème ?", answer: "C’est courant. Nous commençons par un domaine fiable, les ventes par exemple, puis nous ajoutons le reste." },
    ],
  },
  {
    id: "ai", quote: "« On répond dix fois à la même question. »", name: "Intelligence artificielle",
    answer: "Un assistant répond aux demandes simples. Votre équipe garde les cas importants.",
    description: "Un assistant qui répond à partir de vos documents, passe la main à votre équipe et ne décide jamais à votre place.",
    receive: ["Un assistant nourri par vos documents", "Un relais vers votre équipe", "Un relevé de ce qu’il sait et ne sait pas faire", "Des règles claires sur vos données"],
    changes: [
      { before: "Le client attend qu’un agent se libère", after: "Il a tout de suite une première réponse" },
      { before: "Personne ne retrouve la bonne procédure", after: "L’assistant la cite et indique le document" },
      { before: "On craint les erreurs de la machine", after: "Une personne valide tout ce qui engage l’entreprise" },
    ],
    sample: { title: "Les questions de ce matin", columns: ["Le client écrit", "L’assistant répond", "La suite"], rows: [
      { cells: ["Êtes-vous ouverts samedi ?", "Oui, de 8 h à 13 h", "Répondu"], tone: "success" },
      { cells: ["Où est ma commande ?", "Elle est partie hier", "Répondu"], tone: "success" },
      { cells: ["Je veux être remboursé", "Un collègue vous rappelle", "Transmis à l’équipe"], tone: "warning" },
      { cells: ["Faites-vous crédit ?", "Je n’ai pas cette réponse", "Règle à préciser"], tone: "danger" },
    ] },
    tasks: ["Les questions des clients", "La recherche dans vos documents", "Le résumé des demandes", "Le repérage des anomalies"],
    questions: [
      { question: "L’assistant peut-il se tromper ?", answer: "Oui. C’est pourquoi il répond à partir de documents que vous avez validés, et passe la main quand il ne sait pas." },
      { question: "Qui voit nos documents ?", answer: "Les personnes que vous autorisez. Les droits sont fixés avec vous avant la mise en service." },
    ],
  },
  {
    id: "applications", quote: "« Tout est dans des fichiers Excel. »", name: "Applications sur mesure",
    answer: "Une application faite pour votre façon de travailler, sur téléphone et sur ordinateur.",
    description: "Une application construite autour de votre métier : demandes, validations, clients et suivi, sur téléphone et sur ordinateur.",
    receive: ["Une application pour votre métier", "Un espace pour vos clients", "Des formulaires à la place du papier", "Une prise en main avec vos équipes"],
    changes: [
      { before: "La même information est saisie trois fois", after: "Elle est saisie une fois et sert partout" },
      { before: "On ne sait plus qui a validé", after: "Chaque accord porte un nom et une date" },
      { before: "Le fichier est sur l’ordinateur d’un absent", after: "L’information est au même endroit pour tous" },
    ],
    sample: { title: "Les demandes d’achat du jour", columns: ["Demande", "Montant USD", "Où elle en est"], rows: [
      { cells: ["Papier et encre", "45", "Acceptée à 9 h 12"], tone: "success" },
      { cells: ["Pneus du camion", "380", "Attend la direction"], tone: "warning" },
      { cells: ["Carburant du groupe", "120", "Acceptée à 10 h 40"], tone: "success" },
      { cells: ["Climatiseur", "640", "Refusée, devis manquant"], tone: "danger" },
    ] },
    tasks: ["Le suivi des clients", "Un espace client", "Les demandes et les validations", "La gestion interne"],
    questions: [
      { question: "Et si DTSC Platform suffit ?", answer: "Nous vous le dirons. Une application sur mesure se justifie quand votre métier a des règles qu’aucun outil ne respecte." },
      { question: "Peut-on commencer petit ?", answer: "Oui. Vous essayez une première version avec quelques personnes avant d’aller plus loin." },
    ],
  },
  {
    id: "audit", quote: "« Je perds de l’argent sans savoir où. »", name: "Audit et organisation",
    answer: "Nous suivons une opération du début à la fin et vous montrons où ça coince.",
    description: "Nous suivons vos opérations du début à la fin, chiffrons les pertes et vous remettons un plan d’action, du plus urgent au moins urgent.",
    receive: ["Un rapport court et clair", "Le parcours réel de vos opérations", "Un plan d’action, du plus urgent au moins urgent", "Les chiffres à surveiller ensuite"],
    changes: [
      { before: "On soupçonne tout le monde", after: "On sait à quelle étape l’argent se perd" },
      { before: "On achète un logiciel de plus", after: "On règle d’abord ce qui ne coûte rien" },
      { before: "Les pertes sont une impression", after: "Les pertes ont un montant" },
    ],
    sample: { title: "Une facture, de la livraison à l’argent", columns: ["Étape", "Attente", "Pourquoi"], rows: [
      { cells: ["Livraison signée", "Aucune", "Le client signe sur place"], tone: "success" },
      { cells: ["Facture préparée", "6 jours", "Le bon reste dans le camion"], tone: "danger" },
      { cells: ["Facture envoyée", "2 jours", "Une seule personne a le cachet"], tone: "warning" },
      { cells: ["Client relancé", "19 jours", "Personne n’en est chargé"], tone: "danger" },
    ] },
    tasks: ["Les pertes de stock", "Les délais de facturation", "Le parcours d’un client", "Les achats"],
    questions: [
      { question: "L’audit va-t-il gêner le travail ?", answer: "Très peu. Nous observons, nous posons des questions et nous consultons vos documents." },
      { question: "Devons-nous ensuite travailler avec vous ?", answer: "Non. Le rapport vous appartient, et vous pouvez l’appliquer seuls." },
    ],
  },
  {
    id: "training", quote: "« L’équipe n’utilise pas nos outils. »", name: "Formations",
    answer: "Des séances courtes, sur vos propres dossiers, jusqu’à ce que chacun soit à l’aise.",
    description: "Des formations courtes sur vos propres dossiers : lire un tableau de bord, bien utiliser l’IA, Excel et DTSC Platform.",
    receive: ["Une formation adaptée à votre équipe", "Un support à garder", "Des exercices sur vos vrais dossiers", "Un point quelques semaines après"],
    changes: [
      { before: "Une seule personne sait se servir de l’outil", after: "Chacun fait sa part" },
      { before: "La formation est oubliée en deux semaines", after: "Un support reste sur le bureau" },
      { before: "On revient au cahier", after: "Le cahier reste fermé" },
    ],
    sample: { title: "Une matinée de formation", columns: ["Exercice", "Heure", "Avec quoi"], rows: [
      { cells: ["Lire votre tableau de bord", "8 h 30", "Vos ventes de la semaine"] },
      { cells: ["Trouver une erreur de caisse", "9 h 30", "Une de vos feuilles"] },
      { cells: ["Préparer une commande", "10 h 45", "Votre liste de stock"] },
      { cells: ["Refaire seul, sans aide", "11 h 45", "Le support à garder"], tone: "success" },
    ] },
    tasks: ["Lire un tableau de bord", "Bien utiliser l’IA", "Excel au quotidien", "La prise en main de DTSC Platform"],
    questions: [
      { question: "Faut-il être à l’aise avec l’informatique ?", answer: "Non. Nous adaptons le rythme et le vocabulaire aux personnes présentes." },
      { question: "Pouvez-vous venir chez nous ?", answer: "Dites-nous où vous êtes et combien vous serez. Nous vous proposerons la formule qui convient." },
    ],
  },
  {
    id: "marketing", quote: "« Personne ne nous trouve sur internet. »", name: "Marketing digital",
    answer: "Un site, des publications et des campagnes qui amènent de vraies demandes.",
    description: "Site, publications et campagnes suivies par le nombre de demandes reçues, avec des textes et des visuels qui vous ressemblent.",
    receive: ["Un calendrier de publications", "Les textes et les visuels", "Une campagne quand elle est utile", "Un point sur les demandes reçues"],
    changes: [
      { before: "On publie quand on y pense", after: "Les publications suivent un calendrier" },
      { before: "On compte les mentions « J’aime »", after: "On compte les demandes de clients" },
      { before: "Chaque visuel a son style", after: "On vous reconnaît du premier coup d’œil" },
    ],
    sample: { title: "La semaine de publications", columns: ["Publication", "Jour", "Ce qu’on en attend"], rows: [
      { cells: ["Le produit de la semaine", "Lundi", "Des messages WhatsApp"] },
      { cells: ["Une question de client, et la réponse", "Mercredi", "De la confiance"] },
      { cells: ["Les horaires du week-end", "Vendredi", "Des visites"] },
      { cells: ["Le point de la semaine", "Dimanche", "14 demandes reçues"], tone: "success" },
    ] },
    tasks: ["Les réseaux sociaux", "Un site de présentation", "Le lancement d’une offre", "L’image de marque"],
    questions: [
      { question: "Gérez-vous aussi nos pages ?", answer: "Oui, si vous le souhaitez. Vous validez les publications avant leur mise en ligne." },
      { question: "En combien de temps voit-on un effet ?", answer: "Cela dépend de votre marché. Nous fixons ensemble ce que nous suivrons, dès le départ." },
    ],
  },
  {
    id: "printing", quote: "« Nos supports ne nous ressemblent pas. »", name: "Imprimerie numérique",
    answer: "Cartes, brochures et affiches imprimées avec la même image que votre site.",
    description: "Cartes de visite, brochures, affiches et supports institutionnels, avec une maquette validée avant l’impression.",
    receive: ["Cartes et flyers", "Brochures", "Affiches et supports institutionnels", "Les fichiers prêts pour la prochaine impression"],
    changes: [
      { before: "Le logo change d’un support à l’autre", after: "Le même logo et les mêmes couleurs partout" },
      { before: "On découvre la faute après l’impression", after: "Vous validez une maquette avant" },
      { before: "On repart de zéro à chaque commande", after: "Vos fichiers sont prêts à resservir" },
    ],
    sample: { title: "Avant de lancer l’impression", columns: ["Support", "Format", "Contrôle"], rows: [
      { cells: ["Carte de visite", "85 × 55 mm", "Numéro vérifié"], tone: "success" },
      { cells: ["Brochure", "A5, 8 pages", "Prix à confirmer"], tone: "warning" },
      { cells: ["Affiche", "A2", "Maquette validée"], tone: "success" },
      { cells: ["Banderole", "200 × 60 cm", "Logo flou, à redessiner"], tone: "danger" },
    ] },
    tasks: ["Les cartes de visite", "La brochure de l’entreprise", "L’affiche d’un événement", "Un support de formation"],
    questions: [
      { question: "Pouvez-vous reprendre notre logo actuel ?", answer: "Oui, si vous avez le fichier d’origine. Sinon, nous le redessinons à l’identique." },
      { question: "Y a-t-il une quantité minimale ?", answer: "Elle dépend du support. Indiquez-nous la quantité, et nous vous répondons avec un prix." },
    ],
  },
];

const enItems: PublicService[] = [
  {
    id: "data", quote: "“I only see my figures at the end of the month.”", name: "Data and dashboards",
    answer: "Your sales, stock and expenses in one dashboard, updated every day.",
    description: "DTSC brings your sales, stock and expenses into one clear dashboard, with every figure defined once and for all.",
    receive: ["A dashboard for the manager", "A definition of every figure, written with you", "A report that prepares itself", "A session to learn how to read it"],
    changes: [
      { before: "The report arrives on the 5th of the next month", after: "Yesterday’s figures are waiting in the morning" },
      { before: "Three files give three totals", after: "One figure, defined once and for all" },
      { before: "The meeting is about the calculation", after: "The meeting is about the decision" },
    ],
    sample: { title: "The shops, last night", columns: ["Shop", "Sales USD", "To look at"], rows: [
      { cells: ["Shop A", "1,240", "Best day of the month"], tone: "success" },
      { cells: ["Shop B", "860", "Two items out of stock"], tone: "warning" },
      { cells: ["Shop C", "310", "Half a usual Thursday"], tone: "danger" },
      { cells: ["Total", "2,410", "Three tills closed out of three"] },
    ] },
    tasks: ["Sales by shop", "Cash flow", "Stock shortages", "Late invoices"],
    questions: [
      { question: "Do we have to give up our Excel files?", answer: "Not right away. We start from what you have, and fix what makes the totals wrong." },
      { question: "Our data is incomplete. Is that a problem?", answer: "It is common. We start with one reliable area, such as sales, then add the rest." },
    ],
  },
  {
    id: "ai", quote: "“We answer the same question ten times.”", name: "Artificial intelligence",
    answer: "An assistant answers the simple requests. Your team keeps the cases that matter.",
    description: "An assistant that answers from your documents, hands over to your team and never decides for you.",
    receive: ["An assistant that works from your documents", "A handover to your team", "A record of what it can and cannot do", "Clear rules for your data"],
    changes: [
      { before: "The customer waits for someone to be free", after: "They get a first answer at once" },
      { before: "Nobody can find the right procedure", after: "The assistant quotes it and names the document" },
      { before: "We are afraid of the machine’s mistakes", after: "A person approves anything that commits the company" },
    ],
    sample: { title: "This morning’s questions", columns: ["The customer writes", "The assistant answers", "What next"], rows: [
      { cells: ["Are you open on Saturday?", "Yes, from 8 am to 1 pm", "Answered"], tone: "success" },
      { cells: ["Where is my order?", "It left yesterday", "Answered"], tone: "success" },
      { cells: ["I want a refund", "A colleague will call you", "Passed to the team"], tone: "warning" },
      { cells: ["Do you sell on credit?", "I do not have that answer", "Rule to be written"], tone: "danger" },
    ] },
    tasks: ["Customers’ questions", "Searching your documents", "Summaries of requests", "Spotting anomalies"],
    questions: [
      { question: "Can the assistant be wrong?", answer: "Yes. That is why it answers from documents you have approved, and hands over when it does not know." },
      { question: "Who sees our documents?", answer: "The people you authorize. We set the access rights with you before the service starts." },
    ],
  },
  {
    id: "applications", quote: "“Everything is in Excel files.”", name: "Custom applications",
    answer: "An application built around the way you work, on phones and computers.",
    description: "An application built around your trade: requests, approvals, customers and follow-up, on phones and computers.",
    receive: ["An application for your trade", "A space for your customers", "Forms instead of paper", "Hands-on training with your teams"],
    changes: [
      { before: "The same information is typed three times", after: "It is typed once and used everywhere" },
      { before: "Nobody remembers who approved it", after: "Every approval has a name and a date" },
      { before: "The file is on the computer of someone who is away", after: "The information is in one place for everyone" },
    ],
    sample: { title: "Today’s purchase requests", columns: ["Request", "Amount USD", "Where it stands"], rows: [
      { cells: ["Paper and ink", "45", "Approved at 9:12"], tone: "success" },
      { cells: ["Truck tyres", "380", "Waiting for management"], tone: "warning" },
      { cells: ["Generator fuel", "120", "Approved at 10:40"], tone: "success" },
      { cells: ["Air conditioner", "640", "Refused, quote missing"], tone: "danger" },
    ] },
    tasks: ["Following customers", "A customer area", "Requests and approvals", "Internal management"],
    questions: [
      { question: "What if DTSC Platform is enough?", answer: "We will tell you. A custom application makes sense when your trade has rules that no existing tool follows." },
      { question: "Can we start small?", answer: "Yes. You try a first version with a few people before going further." },
    ],
  },
  {
    id: "audit", quote: "“I am losing money and I cannot see where.”", name: "Audit and organization",
    answer: "We follow one operation from start to finish and show you where it gets stuck.",
    description: "We follow your operations from start to finish, put a figure on the losses and give you an action plan, most urgent first.",
    receive: ["A short, clear report", "The path your operations really take", "An action plan, most urgent first", "The figures to watch afterwards"],
    changes: [
      { before: "Everyone is a suspect", after: "You know at which step the money is lost" },
      { before: "We buy one more piece of software", after: "We first fix what costs nothing" },
      { before: "The losses are a feeling", after: "The losses have an amount" },
    ],
    sample: { title: "One invoice, from delivery to payment", columns: ["Step", "Wait", "Why"], rows: [
      { cells: ["Delivery signed", "None", "The customer signs on the spot"], tone: "success" },
      { cells: ["Invoice prepared", "6 days", "The delivery note stays in the truck"], tone: "danger" },
      { cells: ["Invoice sent", "2 days", "Only one person has the stamp"], tone: "warning" },
      { cells: ["Customer reminded", "19 days", "Nobody is in charge of it"], tone: "danger" },
    ] },
    tasks: ["Stock losses", "Billing delays", "A customer’s journey", "Purchasing"],
    questions: [
      { question: "Will the audit get in the way of our work?", answer: "Very little. We observe, ask questions and read your documents." },
      { question: "Do we then have to work with you?", answer: "No. The report belongs to you, and you can apply it on your own." },
    ],
  },
  {
    id: "training", quote: "“The team does not use our tools.”", name: "Training",
    answer: "Short sessions, on your own files, until everyone is comfortable.",
    description: "Short training sessions on your own files: reading a dashboard, using AI well, Excel and DTSC Platform.",
    receive: ["Training suited to your team", "A guide to keep", "Exercises on your real files", "A check-in a few weeks later"],
    changes: [
      { before: "Only one person knows how to use the tool", after: "Everyone does their share" },
      { before: "The training is forgotten in two weeks", after: "A guide stays on the desk" },
      { before: "People go back to the notebook", after: "The notebook stays closed" },
    ],
    sample: { title: "A morning of training", columns: ["Exercise", "Time", "With what"], rows: [
      { cells: ["Read your dashboard", "8:30", "Your sales of the week"] },
      { cells: ["Find an error in the cash book", "9:30", "One of your sheets"] },
      { cells: ["Prepare an order", "10:45", "Your stock list"] },
      { cells: ["Do it again without help", "11:45", "The guide to keep"], tone: "success" },
    ] },
    tasks: ["Reading a dashboard", "Using AI well", "Everyday Excel", "Getting started with DTSC Platform"],
    questions: [
      { question: "Do people need to be good with computers?", answer: "No. We adapt the pace and the words to the people in the room." },
      { question: "Can you come to us?", answer: "Tell us where you are and how many of you will attend. We will suggest what fits." },
    ],
  },
  {
    id: "marketing", quote: "“Nobody finds us online.”", name: "Digital marketing",
    answer: "A website, posts and campaigns that bring real enquiries.",
    description: "Website, posts and campaigns measured by the enquiries they bring, with texts and visuals that look like you.",
    receive: ["A publishing calendar", "The texts and the visuals", "A campaign when it is useful", "A review of the enquiries received"],
    changes: [
      { before: "We post when we think of it", after: "Posts follow a calendar" },
      { before: "We count the likes", after: "We count the customer enquiries" },
      { before: "Every visual has its own style", after: "People recognize you at first glance" },
    ],
    sample: { title: "The week’s posts", columns: ["Post", "Day", "What we expect"], rows: [
      { cells: ["The product of the week", "Monday", "WhatsApp messages"] },
      { cells: ["A customer’s question, and the answer", "Wednesday", "Trust"] },
      { cells: ["Weekend opening hours", "Friday", "Visits"] },
      { cells: ["Review of the week", "Sunday", "14 enquiries received"], tone: "success" },
    ] },
    tasks: ["Social media", "A company website", "The launch of an offer", "Brand image"],
    questions: [
      { question: "Do you also run our pages?", answer: "Yes, if you wish. You approve the posts before they go online." },
      { question: "How long before we see an effect?", answer: "It depends on your market. We agree from the start on what we will follow." },
    ],
  },
  {
    id: "printing", quote: "“Our printed materials do not look like us.”", name: "Digital printing",
    answer: "Cards, brochures and posters printed with the same look as your website.",
    description: "Business cards, brochures, posters and corporate materials, with a proof you approve before printing.",
    receive: ["Cards and flyers", "Brochures", "Posters and corporate materials", "Files ready for the next print run"],
    changes: [
      { before: "The logo changes from one item to the next", after: "The same logo and the same colours everywhere" },
      { before: "We find the mistake after printing", after: "You approve a proof first" },
      { before: "We start from scratch with every order", after: "Your files are ready to use again" },
    ],
    sample: { title: "Before we print", columns: ["Item", "Size", "Check"], rows: [
      { cells: ["Business card", "85 × 55 mm", "Phone number checked"], tone: "success" },
      { cells: ["Brochure", "A5, 8 pages", "Prices to confirm"], tone: "warning" },
      { cells: ["Poster", "A2", "Proof approved"], tone: "success" },
      { cells: ["Banner", "200 × 60 cm", "Blurred logo, to redraw"], tone: "danger" },
    ] },
    tasks: ["Business cards", "The company brochure", "An event poster", "Training materials"],
    questions: [
      { question: "Can you use our current logo?", answer: "Yes, if you have the original file. Otherwise, we redraw it exactly as it is." },
      { question: "Is there a minimum quantity?", answer: "It depends on the item. Tell us the quantity, and we answer with a price." },
    ],
  },
];

const fr = {
  metadata: {
    title: "Services : données, IA, applications, audit, formations, marketing, impression",
    description: "Sept services de DTSC à Kinshasa. Partez de ce qui vous bloque, et lisez ce que vous recevez, ce qui change et comment commencer.",
  },
  title: "Sept services. Un seul point de départ : ce qui vous bloque.",
  lead: "Vous n’avez pas à choisir un outil. Trouvez la phrase qui vous ressemble, et lisez ce que nous ferions à votre place.",
  see: "Voir ce service",
  rules: {
    title: "On ne vous vend pas les sept",
    text: "Commencez par un seul service, sur un seul problème. Si un cahier bien tenu suffit, nous vous le dirons.",
    items: [
      { title: "Un problème à la fois", text: "Nous commençons par ce qui vous coûte le plus cher ou vous prend le plus de temps." },
      { title: "Un prix avant de commencer", text: "Vous recevez une proposition écrite : ce que nous livrons, quand, et pour combien." },
      { title: "Une première version à essayer", text: "Vous l’utilisez avec votre équipe, puis nous corrigeons." },
      { title: "Une équipe formée", text: "Le travail n’est pas fini tant que vos collaborateurs ne s’en servent pas seuls." },
    ],
  },
  page: {
    all: "Tous les services",
    propose: "Demander une proposition",
    choose: "Les sept services",
    changes: { title: "Ce qui change dans votre semaine", before: "Aujourd’hui", after: "Avec DTSC" },
    receive: "Ce que vous recevez",
    example: "Exemple, données fictives",
    tasks: "Ce que vous pouvez nous confier",
    facts: { title: "En pratique", delay: "Délai habituel", price: "Prix de départ", example: "Un exemple réel" },
    questions: "Avant de nous appeler",
    common: [
      { question: "Combien ça coûte ?", answer: "Le prix dépend du nombre de personnes, de boutiques ou de documents. Après un premier échange, vous recevez un montant écrit, et rien ne commence avant votre accord." },
      { question: "Combien de temps faut-il ?", answer: "Le délai est écrit dans la proposition, étape par étape. Vous essayez une première version avant la fin du travail." },
    ],
    next: "Service suivant",
  },
  items: frItems,
};

const en: typeof fr = {
  metadata: {
    title: "Services: data, AI, applications, audit, training, marketing, printing",
    description: "Seven DTSC services in Kinshasa. Start from what is holding you back, and read what you receive, what changes and how to begin.",
  },
  title: "Seven services. One starting point: what is holding you back.",
  lead: "You do not have to choose a tool. Find the sentence that sounds like you, and read what we would do in your place.",
  see: "See this service",
  rules: {
    title: "We will not sell you all seven",
    text: "Start with one service, on one problem. If a well-kept notebook is enough, we will tell you.",
    items: [
      { title: "One problem at a time", text: "We start with what costs you the most money or takes the most time." },
      { title: "A price before we start", text: "You receive a written proposal: what we deliver, when, and for how much." },
      { title: "A first version to try", text: "You use it with your team, then we adjust it." },
      { title: "A trained team", text: "The work is not finished until your staff use it on their own." },
    ],
  },
  page: {
    all: "All services",
    propose: "Ask for a proposal",
    choose: "The seven services",
    changes: { title: "What changes in your week", before: "Today", after: "With DTSC" },
    receive: "What you receive",
    example: "Example with fictional data",
    tasks: "What you can hand over to us",
    facts: { title: "In practice", delay: "Usual time", price: "Starting price", example: "A real example" },
    questions: "Before you call us",
    common: [
      { question: "How much does it cost?", answer: "The price depends on the number of people, shops or documents. After a first conversation, you receive a written amount, and nothing starts without your approval." },
      { question: "How long does it take?", answer: "The schedule is written in the proposal, step by step. You try a first version before the work is finished." },
    ],
    next: "Next service",
  },
  items: enItems,
};

export const servicesCopy = { fr, en };
