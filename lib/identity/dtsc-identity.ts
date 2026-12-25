import { z } from "zod";
import { dtsc } from "@/lib/dtsc";

/**
 * Identity of DTSC as the public sees it. The Console edits it, `getDtscIdentity()` reads it.
 * The values below only apply to a field that nobody has edited yet. `null` = not provided: never shown, never guessed.
 */
const text = (max: number) => z.string().trim().min(1, "REQUIRED").max(max, "TOO_LONG").regex(/^[^<>\p{Cc}]*$/u, "CHARACTERS");
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), schema.nullable());
const phone = z.string().trim().min(1, "REQUIRED").regex(/^\+\d[\d ]{6,20}\d$/, "PHONE");
const social = (...hosts: string[]) => z.string().trim().max(200, "TOO_LONG").refine((value) => {
  if (!/^https:\/\/[^\s<>"']+$/.test(value) || !URL.canParse(value)) return false;
  const { hostname, username, port, pathname } = new URL(value);
  return !username && !port && pathname.length > 1 && hosts.some((host) => hostname === host || hostname.endsWith(`.${host}`));
}, "LINK");

export const dtscIdentitySchema = z.object({
  name: text(40),
  fullName: text(120),
  sloganFr: text(120),
  sloganEn: text(120),
  email: z.string().trim().toLowerCase().min(1, "REQUIRED").max(160, "TOO_LONG").email("EMAIL"),
  whatsapp: phone,
  phone: optional(phone),
  website: z.string().trim().toLowerCase().transform((value) => value.replace(/^https?:\/\//, "").replace(/\/+$/, "")).pipe(z.string().min(1, "REQUIRED").max(120, "TOO_LONG").regex(/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/, "WEBSITE")),
  hoursFr: optional(text(80)),
  hoursEn: optional(text(80)),
  replyFr: optional(text(80)),
  replyEn: optional(text(80)),
  address: optional(text(200)),
  city: text(80),
  countryFr: text(80),
  countryEn: text(80),
  legalForm: optional(text(80)),
  tradeRegister: optional(text(80)),
  nationalId: optional(text(80)),
  taxId: optional(text(80)),
  shareCapital: optional(text(80)),
  facebookUrl: optional(social("facebook.com")),
  instagramUrl: optional(social("instagram.com")),
  xUrl: optional(social("x.com", "twitter.com")),
  linkedinUrl: optional(social("linkedin.com")),
}).strict();

export type DtscIdentity = z.infer<typeof dtscIdentitySchema>;
export type DtscIdentityField = keyof DtscIdentity;
export type IdentityLocale = "fr" | "en";

export const dtscIdentityFields = Object.keys(dtscIdentitySchema.shape) as DtscIdentityField[];
/** Details every online business must display (Digital Code, article 52). */
export const legalIdentityFields = ["legalForm", "address", "tradeRegister", "nationalId", "taxId", "shareCapital"] as const satisfies readonly DtscIdentityField[];

const DEFAULT_COUNTRY = "République démocratique du Congo";
export const defaultDtscIdentity: DtscIdentity = {
  name: dtsc.name,
  fullName: dtsc.fullName,
  sloganFr: dtsc.slogan,
  sloganEn: dtsc.sloganEn,
  email: dtsc.email,
  whatsapp: dtsc.whatsapp,
  phone: null,
  website: dtsc.website,
  hoursFr: null,
  hoursEn: null,
  replyFr: null,
  replyEn: null,
  address: null,
  city: "Kinshasa",
  countryFr: DEFAULT_COUNTRY,
  countryEn: "Democratic Republic of the Congo",
  legalForm: null,
  tradeRegister: null,
  nationalId: null,
  taxId: null,
  shareCapital: null,
  facebookUrl: "https://www.facebook.com/dtsc-platform",
  instagramUrl: "https://www.instagram.com/dtsc.platform",
  xUrl: "https://x.com/dtscplatform",
  linkedinUrl: null,
};

/** Stored values over the defaults. An unreadable field keeps its default instead of breaking a public page. */
export function resolveDtscIdentity(stored: unknown): DtscIdentity {
  const values = stored && typeof stored === "object" ? stored as Record<string, unknown> : {};
  return Object.fromEntries(dtscIdentityFields.map((field) => {
    const parsed = field in values ? dtscIdentitySchema.shape[field].safeParse(values[field]) : null;
    return [field, parsed?.success ? parsed.data : defaultDtscIdentity[field]];
  })) as DtscIdentity;
}

export const identitySlogan = (identity: DtscIdentity, locale: IdentityLocale) => locale === "en" ? identity.sloganEn : identity.sloganFr;
export const identityLocation = (identity: DtscIdentity, locale: IdentityLocale) => `${identity.city}, ${locale === "en" ? identity.countryEn : identity.countryFr}`;
/** `message` is what the visitor finds already written in WhatsApp. */
export const identityWhatsappHref = (identity: Pick<DtscIdentity, "whatsapp">, message?: string) => `https://wa.me/${identity.whatsapp.replace(/\D/g, "")}${message ? `?text=${encodeURIComponent(message)}` : ""}`;
/** Opening hours or usual reply time. Without its English version, the French one is shown and declared as French. */
export function identityPromise(identity: DtscIdentity, kind: "hours" | "reply", locale: IdentityLocale): { text: string; lang?: "fr" } | null {
  const french = identity[`${kind}Fr`];
  if (!french) return null;
  const english = identity[`${kind}En`];
  return locale === "fr" ? { text: french } : english ? { text: english } : { text: french, lang: "fr" };
}
export const identitySocialLinks = (identity: DtscIdentity) => [identity.facebookUrl, identity.instagramUrl, identity.xUrl, identity.linkedinUrl].filter((url): url is string => Boolean(url));
export const identityCopyright = (identity: DtscIdentity, locale: IdentityLocale) =>
  `© ${new Date().getFullYear()} ${identity.name} — ${identity.fullName}. ${locale === "en" ? "All rights reserved." : "Tous droits réservés."}`;

/** Organization for search engines: only what DTSC has provided. */
export function identityStructuredData(identity: DtscIdentity, locale: IdentityLocale) {
  return {
    name: identity.fullName,
    alternateName: identity.name,
    legalName: identity.fullName,
    slogan: identitySlogan(identity, locale),
    email: identity.email,
    telephone: (identity.phone ?? identity.whatsapp).replace(/ /g, ""),
    ...(identity.taxId ? { taxID: identity.taxId } : {}),
    address: {
      "@type": "PostalAddress",
      ...(identity.address ? { streetAddress: identity.address } : {}),
      addressLocality: identity.city,
      addressCountry: identity.countryFr === DEFAULT_COUNTRY ? "CD" : identity.countryEn,
    },
    sameAs: identitySocialLinks(identity),
  };
}

/** `<` is escaped: a value typed in the Console can never close the script element. */
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });

/** Identity lines given to the assistants. They prevail over anything else the prompt says. */
export const identityForAssistant = (identity: DtscIdentity) => [
  `Identité actuelle de DTSC, qui fait foi : ${identity.name} - ${identity.fullName}, ${identityLocation(identity, "fr")}.`,
  `Slogan : ${identity.sloganFr} (${identity.sloganEn}).`,
  `Contact : ${identity.email}, WhatsApp ${identity.whatsapp}${identity.phone ? `, téléphone ${identity.phone}` : ""}, site ${identity.website}${identitySocialLinks(identity).length ? `, réseaux sociaux ${identitySocialLinks(identity).join(" ")}` : ""}.`,
  ...(identity.hoursFr ? [`Horaires : ${identity.hoursFr}.`] : []),
  ...(identity.replyFr ? [`Délai de réponse habituel : ${identity.replyFr}.`] : []),
].join("\n");

const WRITTEN = /contact@dtsc-platform\.com|Data and Tech Solutions Consulting|(?<=\b(?:basée? à|based in) )Kinshasa|\bKinshasa(?=-based)|\bDTSC\b(?! (?:Platform|Account|Support|Console|Documentation)\b)/g;
/** Same content with the current name, email and city instead of the ones written in the texts. Product names stay. */
export function withIdentity<T>(content: T, identity: DtscIdentity): T {
  if (typeof content === "string") {
    return content.replace(WRITTEN, (match) => match === "Kinshasa" ? identity.city : match === "DTSC" ? identity.name : match.includes("@") ? identity.email : identity.fullName) as T;
  }
  if (Array.isArray(content)) return content.map((item) => withIdentity(item, identity)) as T;
  if (content && typeof content === "object" && Object.getPrototypeOf(content) === Object.prototype && !("$$typeof" in content)) {
    return Object.fromEntries(Object.entries(content).map(([key, value]) => [key, /^(?:id|href|slug|key)$/.test(key) ? value : withIdentity(value, identity)])) as T;
  }
  return content;
}
