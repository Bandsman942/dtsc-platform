import { z } from "zod";
import type { LedgerPage } from "@/lib/public-i18n/home";
import type { PublicLocale } from "@/lib/public-locale";
import { photoPlaces, serviceIds, type PhotoPlace, type ServiceId } from "@/lib/public-urls";

/**
 * Sections of the public site that the Console edits. This file holds the checks, shared by the form and the server,
 * and what a page may show: a hidden item, an agreement date or a scheduled date never reaches a visitor.
 */
export const siteSections = ["registers", "logos", "testimonials", "questions", "services", "projects", "ideas", "team", "photos"] as const;
export type SiteSection = (typeof siteSections)[number];

export const siteLimits = {
  registers: { stored: 12, visible: 5 },
  logos: { stored: 60, visible: 60 },
  testimonials: { stored: 30, visible: 3 },
  questions: { stored: 40, visible: 40 },
  services: { stored: serviceIds.length, visible: serviceIds.length },
  // Far above what a page needs: these lists only have a limit so that one request stays reasonable.
  projects: { stored: 300, visible: 300 },
  ideas: { stored: 100, visible: 100 },
  team: { stored: 60, visible: 60 },
  photos: { stored: photoPlaces.length, visible: photoPlaces.length },
} as const satisfies Record<SiteSection, { stored: number; visible: number }>;

/** Day in Kinshasa (UTC+1, no daylight saving time). */
export const kinshasaToday = () => new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);

