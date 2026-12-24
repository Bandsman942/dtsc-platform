import type { SiteItem, SiteSection } from "@/lib/public-content/site-content";
import { servicesCopy } from "@/lib/public-i18n/services";
import { serviceIds, type ServiceId } from "@/lib/public-urls";

/** French source of every message: `tr` translates it, qa-public-site-content-1379 checks that English exists. */
export const siteErrors: Record<string, string> = {
  REQUIRED: "Ce champ est obligatoire.",
  TOO_LONG: "Ce texte est trop long.",
  CHARACTERS: "Retirez les caractères < et >.",
  DATE: "Choisissez une date valide.",
  DATE_FUTURE: "Cette date est dans le futur.",
  DATE_ORDER: "La fin doit suivre le début.",
  LINK: "Collez l’adresse complète, qui commence par https://.",
  IMAGE: "Envoyez l’image depuis ce formulaire.",
  IMAGE_REQUIRED: "Ajoutez le logo, ou masquez cet élément.",
  AGREEMENT: "Indiquez la date de l’accord écrit, ou masquez cet élément.",
  TOO_FEW_ROWS: "Gardez au moins trois lignes.",
  TOO_MANY_ROWS: "Six lignes au plus.",
  TOO_MANY: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  ONE_FACT: "Écrivez au moins un délai, un prix ou un exemple, ou masquez cet élément.",
  SERVICE_TWICE: "Ce service a déjà ses repères dans la liste.",
  ONE_REGISTER: "Gardez au moins un registre affiché, sans dates.",
};
export const tooManyVisible: Record<SiteSection, string> = {
  registers: "Cinq registres au plus peuvent être affichés. Masquez-en un.",
  logos: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  testimonials: "Trois témoignages au plus peuvent être affichés. Masquez-en un.",
  questions: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  services: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
};

type Wording = { add: string; edit: string; empty: string; groups: Array<{ key: string; title: string | null }> };
export const siteWording: Record<SiteSection, Wording> = {
  registers: { add: "Ajouter un registre", edit: "Modifier le registre", empty: "Aucun registre.", groups: [{ key: "", title: null }] },
  logos: { add: "Ajouter un logo", edit: "Modifier le logo", empty: "Aucun logo affiché : cette rangée n’apparaît pas sur le site.", groups: [{ key: "client", title: "Clients" }, { key: "partner", title: "Partenaires" }] },
  testimonials: { add: "Ajouter un témoignage", edit: "Modifier le témoignage", empty: "Aucun témoignage affiché : cette section n’apparaît pas sur le site.", groups: [{ key: "", title: null }] },
  questions: { add: "Ajouter une question", edit: "Modifier la question", empty: "Aucune question affichée : cette section n’apparaît pas sur la page.", groups: [{ key: "home", title: "Page d’accueil" }, { key: "platform", title: "Page DTSC Platform" }, { key: "pricing", title: "Page Tarifs" }] },
  services: { add: "Ajouter les repères d’un service", edit: "Modifier les repères", empty: "Aucun repère affiché : les pages de service ne montrent ni délai, ni prix, ni exemple.", groups: [{ key: "", title: null }] },
};

export const groupOf = (item: SiteItem) => ("kind" in item ? item.kind : "page" in item ? item.page : "");
export const serviceName = (id: ServiceId, locale: "fr" | "en") => servicesCopy[locale].items.find((service) => service.id === id)?.name ?? id;
export const nameOf = (item: SiteItem, locale: "fr" | "en") => ("service" in item ? serviceName(item.service, locale) : "tabFr" in item ? item.tabFr : "name" in item ? item.name : "person" in item ? item.person : item.questionFr);
export const pictureOf = (item: SiteItem) => ("image" in item ? item.image : "photo" in item ? item.photo : null);

const id = () => crypto.randomUUID();
/** The services that have no facts yet: one entry each at most. */
export const freeServices = (items: SiteItem[]) => serviceIds.filter((service) => !items.some((item) => "service" in item && item.service === service));
export function blankItem(section: SiteSection, items: SiteItem[]): SiteItem {
  if (section === "logos") return { id: id(), visible: true, kind: "client", name: "", image: null, link: null, agreedOn: null };
  if (section === "testimonials") return { id: id(), visible: true, quoteFr: "", quoteEn: null, person: "", roleFr: "", roleEn: null, company: "", photo: null, agreedOn: null };
  if (section === "questions") return { id: id(), visible: true, page: "home", questionFr: "", questionEn: null, answerFr: "", answerEn: null };
  if (section === "services") return { id: id(), visible: true, service: freeServices(items)[0], delayFr: null, delayEn: null, priceFr: null, priceEn: null, exampleFr: null, exampleEn: null };
  return {
    id: id(), visible: true, tabFr: "", tabEn: null, titleFr: "", titleEn: null, from: null, until: null,
    columnsFr: ["", "", "", ""], columnsEn: [null, null, null, null], rows: [blankRow(), blankRow(), blankRow()],
  };
}
export const blankRow = (): SiteItem<"registers">["rows"][number] => ({ labelFr: "", labelEn: null, first: null, second: null, result: "", firstWritten: null, resultWritten: null, signalFr: null, signalEn: null, tone: "warning" });
