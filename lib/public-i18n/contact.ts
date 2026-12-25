// Page « Contact »: the client writes the first line, DTSC says what happens next.
// The other sentences of the form are those of lib/public-i18n/services.ts. {0} is replaced by the page.
const fr = {
  metadata: {
    title: "Contact : écrire ou parler à DTSC",
    description: "Laissez un numéro ou un e-mail, ou écrivez sur WhatsApp. Pas besoin de cahier des charges : quelques lignes suffisent.",
  },
  title: "Écrivez la première ligne.",
  lead: "Un numéro ou un e-mail suffit. Pas besoin de cahier des charges.",
  form: {
    /** Kept with the message: DTSC answers in the language of the page. */
    source: "landing-contact",
    situation: "En ce moment, je pense :",
    unsure: "« Je ne sais pas par où commencer. »",
    unsureSubject: "Premier échange",
    sector: "« Je travaille dans ce secteur : {0}. »",
    platform: "« Je voudrais voir DTSC Platform. »",
    name: "Je m’appelle",
    namePlaceholder: "votre nom",
    company: "Je dirige ou je travaille chez",
    companyPlaceholder: "votre entreprise",
    optional: "facultatif",
    details: "Ce que je veux ajouter",
    detailsPlaceholder: "je refais le stock chaque samedi",
    answer: "Répondez-moi au",
    answerPlaceholder: "téléphone ou e-mail",
    submit: "Demander un rappel",
    pending: "Envoi en cours…",
    privacy: "Comment nous utilisons vos informations",
    errors: {
      name: "Écrivez votre nom, pour que nous sachions qui rappeler.",
      answer: "Écrivez un numéro de téléphone, ou un e-mail complet comme nom@exemple.com.",
      limit: "Vous avez déjà envoyé plusieurs messages. Écrivez-nous sur WhatsApp ou à {0}.",
      sending: "Votre message n’est pas parti. Il est toujours là : réessayez, ou écrivez-nous à {0}.",
    },
    sent: {
      title: "C’est noté, {0}.",
      text: "Nous vous répondons au {0}.",
      delay: "Délai habituel : {0}.",
      again: "Écrire un autre message",
    },
  },
  whatsapp: {
    text: "Vous préférez parler ? Écrivez-nous sur WhatsApp, avec vos mots.",
    link: "Écrire sur WhatsApp",
    greeting: "Bonjour DTSC.",
  },
  details: { whatsapp: "WhatsApp", phone: "Téléphone", email: "E-mail", address: "Adresse", hours: "Horaires" },
  next: {
    title: "Et après ?",
    delay: "Délai habituel : {0}.",
    steps: [
      { title: "Nous vous répondons", text: "Un premier échange, pour comprendre votre journée." },
      { title: "Nous vous écrivons", text: "Une page claire : quoi, en combien de temps, à quel prix." },
      { title: "Vous décidez", text: "Vous pouvez dire oui, non, ou pas maintenant." },
    ],
  },
  questions: {
    title: "Avant d’écrire",
    items: [
      { question: "Dois-je savoir ce qu’il me faut ?", answer: "Non. Décrivez le problème. Nous vous dirons si le bon début est une visite, une formation ou un outil." },
      { question: "Travaillez-vous avec de petites entreprises ?", answer: "Oui. Nous adaptons le rythme et le premier montant à votre taille." },
      { question: "Peut-on commencer par une petite intervention ?", answer: "Oui. Un premier travail court permet de juger avant d’aller plus loin." },
    ],
  },
};

const en: typeof fr = {
  metadata: {
    title: "Contact: write or talk to DTSC",
    description: "Leave a phone number or an email address, or write on WhatsApp. No specification needed: a few lines are enough.",
  },
  title: "Write the first line.",
  lead: "A phone number or an email address is enough. No specification needed.",
  form: {
    source: "landing-contact-en",
    situation: "Right now, I am thinking:",
    unsure: "“I do not know where to start.”",
    unsureSubject: "First conversation",
    sector: "“I work in this industry: {0}.”",
    platform: "“I would like to see DTSC Platform.”",
    name: "My name is",
    namePlaceholder: "your name",
    company: "I run or work at",
    companyPlaceholder: "your company",
    optional: "optional",
    details: "What I want to add",
    detailsPlaceholder: "I count the stock again every Saturday",
    answer: "Reach me at",
    answerPlaceholder: "phone or email",
    submit: "Ask for a call back",
    pending: "Sending…",
    privacy: "How we use your information",
    errors: {
      name: "Write your name, so we know who to call back.",
      answer: "Write a phone number, or a complete email address such as name@example.com.",
      limit: "You have already sent several messages. Write to us on WhatsApp or at {0}.",
      sending: "Your message was not sent. It is still here: try again, or write to us at {0}.",
    },
    sent: {
      title: "Thank you, {0}.",
      text: "We will reach you at {0}.",
      delay: "Usual reply time: {0}.",
      again: "Write another message",
    },
  },
  whatsapp: {
    text: "Would you rather talk? Write to us on WhatsApp, in your own words.",
    link: "Write on WhatsApp",
    greeting: "Hello DTSC.",
  },
  details: { whatsapp: "WhatsApp", phone: "Phone", email: "Email", address: "Address", hours: "Opening hours" },
  next: {
    title: "What happens next?",
    delay: "Usual reply time: {0}.",
    steps: [
      { title: "We answer you", text: "A first conversation, to understand your day." },
      { title: "We write to you", text: "One clear page: what, how long, at what price." },
      { title: "You decide", text: "You can say yes, no, or not now." },
    ],
  },
  questions: {
    title: "Before you write",
    items: [
      { question: "Do I have to know what I need?", answer: "No. Describe the problem. We will tell you whether the right start is a visit, a training session or a tool." },
      { question: "Do you work with small businesses?", answer: "Yes. We adapt the pace and the first amount to your size." },
      { question: "Can we start with a small job?", answer: "Yes. A short first job lets you judge before going further." },
    ],
  },
};

export const contactCopy = { fr, en };

/** What the visitor typed in « Répondez-moi au »: an email address, a phone number, or neither. */
export function readContact(value: string): { email: string } | { phone: string } | null {
  const contact = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact)) return { email: contact };
  const digits = contact.replace(/\D/g, "").length;
  return /^[(+]*[\d\s().\-/]+$/.test(contact) && digits >= 8 && digits <= 15 && contact.length <= 40 ? { phone: contact } : null;
}
