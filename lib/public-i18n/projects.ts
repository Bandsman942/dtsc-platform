// Frame of the « Réalisations » page. The projects themselves are entered in the Console (lib/public-content).
const fr = {
  metadata: {
    title: "Réalisations : ce que DTSC a construit",
    description: "Les projets de DTSC et ceux de ses clients, montrés avec leur accord : le problème, le travail fait et le résultat.",
  },
  title: "Ce que nous avons construit, et ce que nous pouvons construire pour vous.",
  lead: "Nous montrons ici notre propre travail, et celui fait pour nos clients quand ils nous en donnent l’accord écrit.",
  own: "Notre propre travail",
  clients: "Avec nos clients",
  problem: "Le problème",
  work: "Ce que nous avons fait",
  result: "Le résultat",
  see: "Voir ce projet",
  filter: "Filtrer par service",
  all: "Tous",
  more: "Voir les suivantes ({0})",
  ideas: {
    title: "Des projets que vous pouvez nous confier",
    text: "Ce sont des propositions, pas des projets déjà livrés. Chacune mène au service qui la réalise.",
    columns: ["Projet", "À quoi il sert", "Pour qui"],
  },
};

const en: typeof fr = {
  metadata: {
    title: "Our work: what DTSC has built",
    description: "DTSC projects and client projects, shown with their agreement: the problem, the work done and the result.",
  },
  title: "What we have built, and what we can build for you.",
  lead: "We show our own work here, and work done for our clients when they give us their written agreement.",
  own: "Our own work",
  clients: "With our clients",
  problem: "The problem",
  work: "What we did",
  result: "The result",
  see: "See this project",
  filter: "Filter by service",
  all: "All",
  more: "Show the next ones ({0})",
  ideas: {
    title: "Projects you can hand over to us",
    text: "These are suggestions, not projects already delivered. Each one leads to the service that carries it out.",
    columns: ["Project", "What it is for", "For whom"],
  },
};

export const projectsCopy = { fr, en };