const text = (max: number) => z.string().trim().min(1, "REQUIRED").max(max, "TOO_LONG").regex(/^[^<>\p{Cc}]*$/u, "CHARACTERS");
const paragraph = (max: number) => z.string().trim().transform((value) => value.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n")).pipe(z.string().min(1, "REQUIRED").max(max, "TOO_LONG").regex(/^(?:[^<>\p{Cc}]|\n)*$/u, "CHARACTERS"));
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), schema.nullable());
const date = z.string().refine((value) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value), "DATE");
const agreement = optional(date.refine((value) => value <= kinshasaToday(), "DATE_FUTURE"));
const link = z.string().trim().max(300, "TOO_LONG").refine((value) => {
  if (!/^https:\/\/[^\s<>"']+$/.test(value) || !URL.canParse(value)) return false;
  const { username, port, hostname } = new URL(value);
  return !username && !port && hostname.includes(".");
}, "LINK");
/** Only an image sent through the Console. */
const image = z.string().regex(/^\/api\/public\/publication-images\/publications\/[A-Za-z0-9_-]{1,120}\/[a-f0-9-]{36}\.(?:png|jpg|webp)(?:\?v=\d{1,16})?$/, "IMAGE");
/** The screens of DTSC Platform delivered with the site. The English page shows the English one. */
const ownScreen = z.string().regex(/^\/brand\/dtsc-platform-(?:dashboard|stock)-fr\.webp$/, "IMAGE");
/** A page of this site, or a complete https address. */
const pageOrLink = z.union([z.string().trim().regex(/^\/(?:[a-z0-9-]+\/?)*$/), link], { error: "LINK" });
const base = { id: z.string().regex(/^[a-z0-9-]{1,40}$/, "ID"), visible: z.boolean() };

type Missing = { visible: boolean } & Record<string, unknown>;
/** Shown means provable: an item without its proof can be kept, not displayed. */
const requiredWhenVisible = (codes: Record<string, string>) => (item: Missing, context: z.RefinementCtx) => {
  if (item.visible) for (const [field, message] of Object.entries(codes)) if (!item[field]) context.addIssue({ code: "custom", path: [field], message });
};

const figure = text(12);
const registerRow = z.object({
  labelFr: text(24), labelEn: optional(text(24)),
  first: optional(figure), second: optional(figure), result: figure,
  firstWritten: optional(figure), resultWritten: optional(figure),
  signalFr: optional(text(32)), signalEn: optional(text(32)),
  tone: z.enum(["danger", "warning", "success"]),
}).strict();
const column = text(14);
const registerItem = z.object({
  ...base,
  tabFr: text(12), tabEn: optional(text(12)),
  titleFr: text(40), titleEn: optional(text(40)),
  columnsFr: z.tuple([column, column, column, column]),
  columnsEn: z.tuple([optional(column), optional(column), optional(column), optional(column)]),
  rows: z.array(registerRow).min(3, "TOO_FEW_ROWS").max(6, "TOO_MANY_ROWS"),
  from: optional(date), until: optional(date),
}).strict().superRefine((item, context) => {
  if (item.from && item.until && item.from > item.until) context.addIssue({ code: "custom", path: ["until"], message: "DATE_ORDER" });
});

const logoItem = z.object({
  ...base,
  kind: z.enum(["client", "partner"]),
  name: text(60),
  image: optional(image),
  link: optional(link),
  agreedOn: agreement,
}).strict().superRefine(requiredWhenVisible({ image: "IMAGE_REQUIRED", agreedOn: "AGREEMENT" }));

const testimonialItem = z.object({
  ...base,
  quoteFr: text(280), quoteEn: optional(text(280)),
  person: text(60),
  roleFr: text(60), roleEn: optional(text(60)),
  company: text(60),
  photo: optional(image),
  agreedOn: agreement,
}).strict().superRefine(requiredWhenVisible({ agreedOn: "AGREEMENT" }));

export const questionPages = ["home", "platform", "pricing", "contact"] as const;
export type QuestionPage = (typeof questionPages)[number];
const questionItem = z.object({
  ...base,
  page: z.enum(questionPages),
  questionFr: text(140), questionEn: optional(text(140)),
  answerFr: paragraph(900), answerEn: optional(paragraph(900)),
}).strict();

/** What only DTSC can say of a service: how long it usually takes, from which price, and one job really done. */
const serviceItem = z.object({
  ...base,
  service: z.enum(serviceIds),
  delayFr: optional(text(60)), delayEn: optional(text(60)),
  priceFr: optional(text(60)), priceEn: optional(text(60)),
  exampleFr: optional(paragraph(600)), exampleEn: optional(paragraph(600)),
}).strict().superRefine((item, context) => {
  if (item.visible && !item.delayFr && !item.priceFr && !item.exampleFr) context.addIssue({ code: "custom", path: ["delayFr"], message: "ONE_FACT" });
});

/** A piece of work really delivered. The one of a client needs a name to give and a written agreement. */
export const projectOrigins = ["own", "client"] as const;
const projectItem = z.object({
  ...base,
  origin: z.enum(projectOrigins),
  service: optional(z.enum(serviceIds)),
  titleFr: text(80), titleEn: optional(text(80)),
  client: optional(text(80)),
  picture: optional(z.union([image, ownScreen], { error: "IMAGE" })),
  problemFr: paragraph(400), problemEn: optional(paragraph(400)),
  workFr: paragraph(600), workEn: optional(paragraph(600)),
  resultFr: optional(paragraph(400)), resultEn: optional(paragraph(400)),
  link: optional(pageOrLink),
  agreedOn: agreement,
}).strict().superRefine((item, context) => {
  if (item.origin === "client") requiredWhenVisible({ client: "REQUIRED", agreedOn: "AGREEMENT" })(item, context);
});

/** A project a visitor can ask for. Never presented as delivered. */
const ideaItem = z.object({
  ...base,
  service: z.enum(serviceIds),
  titleFr: text(80), titleEn: optional(text(80)),
  purposeFr: text(120), purposeEn: optional(text(120)),
  audienceFr: text(80), audienceEn: optional(text(80)),
}).strict();

const teamItem = z.object({
  ...base,
  name: text(80),
  roleFr: text(80), roleEn: optional(text(80)),
  bioFr: optional(paragraph(500)), bioEn: optional(paragraph(500)),
  portrait: optional(image),
  profile: optional(link),
  agreedOn: agreement,
}).strict().superRefine(requiredWhenVisible({ agreedOn: "AGREEMENT" }));

const photoItem = z.object({
  ...base,
  place: z.enum(photoPlaces),
  picture: optional(image),
  altFr: text(140), altEn: optional(text(140)),
  captionFr: optional(text(120)), captionEn: optional(text(120)),
}).strict().superRefine(requiredWhenVisible({ picture: "PHOTO_REQUIRED" }));

export const siteItemSchemas = { registers: registerItem, logos: logoItem, testimonials: testimonialItem, questions: questionItem, services: serviceItem, projects: projectItem, ideas: ideaItem, team: teamItem, photos: photoItem } as const;
export type SiteItems = { [S in SiteSection]: Array<z.infer<(typeof siteItemSchemas)[S]>> };
export type SiteItem<S extends SiteSection = SiteSection> = SiteItems[S][number];

const always = (item: { visible: boolean } & Partial<Record<"from" | "until", string | null>>) => item.visible && !item.from && !item.until;

const sectionSchema = <S extends SiteSection>(section: S) => z.array(siteItemSchemas[section]).max(siteLimits[section].stored, "TOO_MANY").superRefine((value, context) => {
  const items = value as Array<{ id: string; visible: boolean }>;
  if (new Set(items.map(({ id }) => id)).size !== items.length) context.addIssue({ code: "custom", message: "ID" });
  if (items.filter(({ visible }) => visible).length > siteLimits[section].visible) context.addIssue({ code: "custom", message: "TOO_MANY_VISIBLE" });
  const once = <K extends string>(field: K, message: string) => (value as Array<Record<K, string>>).forEach((item, index, all) => {
    if (all.findIndex((other) => other[field] === item[field]) < index) context.addIssue({ code: "custom", path: [index, field], message });
  });
  if (section === "services") once("service", "SERVICE_TWICE");
  if (section === "photos") once("place", "PLACE_TWICE");
  if (section === "registers" && !items.some(always)) context.addIssue({ code: "custom", message: "ONE_REGISTER" });
});
export const siteSectionSchemas = {
  registers: sectionSchema("registers"), logos: sectionSchema("logos"), testimonials: sectionSchema("testimonials"), questions: sectionSchema("questions"), services: sectionSchema("services"),
  projects: sectionSchema("projects"), ideas: sectionSchema("ideas"), team: sectionSchema("team"), photos: sectionSchema("photos"),
} as const;

/** `{ "2.agreedOn": "AGREEMENT", "": "TOO_MANY_VISIBLE" }`: the form finds the item and the field again. */
export const issueCodes = (issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>) =>
  Object.fromEntries([...issues].reverse().map(({ path, message }) => [path.map(String).join("."), message]));

/** Stored items that are still readable. One damaged item never hides the others and never breaks a page. */
export function readSiteItems<S extends SiteSection>(section: S, stored: unknown): SiteItems[S] {
  if (!Array.isArray(stored)) return [] as unknown as SiteItems[S];
  return stored.flatMap((item) => {
    const parsed = siteItemSchemas[section].safeParse(item);
    return parsed.success ? [parsed.data] : [];
  }) as unknown as SiteItems[S];
}

/** Does a French text of this item wait for its English version? */
export function englishMissing(item: Record<string, unknown>): boolean {
  return Object.entries(item).some(([key, value]) => {
    if (key === "rows") return (value as Array<Record<string, unknown>>).some(englishMissing);
    if (!key.endsWith("Fr") || !value) return false;
    const english = item[`${key.slice(0, -2)}En`];
    return Array.isArray(value) ? value.some((_, index) => !(english as unknown[] | undefined)?.[index]) : !english;
  });
}

type Shown = { id: string; /** Set when the page is in English and the text is not translated yet. */ lang?: "fr" };
export type LogoView = Shown & { name: string; image: string; link: string | null };
export type TestimonialView = Shown & { quote: string; person: string; role: string; company: string; photo: string | null };
export type QuestionView = Shown & { question: string; answer: string[] };
export type ServiceFactsView = Shown & { delay: string | null; price: string | null; example: string[] };
export type ProjectView = Shown & { title: string; client: string | null; service: ServiceId | null; picture: string | null; problem: string[]; work: string[]; result: string[]; link: string | null };
export type IdeaView = Shown & { service: ServiceId; title: string; purpose: string; audience: string };
export type MemberView = Shown & { name: string; role: string; bio: string[]; portrait: string | null; profile: string | null };
export type PhotoView = Shown & { picture: string; alt: string; caption: string | null };
export type SiteContent = { registers: LedgerPage[]; clients: LogoView[]; partners: LogoView[]; testimonials: TestimonialView[]; questions: Record<QuestionPage, QuestionView[]>; services: Partial<Record<ServiceId, ServiceFactsView>>;
  projects: Record<(typeof projectOrigins)[number], ProjectView[]>; ideas: IdeaView[]; team: MemberView[]; photos: Partial<Record<PhotoPlace, PhotoView>> };

/** « 1 180 » is written « 1,180 » in English, « 12,50 » is « 12.50 ». Anything else is a word: unchanged. */
const englishFigure = (value: string) => /^-?\d{1,3}(?:[ \u00a0\u202f]?\d{3})*(?:,\d+)?$/.test(value) ? value.replace(",", ".").replace(/[ \u00a0\u202f]/g, ",") : value;

function wording(item: Record<string, unknown>, locale: PublicLocale) {
  const english = locale === "en" && !englishMissing(item);
  return {
    pick: (french: string, translated: string | null) => (english && translated ? translated : french),
    figure: (value: string | null) => (value && english ? englishFigure(value) : value ?? undefined),
    lang: locale === "en" && !english ? { lang: "fr" as const } : {},
  };
}

export function toLedgerPage(item: SiteItem<"registers">, locale: PublicLocale): LedgerPage {
  const { pick, figure: write, lang } = wording(item, locale);
  return {
    id: item.id, ...lang, tab: pick(item.tabFr, item.tabEn), title: pick(item.titleFr, item.titleEn),
    columns: item.columnsFr.map((name, index) => pick(name, item.columnsEn[index])) as LedgerPage["columns"],
    rows: item.rows.map((row) => ({
      label: pick(row.labelFr, row.labelEn), first: write(row.first), second: write(row.second), result: write(row.result) ?? row.result,
      firstWritten: write(row.firstWritten), resultWritten: write(row.resultWritten),
      ...(row.signalFr ? { signal: pick(row.signalFr, row.signalEn), tone: row.tone } : {}),
    })),
  };
}

export function toTestimonial(item: SiteItem<"testimonials">, locale: PublicLocale): TestimonialView {
  const { pick, lang } = wording(item, locale);
  return { id: item.id, ...lang, quote: pick(item.quoteFr, item.quoteEn), person: item.person, role: pick(item.roleFr, item.roleEn), company: item.company, photo: item.photo };
}

export function toQuestion(item: SiteItem<"questions">, locale: PublicLocale): QuestionView {
  const { pick, lang } = wording(item, locale);
  return { id: item.id, ...lang, question: pick(item.questionFr, item.questionEn), answer: pick(item.answerFr, item.answerEn).split(/\n+/) };
}

export function toServiceFacts(item: SiteItem<"services">, locale: PublicLocale): ServiceFactsView {
  const { pick, lang } = wording(item, locale);
  const fact = (french: string | null, translated: string | null) => (french ? pick(french, translated) : null);
  return { id: item.id, ...lang, delay: fact(item.delayFr, item.delayEn), price: fact(item.priceFr, item.priceEn), example: fact(item.exampleFr, item.exampleEn)?.split(/\n+/) ?? [] };
}

const paragraphs = (value: string | null) => value?.split(/\n+/) ?? [];

export function toProject(item: SiteItem<"projects">, locale: PublicLocale): ProjectView {
  const { pick, lang } = wording(item, locale);
  return {
    id: item.id, ...lang, title: pick(item.titleFr, item.titleEn), client: item.origin === "client" ? item.client : null, service: item.service, link: item.link,
    picture: locale === "en" && item.picture ? item.picture.replace(/^(\/brand\/.*)-fr\.webp$/, "$1-en.webp") : item.picture,
    problem: paragraphs(pick(item.problemFr, item.problemEn)), work: paragraphs(pick(item.workFr, item.workEn)), result: paragraphs(item.resultFr && pick(item.resultFr, item.resultEn)),
  };
}

export function toIdea(item: SiteItem<"ideas">, locale: PublicLocale): IdeaView {
  const { pick, lang } = wording(item, locale);
  return { id: item.id, ...lang, service: item.service, title: pick(item.titleFr, item.titleEn), purpose: pick(item.purposeFr, item.purposeEn), audience: pick(item.audienceFr, item.audienceEn) };
}

export function toMember(item: SiteItem<"team">, locale: PublicLocale): MemberView {
  const { pick, lang } = wording(item, locale);
  return { id: item.id, ...lang, name: item.name, role: pick(item.roleFr, item.roleEn), bio: paragraphs(item.bioFr && pick(item.bioFr, item.bioEn)), portrait: item.portrait, profile: item.profile };
}

export function toPhoto(item: SiteItem<"photos">, locale: PublicLocale): PhotoView {
  const { pick, lang } = wording(item, locale);
  return { id: item.id, ...lang, picture: item.picture ?? "", alt: pick(item.altFr, item.altEn), caption: item.captionFr && pick(item.captionFr, item.captionEn) };
}

export const toLogo = ({ id, name, image: file, link: href }: SiteItem<"logos">): LogoView[] => (file ? [{ id, name, image: file, link: href }] : []);

/** Exactly what the site shows today. The preview of the Console uses it too. */
export function publicSiteContent(items: SiteItems, locale: PublicLocale, today = kinshasaToday()): SiteContent {
  const visible = <T extends { visible: boolean }>(list: T[]) => list.filter((item) => item.visible);
  const logos = visible(items.logos);
  return {
    registers: visible(items.registers).filter((item) => (!item.from || item.from <= today) && (!item.until || today <= item.until)).slice(0, siteLimits.registers.visible).map((item) => toLedgerPage(item, locale)),
    clients: logos.filter(({ kind }) => kind === "client").flatMap(toLogo),
    partners: logos.filter(({ kind }) => kind === "partner").flatMap(toLogo),
    testimonials: visible(items.testimonials).slice(0, siteLimits.testimonials.visible).map((item) => toTestimonial(item, locale)),
    questions: Object.fromEntries(questionPages.map((page) => [page, visible(items.questions).filter((item) => item.page === page).map((item) => toQuestion(item, locale))])) as SiteContent["questions"],
    services: Object.fromEntries(visible(items.services).map((item) => [item.service, toServiceFacts(item, locale)])),
    projects: Object.fromEntries(projectOrigins.map((origin) => [origin, visible(items.projects).filter((item) => item.origin === origin).map((item) => toProject(item, locale))])) as SiteContent["projects"],
    ideas: visible(items.ideas).map((item) => toIdea(item, locale)),
    team: visible(items.team).map((item) => toMember(item, locale)),
    photos: Object.fromEntries(visible(items.photos).filter((item) => item.picture).map((item) => [item.place, toPhoto(item, locale)])),
  };
}

/** How many items a visitor sees in one section. */
export function shownItems(content: SiteContent, section: SiteSection): number {
  if (section === "logos") return content.clients.length + content.partners.length;
  return Object.values(content[section]).flat().length;
}
