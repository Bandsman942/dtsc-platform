import type { SiteItem, SiteSection } from "@/lib/public-content/site-content";
import { sectorsCopy } from "@/lib/public-i18n/sectors";
import { servicesCopy } from "@/lib/public-i18n/services";
import { photoPlaces, serviceIds, type PhotoPlace, type ServiceId } from "@/lib/public-urls";

/** French source of every message: `tr` translates it, qa-public-site-content-1379 checks that English exists. */
export const siteErrors: Record<string, string> = {
  REQUIRED: "Ce champ est obligatoire.",
  TOO_LONG: "Ce texte est trop long.",
  CHARACTERS: "Retirez les caractères < et >.",
  DATE: "Choisissez une date valide.",
  DATE_FUTURE: "Cette date est dans le futur.",
  DATE_ORDER: "La fin doit suivre le début.",
  LINK: "Collez l’adresse complète, qui commence par https://.",
  PHOTO_REQUIRED: "Ajoutez la photo, ou masquez cet élément.",
  PLACE_TWICE: "Cet endroit a déjà sa photo dans la liste.",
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
  projects: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  ideas: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  team: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
  photos: "Cette liste est pleine. Supprimez un élément avant d’en ajouter.",
};

type Wording = { add: string; edit: string; empty: string; groups: Array<{ key: string; title: string | null }> };
export const siteWording: Record<SiteSection, Wording> = {
  registers: { add: "Ajouter un registre", edit: "Modifier le registre", empty: "Aucun registre.", groups: [{ key: "", title: null }] },
  logos: { add: "Ajouter un logo", edit: "Modifier le logo", empty: "Aucun logo affiché : cette rangée n’apparaît pas sur le site.", groups: [{ key: "client", title: "Clients" }, { key: "partner", title: "Partenaires" }] },
  testimonials: { add: "Ajouter un témoignage", edit: "Modifier le témoignage", empty: "Aucun témoignage affiché : cette section n’apparaît pas sur le site.", groups: [{ key: "", title: null }] },
  questions: { add: "Ajouter une question", edit: "Modifier la question", empty: "Aucune question affichée : cette section n’apparaît pas sur la page.", groups: [{ key: "home", title: "Page d’accueil" }, { key: "platform", title: "Page DTSC Platform" }, { key: "pricing", title: "Page Tarifs" }, { key: "contact", title: "Page Contact" }] },
  services: { add: "Ajouter les repères d’un service", edit: "Modifier les repères", empty: "Aucun repère affiché : les pages de service ne montrent ni délai, ni prix, ni exemple.", groups: [{ key: "", title: null }] },
  projects: { add: "Ajouter une réalisation", edit: "Modifier la réalisation", empty: "Aucune réalisation affichée : cette partie n’apparaît pas sur la page.", groups: [{ key: "own", title: "Travaux de DTSC" }, { key: "client", title: "Projets de clients" }] },
  ideas: { add: "Ajouter un projet proposé", edit: "Modifier le projet proposé", empty: "Aucun projet proposé : cette partie n’apparaît pas sur la page.", groups: [{ key: "", title: null }] },
  team: { add: "Ajouter un membre", edit: "Modifier le membre", empty: "Aucun membre affiché : la page À propos présente seulement les fonctions de DTSC.", groups: [{ key: "", title: null }] },
  photos: { add: "Ajouter une photo", edit: "Modifier la photo", empty: "Aucune photo affichée : les pages gardent leur texte, sans emplacement vide.", groups: [{ key: "", title: null }] },
};

export const groupOf = (item: SiteItem) => ("kind" in item ? item.kind : "origin" in item ? item.origin : "page" in item ? item.page : "");
export const serviceName = (id: ServiceId, locale: "fr" | "en") => servicesCopy[locale].items.find((service) => service.id === id)?.name ?? id;
export const placeName = (place: PhotoPlace, locale: "fr" | "en") => place === "data" ? { fr: "Data en Afrique", en: "Data in Africa" }[locale] : sectorsCopy[locale].items.find((sector) => sector.id === place)?.name ?? null;
/** `null`: the page « À propos », named by the caller in the language of the Console. */
export function nameOf(item: SiteItem, locale: "fr" | "en"): string | null {
  if ("place" in item) return placeName(item.place, locale);
  if ("delayFr" in item) return serviceName(item.service, locale);
  if ("titleFr" in item && !("tabFr" in item)) return (locale === "en" && item.titleEn) || item.titleFr;
  return "tabFr" in item ? item.tabFr : "name" in item ? item.name : "person" in item ? item.person : item.questionFr;
}
export const pictureOf = (item: SiteItem) => ("image" in item ? item.image : "photo" in item ? item.photo : "portrait" in item ? item.portrait : "picture" in item ? item.picture : null);

const id = () => crypto.randomUUID();
/** The services that have no facts yet: one entry each at most. */
export const freeServices = (items: SiteItem[]) => serviceIds.filter((service) => !items.some((item) => "service" in item && item.service === service));
export const freePlaces = (items: SiteItem[]) => photoPlaces.filter((place) => !items.some((item) => "place" in item && item.place === place));
export function blankItem(section: SiteSection, items: SiteItem[]): SiteItem {
  if (section === "logos") return { id: id(), visible: true, kind: "client", name: "", image: null, link: null, agreedOn: null };
  if (section === "testimonials") return { id: id(), visible: true, quoteFr: "", quoteEn: null, person: "", roleFr: "", roleEn: null, company: "", photo: null, agreedOn: null };
  if (section === "questions") return { id: id(), visible: true, page: "home", questionFr: "", questionEn: null, answerFr: "", answerEn: null };
  if (section === "services") return { id: id(), visible: true, service: freeServices(items)[0], delayFr: null, delayEn: null, priceFr: null, priceEn: null, exampleFr: null, exampleEn: null };
  if (section === "projects") return { id: id(), visible: true, origin: "client", service: null, titleFr: "", titleEn: null, client: null, picture: null, problemFr: "", problemEn: null, workFr: "", workEn: null, resultFr: null, resultEn: null, link: null, agreedOn: null };
  if (section === "ideas") return { id: id(), visible: true, service: "data", titleFr: "", titleEn: null, purposeFr: "", purposeEn: null, audienceFr: "", audienceEn: null };
  if (section === "team") return { id: id(), visible: true, name: "", roleFr: "", roleEn: null, bioFr: null, bioEn: null, portrait: null, profile: null, agreedOn: null };
  if (section === "photos") return { id: id(), visible: true, place: freePlaces(items)[0], picture: null, altFr: "", altEn: null, captionFr: null, captionEn: null };
  return {
    id: id(), visible: true, tabFr: "", tabEn: null, titleFr: "", titleEn: null, from: null, until: null,
    columnsFr: ["", "", "", ""], columnsEn: [null, null, null, null], rows: [blankRow(), blankRow(), blankRow()],
  };
}
export const blankRow = (): SiteItem<"registers">["rows"][number] => ({ labelFr: "", labelEn: null, first: null, second: null, result: "", firstWritten: null, resultWritten: null, signalFr: null, signalEn: null, tone: "warning" });
