// Contact and newsletter forms of the public website. {email} is replaced by the contact address.
const fr = {
  contact: {
    badge: "Contact professionnel DTSC",
    title: "Parlez-nous de votre besoin autour des 7 leviers DTSC.",
    text: "Les demandes issues du site sont transmises à l'équipe DTSC pour qualification. L'assistant IA peut aussi vous aider à rattacher votre besoin au bon levier avant envoi.",
    name: "Nom complet",
    email: "Email professionnel",
    phone: "Téléphone",
    company: "Entreprise",
    subject: "Objet de la demande",
    message: "Décrivez votre contexte, vos objectifs et les contraintes connues.",
    submit: "Envoyer à DTSC",
    pending: "Transmission...",
    success: "Votre message a été transmis à DTSC. Notre équipe reviendra vers vous après qualification.",
    error: "Impossible de transmettre le message pour le moment. Vous pouvez écrire directement à {email}.",
    dialog: "Contact DTSC",
  },
  newsletter: {
    badge: "Newsletter DTSC",
    title: "Recevoir les analyses DTSC.",
    text: "Inscrivez-vous pour recevoir des contenus utiles sur Data & BI, l'IA en entreprise, les Solutions digitales, l'Audit & optimisation, les Formations, le Marketing digital et l'Imprimerie numérique.",
    interest: "Sujet d'intérêt: Data & BI, IA, marketing...",
    consent: "J'accepte de recevoir les communications professionnelles DTSC et je peux demander mon retrait à tout moment.",
    submit: "S'abonner à la newsletter",
    pending: "Inscription...",
    success: "Inscription enregistrée. Vous recevrez les contenus DTSC liés aux 7 leviers numériques.",
    error: "Impossible d'enregistrer cette inscription. Vérifiez les informations saisies puis réessayez.",
    dialog: "Newsletter DTSC",
  },
};

const en: typeof fr = {
  contact: {
    badge: "Contact DTSC",
    title: "Tell us what you need across our 7 digital services.",
    text: "Requests sent from this website go to the DTSC team for review. The AI assistant can also help you match your need with the right service before you send it.",
    name: "Full name",
    email: "Work email",
    phone: "Phone",
    company: "Company",
    subject: "Subject",
    message: "Describe your context, your goals and any known constraints.",
    submit: "Send to DTSC",
    pending: "Sending...",
    success: "Your message has been sent to DTSC. Our team will get back to you after reviewing it.",
    error: "The message could not be sent right now. You can write directly to {email}.",
    dialog: "Contact DTSC",
  },
  newsletter: {
    badge: "DTSC newsletter",
    title: "Get DTSC insights.",
    text: "Sign up for useful content on Data & BI, AI for business, Digital solutions, Audit & optimization, Training, Digital marketing and Digital printing.",
    interest: "Topic of interest: Data & BI, AI, marketing...",
    consent: "I agree to receive professional communications from DTSC and can ask to be removed at any time.",
    submit: "Subscribe to the newsletter",
    pending: "Subscribing...",
    success: "You are subscribed. You will receive DTSC content about our 7 digital services.",
    error: "Your subscription could not be saved. Check the information you entered and try again.",
    dialog: "DTSC newsletter",
  },
};

export const contactNewsletterCopy = { fr, en };
