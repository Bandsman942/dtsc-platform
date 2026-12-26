import { createHash } from "node:crypto";
import { publicHref } from "@/lib/public-urls";

export const ACCOUNT_CONSENT_TYPE = "ACCOUNT_TERMS_AND_PRIVACY";
export const ACCOUNT_LEGAL_DOCUMENT_VERSION = "2026-12-26";

export type AccountConsentLocale = "fr" | "en";
/** Sentence in pieces: a piece with a path is a link on the screen. */
export type AccountConsentPart = { text: string; path?: string };

const WORDING = {
  fr: ["J’accepte les ", "Conditions d’utilisation", " et la ", "Politique de confidentialité", " de DTSC, version du ", "."],
  en: ["I accept the DTSC ", "Terms of Use", " and ", "Privacy Policy", ", version of ", "."],
} as const;

/**
 * The only place where the sentence of the sign-up page is written: the page shows `parts`, the proof keeps `text`.
 * Changing it changes nothing in the proofs already recorded. Former wording: docs/LEGAL_TEXTS.md.
 */
export function accountConsentStatement(locale: AccountConsentLocale) {
  const [start, terms, between, privacy, version, end] = WORDING[locale];
  const date = new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(ACCOUNT_LEGAL_DOCUMENT_VERSION));
  const termsPath = publicHref("/conditions-utilisation", locale);
  const privacyPath = publicHref("/politique-confidentialite", locale);
  const parts: AccountConsentPart[] = [
    { text: start },
    { text: terms, path: termsPath },
    { text: between },
    { text: privacy, path: privacyPath },
    { text: `${version}${date}${end}` },
  ];
  return { locale, version: ACCOUNT_LEGAL_DOCUMENT_VERSION, text: parts.map((part) => part.text).join(""), parts, termsPath, privacyPath };
}

export function digestAccountConsentStatement(statement: string) {
  return createHash("sha256").update(statement, "utf8").digest("hex");
}
