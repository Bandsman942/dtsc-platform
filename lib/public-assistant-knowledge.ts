import { publicAssistantCopy } from "@/lib/public-i18n/assistant";
import { servicesCopy } from "@/lib/public-i18n/services";
import { servicePath } from "@/lib/public-urls";

/** The services as the public pages describe them: the assistants never keep a list of their own. */
export const servicesForAssistant = servicesCopy.fr.items.map(({ id, quote, name, answer }) => `- ${name} (${servicePath(id)}). Le client dit : ${quote} Réponse de DTSC : ${answer}`).join("\n");
export const serviceNamesForAssistant = servicesCopy.fr.items.map(({ name }) => name).join(", ");

/** Added to the assistant instructions when the visitor reads the site in English. */
export const ENGLISH_ASSISTANT_GUIDANCE = `Le visiteur consulte le site en anglais. Réponds en anglais, sauf si son dernier message est dans une autre langue : réponds alors dans cette langue.
En anglais, les services s'appellent : ${servicesCopy.en.items.map(({ name }) => name).join(", ")}.
Les pages anglaises du site commencent par /en : services sur /en/services, tarifs sur /en/tarifs, contact sur /en/contact.
Question hors sujet, en anglais : "${publicAssistantCopy.en.replies.outOfScope}"
Demande de confirmation avant l'enregistrement, en anglais : "Would you like me to send your request to the DTSC team?"`;
