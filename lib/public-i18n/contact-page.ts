// Contact page wording. The form itself is in contact-newsletter.ts.
const fr = {
  hero: {
    badge: "Votre prochain avantage commence ici",
    title: "Transformons votre besoin en",
    titleHighlight: "résultat mesurable.",
    lead: "Décrivez votre contexte. DTSC identifie le levier numérique prioritaire, le premier livrable utile et l’indicateur qui permettra de vérifier le progrès.",
    expert: "Parler à un expert DTSC",
    services: "Explorer les 7 leviers",
    proofs: {
      need: { title: "Un besoin clarifié", text: "Nous partons du problème réel." },
      result: { title: "Un résultat défini", text: "Le succès devient mesurable." },
      decision: { title: "Une décision humaine", text: "La recommandation reste validée." },
    },
    quickLabel: "Diagnostic express",
    quickTitle: "Quel résultat recherchez-vous ?",
  },
  needs: {
    data: { title: "Mieux piloter mes décisions", text: "Structurer les données, KPI et tableaux de bord utiles aux décisions.", service: "Data & BI" },
    ai: { title: "Intégrer l’IA avec contrôle", text: "Identifier un usage concret, mesurable et validé par les équipes.", service: "Intelligence artificielle" },
    digital: { title: "Digitaliser un processus", text: "Créer une application, un portail, un ERP ou un workflow cohérent.", service: "Solutions digitales" },
    audit: { title: "Réduire les pertes et lenteurs", text: "Auditer les processus avant d’investir dans une nouvelle solution.", service: "Audit & optimisation" },
    training: { title: "Faire monter l’équipe en compétence", text: "Former sur la data, les KPI, l’IA et l’adoption des outils.", service: "Formations" },
    marketing: { title: "Développer ma visibilité", text: "Relier stratégie de contenu, acquisition et image de marque.", service: "Marketing digital" },
    printing: { title: "Créer des supports professionnels", text: "Aligner supports imprimés, communication et parcours commercial.", service: "Imprimerie numérique" },
  },
  priority: {
    label: "Votre priorité",
    title: "Commencez par le résultat, pas par l’outil.",
    text: "Choisissez la situation qui vous ressemble. Elle préremplit votre réflexion, mais le cadrage final relie toujours le besoin, le levier DTSC, le livrable et la mesure du résultat.",
    card: "Préparer ma demande",
  },
  method: {
    label: "Méthode de qualification",
    title: "De votre message à une décision exploitable.",
    text: "Une demande utile ne se résume pas à « je veux une application » ou « je veux de l’IA ». Nous reconstruisons le lien entre le problème, la décision et la valeur attendue.",
    steps: [
      { title: "Vous décrivez le contexte", text: "Objectif, contraintes, urgence, utilisateurs concernés et situation actuelle." },
      { title: "Nous isolons le vrai problème", text: "DTSC distingue le besoin métier de la solution supposée." },
      { title: "Nous choisissons le levier prioritaire", text: "Un levier principal, puis uniquement les capacités complémentaires utiles." },
      { title: "Nous cadrons le premier résultat", text: "Livrable, délai, responsabilités, risques et indicateur de réussite." },
    ],
  },
  form: {
    label: "Passer à l’action",
    title: "Décrivez le contexte. Nous structurerons la prochaine étape.",
    text: "Plus votre message relie objectif, difficulté actuelle et résultat attendu, plus la première réponse sera précise.",
  },
  faq: {
    label: "Questions avant contact",
    title: "Clarifier sans ralentir votre décision.",
    text: "Vous n’avez pas besoin d’un cahier des charges parfait. Un contexte honnête et un objectif clair suffisent pour commencer le cadrage.",
    items: [
      { question: "Que préparer avant de contacter DTSC ?", answer: "Préparez votre objectif, les difficultés observées, les personnes impliquées, les données ou processus concernés et le résultat que vous souhaitez mesurer." },
      { question: "Dois-je déjà connaître la solution dont j’ai besoin ?", answer: "Non. Décrivez d’abord le problème. DTSC vous aide à déterminer si le bon point de départ est un audit, une formation, une solution digitale, un travail data, un usage IA ou un autre levier." },
      { question: "Peut-on commencer par une intervention limitée ?", answer: "Oui. Le cadrage peut déboucher sur un premier livrable court et mesurable avant un programme plus large." },
      { question: "DTSC accompagne-t-il les PME et les organisations en croissance ?", answer: "Oui. Le parcours est conçu pour adapter la profondeur du diagnostic, le rythme et le premier investissement à la maturité réelle de l’organisation." },
    ],
  },
};

