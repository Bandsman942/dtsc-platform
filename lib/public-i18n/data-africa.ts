// Report « Data en Afrique ». Each figure carries its source: change both together, never one alone.
const sources = [
  { id: "ifc", href: "https://www.ifc.org/en/pressroom/2024/ifc-report-shows-digitalization-holds-immense-promise-economic-potential-for-african-businesses-of-all-sizes" },
  { id: "worldbank", href: "https://www.worldbank.org/en/results/2024/01/18/digital-transformation-drives-development-in-afe-afw-africa" },
];

const fr = {
  metadata: {
    title: "Data en Afrique : mettre ses chiffres en ordre",
    description: "Pourquoi tant d’entreprises africaines décident sans chiffres, ce qu’un dirigeant doit voir chaque semaine, et par où commencer.",
  },
  title: "Vos données sont déjà là. Il faut les mettre en ordre.",
  lead: "Pourquoi tant d’entreprises africaines décident sans chiffres, et par où commencer.",
  byline: "Dossier DTSC",
  figures: [
    { ...sources[0], figure: "86 %", text: "des entreprises africaines ont accès à des outils numériques comme le téléphone et internet. Peu s’en servent pleinement.", source: "IFC, Groupe de la Banque mondiale, 2024" },
    { ...sources[1], figure: "61 %", text: "des habitants d’Afrique subsaharienne vivent là où internet arrive, sans l’utiliser.", source: "Banque mondiale, 2024" },
  ],
  why: {
    title: "L’outil est là, l’information se perd",
    paragraphs: [
      "Une vente est dans un cahier. La dette du client est dans un message. Le stock est dans la tête du magasinier. Chaque information existe, mais personne ne les voit ensemble.",
      "Alors on décide à l’instinct, on recompte le samedi, et on découvre une perte quand elle est déjà vieille.",
    ],
  },
  quote: "« Qu’est-ce que je fais demain matin ? »",
  quoteText: "Un bon chiffre répond à cette question. S’il n’y répond pas, il peut attendre.",
  see: {
    title: "Ce qu’un dirigeant doit voir",
    text: "Peu de chiffres, toujours les mêmes, chacun avec un responsable.",
    items: [
      { title: "Ce qui est entré", text: "Les ventes du jour et de la semaine, par point de vente." },
      { title: "Ce qui reste", text: "La marge, une fois les achats et les charges payés." },
      { title: "Ce qu’on vous doit", text: "Les factures en retard, avec le nom et la date." },
      { title: "Ce qui va manquer", text: "Les articles sous le seuil, avant la rupture." },
    ],
  },
  start: {
    title: "Commencer avec ce que l’on a",
    text: "Dans une petite entreprise, les données sont souvent incomplètes. Ce n’est pas une raison d’attendre.",
    steps: [
      { title: "Choisissez une question", text: "Une seule, celle qui vous coûte le plus aujourd’hui." },
      { title: "Trouvez où est la réponse", text: "Un cahier, un fichier, une personne. Notez-le." },
      { title: "Écrivez une seule fois", text: "Un même chiffre recopié à trois endroits finit par se contredire." },
      { title: "Regardez chaque semaine", text: "Le même jour, avec la même personne. C’est l’habitude qui change l’entreprise." },
    ],
    after: "Un fichier bien tenu suffit pour un premier essai. L’outil vient ensuite, quand la question est claire.",
  },
  questionsTitle: "Questions fréquentes",
  questions: [
    { question: "Faut-il un logiciel pour commencer ?", answer: "Non. Une feuille claire, tenue chaque jour, vaut mieux qu’un logiciel que personne n’ouvre." },
    { question: "Mes chiffres sont-ils assez bons ?", answer: "Ils n’ont pas besoin d’être parfaits. Ils doivent être tenus de la même façon chaque semaine : c’est ce qui permet de comparer." },
    { question: "Qui doit s’en occuper ?", answer: "Une personne par chiffre, avec un nom. Un chiffre qui appartient à tout le monde n’est tenu par personne." },
  ],
  sourcesTitle: "Sources",
  sources: [
    { ...sources[0], label: "IFC, « Digital Opportunities in African Businesses », 16 mai 2024", note: "en anglais" },
    { ...sources[1], label: "Banque mondiale, « Digital Transformation Drives Development in Africa », 18 janvier 2024", note: "en anglais" },
  ],
  newTab: "nouvel onglet",
  service: "Voir le service Données",
};

const en: typeof fr = {
  metadata: {
    title: "Data in Africa: put your figures in order",
    description: "Why so many African companies decide without figures, what a manager should see every week, and where to start.",
  },
  title: "Your data is already there. It needs to be put in order.",
  lead: "Why so many African companies decide without figures, and where to start.",
  byline: "DTSC report",
  figures: [
    { ...sources[0], figure: "86%", text: "of African firms can use digital tools such as mobile phones and the internet. Few make full use of them.", source: "IFC, World Bank Group, 2024" },
    { ...sources[1], figure: "61%", text: "of people in Sub-Saharan Africa live where the internet reaches them, and do not use it.", source: "World Bank, 2024" },
  ],
  why: {
    title: "The tool is there, the information gets lost",
    paragraphs: [
      "A sale is in a notebook. The customer’s debt is in a message. The stock is in the storekeeper’s head. Each piece of information exists, but nobody sees them together.",
      "So people decide by instinct, count again on Saturday, and find a loss when it is already old.",
    ],
  },
  quote: "“What do I do tomorrow morning?”",
  quoteText: "A good figure answers this question. If it does not, it can wait.",
  see: {
    title: "What a manager should see",
    text: "Few figures, always the same ones, each with someone in charge.",
    items: [
      { title: "What came in", text: "Sales of the day and of the week, by point of sale." },
      { title: "What is left", text: "The margin, once purchases and expenses are paid." },
      { title: "What you are owed", text: "Late invoices, with the name and the date." },
      { title: "What will run out", text: "Items below their threshold, before the shelf is empty." },
    ],
  },
  start: {
    title: "Start with what you have",
    text: "In a small company, data is often incomplete. That is no reason to wait.",
    steps: [
      { title: "Choose one question", text: "Only one, the one that costs you the most today." },
      { title: "Find where the answer is", text: "A notebook, a file, a person. Write it down." },
      { title: "Write it only once", text: "The same figure copied in three places ends up contradicting itself." },
      { title: "Look every week", text: "On the same day, with the same person. The habit is what changes the company." },
    ],
    after: "A well-kept file is enough for a first try. The tool comes later, when the question is clear.",
  },
  questionsTitle: "Frequent questions",
  questions: [
    { question: "Do I need software to start?", answer: "No. One clear sheet, kept every day, is better than software nobody opens." },
    { question: "Are my figures good enough?", answer: "They do not have to be perfect. They have to be kept the same way every week: that is what makes them comparable." },
    { question: "Who should take care of it?", answer: "One person per figure, with a name. A figure that belongs to everyone is kept by nobody." },
  ],
  sourcesTitle: "Sources",
  sources: [
    { ...sources[0], label: "IFC, “Digital Opportunities in African Businesses”, 16 May 2024", note: "in English" },
    { ...sources[1], label: "World Bank, “Digital Transformation Drives Development in Africa”, 18 January 2024", note: "in English" },
  ],
  newTab: "new tab",
  service: "See the Data service",
};

export const dataAfricaCopy = { fr, en };
