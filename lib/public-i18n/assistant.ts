// Public website assistant: interface wording (client) and fixed answers (server).
const fr = {
  welcome: "Bonjour 👋 Je suis l'assistant IA de DTSC. Je peux vous aider à comprendre nos services, préciser votre besoin et transmettre votre demande à notre équipe.",
  region: "Assistant IA DTSC",
  badge: "Assistant IA officiel",
  open: "Ouvrir l'assistant IA DTSC",
  close: "Fermer l'assistant IA DTSC",
  closePanel: "Fermer l'assistant DTSC",
  pending: "Analyse du besoin...",
  placeholder: "Posez votre question sur DTSC...",
  send: "Envoyer le message",
  noAnswer: "Je n'ai pas pu répondre correctement. Vous pouvez contacter DTSC via la page Contact.",
  offline: "L'assistant DTSC est momentanément indisponible. Vous pouvez nous écrire via la page Contact.",
  newsletterButton: "Recevoir les actualités DTSC",
  newsletterPending: "Inscription...",
  newsletterInterest: "Ressources DTSC",
  newsletterDone: "Votre inscription aux actualités DTSC est enregistrée.",
  newsletterFailed: "L'inscription newsletter n'a pas pu être finalisée pour le moment.",
  replies: {
    disabled: "L'assistant IA public DTSC est actuellement désactivé par l'administrateur. Voici l'essentiel à retenir sur DTSC: Data and Tech Solutions Consulting aide les organisations à booster leur performance avec 7 leviers numériques: Data & BI, Intelligence artificielle, Solutions digitales, Audit & optimisation, Formations, Marketing digital et Imprimerie numérique. Les dashboards, chatbots, ERP, CRM, portails clients, assistants documentaires, workflows numériques et reporting sont des exemples rattachés à ces leviers, pas des services séparés. Les abonnements DTSC Platform publiés sont consultables sur la page /tarifs. Vous pouvez aussi remplir le formulaire de contact ou le formulaire newsletter sur la page Contact afin que l'équipe DTSC puisse qualifier votre besoin.",
    outOfScope: "Je suis l'assistant IA de DTSC. Je peux uniquement répondre aux questions concernant DTSC, DTSC Platform, ses abonnements publiés, ses 7 leviers numériques, ses exemples de solutions et vos besoins de performance.",
    leadSent: "Merci. Votre demande a bien été transmise à l'équipe DTSC. Un membre de notre équipe vous contactera prochainement.",
    leadIncomplete: "Les informations minimales ne sont pas encore complètes. Il faut au minimum le nom, l'email, le service recherché et la description du besoin.",
    leadNotSent: "Votre demande n'a pas été transmise. Vous pouvez réessayer ou utiliser le formulaire de contact.",
    newsletterPrompt: "Souhaitez-vous aussi recevoir nos actualités et ressources DTSC par email ?",
    failure: "L'assistant IA DTSC rencontre une difficulté momentanée. Vous pouvez contacter l'équipe via contact@dtsc-platform.com ou remplir le formulaire de contact.",
  },
};

const en: typeof fr = {
  welcome: "Hello 👋 I am the DTSC AI assistant. I can help you understand our services, clarify your need and send your request to our team.",
  region: "DTSC AI assistant",
  badge: "Official AI assistant",
  open: "Open the DTSC AI assistant",
  close: "Close the DTSC AI assistant",
  closePanel: "Close the DTSC assistant",
  pending: "Looking into your need...",
  placeholder: "Ask your question about DTSC...",
  send: "Send message",
  noAnswer: "I could not answer properly. You can reach DTSC through the Contact page.",
  offline: "The DTSC assistant is temporarily unavailable. You can write to us through the Contact page.",
  newsletterButton: "Get DTSC news",
  newsletterPending: "Subscribing...",
  newsletterInterest: "DTSC resources",
  newsletterDone: "You are subscribed to DTSC news.",
  newsletterFailed: "Your newsletter subscription could not be completed right now.",
  replies: {
    disabled: "The DTSC public AI assistant is currently turned off by the administrator. Here is what to know about DTSC: Data and Tech Solutions Consulting helps organizations improve their performance with 7 digital services: Data & BI, Artificial intelligence, Digital solutions, Audit & optimization, Training, Digital marketing and Digital printing. Dashboards, chatbots, ERP, CRM, customer portals, document assistants, digital workflows and reporting are examples attached to these services, not separate services. Published DTSC Platform plans are listed on the /en/tarifs page. You can also fill in the contact form or the newsletter form on the Contact page so the DTSC team can review your need.",
    outOfScope: "I am the DTSC AI assistant. I can only answer questions about DTSC, DTSC Platform, its published plans, its 7 digital services, its example solutions and your performance needs.",
    leadSent: "Thank you. Your request has been sent to the DTSC team. A member of our team will contact you soon.",
    leadIncomplete: "Some required information is still missing. We need at least your name, your email, the service you are looking for and a description of your need.",
    leadNotSent: "Your request was not sent. You can try again or use the contact form.",
    newsletterPrompt: "Would you also like to receive DTSC news and resources by email?",
    failure: "The DTSC AI assistant is having a temporary problem. You can contact the team at contact@dtsc-platform.com or fill in the contact form.",
  },
};

export const publicAssistantCopy = { fr, en };

/** Added to the assistant instructions when the visitor reads the site in English. */
export const ENGLISH_ASSISTANT_GUIDANCE = `Le visiteur consulte le site en anglais. Réponds en anglais, sauf si son dernier message est dans une autre langue : réponds alors dans cette langue.
En anglais, les 7 leviers s'appellent "7 digital services" : Data & BI, Artificial intelligence, Digital solutions, Audit & optimization, Training, Digital marketing, Digital printing.
Les pages anglaises du site commencent par /en : tarifs sur /en/tarifs, contact sur /en/contact.
Question hors sujet, en anglais : "${en.replies.outOfScope}"
Demande de confirmation avant l'enregistrement, en anglais : "Would you like me to send your request to the DTSC team?"`;