const en: typeof fr = {
  hero: {
    badge: "Your next advantage starts here",
    title: "Let’s turn your need into a",
    titleHighlight: "measurable result.",
    lead: "Describe your situation. DTSC identifies the priority digital service, the first useful deliverable and the indicator that will show progress.",
    expert: "Talk to a DTSC expert",
    services: "Explore the 7 services",
    proofs: {
      need: { title: "A clear need", text: "We start from the real problem." },
      result: { title: "A defined result", text: "Success becomes measurable." },
      decision: { title: "A human decision", text: "People approve every recommendation." },
    },
    quickLabel: "Quick diagnosis",
    quickTitle: "What result are you looking for?",
  },
  needs: {
    data: { title: "Make better-informed decisions", text: "Structure the data, KPIs and dashboards that support decisions.", service: "Data & BI" },
    ai: { title: "Adopt AI with control", text: "Identify a concrete, measurable use approved by your teams.", service: "Artificial intelligence" },
    digital: { title: "Digitize a process", text: "Create a consistent application, portal, ERP or workflow.", service: "Digital solutions" },
    audit: { title: "Reduce losses and delays", text: "Audit your processes before investing in a new solution.", service: "Audit & optimization" },
    training: { title: "Build my team’s skills", text: "Train on data, KPIs, AI and tool adoption.", service: "Training" },
    marketing: { title: "Grow my visibility", text: "Connect content strategy, customer acquisition and brand image.", service: "Digital marketing" },
    printing: { title: "Create professional materials", text: "Align printed materials, communication and the customer journey.", service: "Digital printing" },
  },
  priority: {
    label: "Your priority",
    title: "Start with the result, not the tool.",
    text: "Choose the situation closest to yours. It gives you a starting point, but the final scoping always connects the need, the DTSC service, the deliverable and the way the result is measured.",
    card: "Prepare my request",
  },
  method: {
    label: "How we qualify a request",
    title: "From your message to a decision you can act on.",
    text: "A useful request is more than “I want an application” or “I want AI”. We rebuild the link between the problem, the decision and the expected value.",
    steps: [
      { title: "You describe the situation", text: "Goal, constraints, urgency, users involved and current situation." },
      { title: "We isolate the real problem", text: "DTSC separates the business need from the assumed solution." },
      { title: "We choose the priority service", text: "One main service, then only the extra capabilities that help." },
      { title: "We scope the first result", text: "Deliverable, timeline, responsibilities, risks and success indicator." },
    ],
  },
  form: {
    label: "Take action",
    title: "Describe your situation. We will structure the next step.",
    text: "The more your message connects your goal, current difficulty and expected result, the more precise our first answer will be.",
  },
  faq: {
    label: "Before you contact us",
    title: "Get clarity without slowing your decision.",
    text: "You do not need perfect specifications. An honest description and a clear goal are enough to start scoping.",
    items: [
      { question: "What should I prepare before contacting DTSC?", answer: "Prepare your goal, the difficulties you see, the people involved, the data or processes concerned and the result you want to measure." },
      { question: "Do I need to know which solution I need?", answer: "No. Describe the problem first. DTSC helps you decide whether the right starting point is an audit, training, a digital solution, data work, an AI use case or another service." },
      { question: "Can we start with a limited engagement?", answer: "Yes. Scoping can lead to a short, measurable first deliverable before a broader program." },
      { question: "Does DTSC support SMEs and growing organizations?", answer: "Yes. The process is designed to adapt the depth of the diagnosis, the pace and the first investment to the organization’s actual maturity." },
    ],
  },
};

export const contactPageCopy = { fr, en };
