// « À propos ». The page passes it through withIdentity(): the name of the company follows the Console. {city} is its city.
// Names, portraits and presentations of the team are entered in the Console, with the agreement of each person.
const fr = {
  metadata: {
    title: "À propos de DTSC : un cabinet de Kinshasa",
    description: "Pourquoi DTSC existe, ses règles de travail et les personnes qui s’occupent de vous à Kinshasa.",
  },
  title: "Un cabinet de {city} qui travaille avec vos vrais cahiers.",
  lead: "DTSC, Data and Tech Solutions Consulting, aide les organisations à mieux compter, mieux s’organiser et mieux se faire connaître.",
  why: {
    title: "Pourquoi nous existons",
    paragraphs: [
      "Beaucoup d’entreprises ont déjà l’information. Elle est dans un cahier, dans un fichier ou dans la tête de quelqu’un. Elle arrive trop tard pour servir.",
      "Nous la mettons en ordre, puis nous restons le temps que votre équipe s’en serve seule.",
    ],
    services: "Voir ce que nous faisons",
  },
  ambition: "Notre ambition : que chaque entreprise africaine sache, chaque soir, où elle en est.",
  rules: {
    title: "Nos règles de travail",
    items: [
      { title: "Nous venons voir", text: "Avant de proposer, nous regardons comment le travail se fait vraiment." },
      { title: "Nous parlons simplement", text: "Si vous ne comprenez pas notre proposition, c’est à nous de la réécrire." },
      { title: "Nous disons non", text: "Quand vous n’avez pas besoin d’un nouvel outil, nous le disons." },
      { title: "Nous gardons le secret", text: "Vos chiffres restent entre vous et nous." },
    ],
  },
  team: {
    title: "Qui s’occupe de vous",
    portrait: "Portrait de {0}",
    profile: "Profil professionnel",
    newTab: "nouvel onglet",
    roles: [
      { title: "Direction générale", text: "Elle fixe le cap et représente DTSC." },
      { title: "Opérations", text: "Elles font avancer les projets, semaine après semaine." },
      { title: "Technique", text: "Elle construit les outils et veille à leur sécurité." },
      { title: "Finances et ressources humaines", text: "Elles tiennent les comptes et accompagnent l’équipe." },
      { title: "Projets", text: "Ils cadrent les demandes et suivent les délais." },
      { title: "Achats et logistique", text: "Ils gèrent les fournisseurs et le matériel." },
      { title: "Juridique", text: "Il relit les contrats et protège vos intérêts comme les nôtres." },
    ],
  },
};

const en: typeof fr = {
  metadata: {
    title: "About DTSC: a firm based in Kinshasa",
    description: "Why DTSC exists, its working rules and the people who look after you in Kinshasa.",
  },
  title: "A firm in {city} that works with your real notebooks.",
  lead: "DTSC, Data and Tech Solutions Consulting, helps organizations count better, organize better and become better known.",
  why: {
    title: "Why we exist",
    paragraphs: [
      "Many companies already have the information. It is in a notebook, in a file or in someone’s head. It arrives too late to be useful.",
      "We put it in order, then we stay until your team can use it on its own.",
    ],
    services: "See what we do",
  },
  ambition: "Our ambition: every African company knows, every evening, where it stands.",
  rules: {
    title: "Our working rules",
    items: [
      { title: "We come and see", text: "Before proposing anything, we look at how the work is really done." },
      { title: "We speak plainly", text: "If you do not understand our proposal, it is up to us to rewrite it." },
      { title: "We say no", text: "When you do not need a new tool, we say so." },
      { title: "We keep it confidential", text: "Your figures stay between you and us." },
    ],
  },
  team: {
    title: "Who looks after you",
    portrait: "Portrait of {0}",
    profile: "Professional profile",
    newTab: "new tab",
    roles: [
      { title: "General management", text: "Sets the course and represents DTSC." },
      { title: "Operations", text: "Moves projects forward, week after week." },
      { title: "Technology", text: "Builds the tools and looks after their security." },
      { title: "Finance and human resources", text: "Keeps the accounts and supports the team." },
      { title: "Projects", text: "Frames requests and follows deadlines." },
      { title: "Purchasing and logistics", text: "Manages suppliers and equipment." },
      { title: "Legal", text: "Reviews contracts and protects your interests as well as ours." },
    ],
  },
};

export const aboutCopy = { fr, en };
