export type OfferText = { name: string; nameEn?: string | null; description?: string; descriptionEn?: string | null };

/**
 * The words of an offer in the language of the reader (#1339). French is always there. Without an English text,
 * the French one is shown and declared as French, so that a screen reader pronounces it correctly.
 */
export function offerText<T extends OfferText>(offer: T, locale: string | null | undefined) {
  const english = locale === "en";
  const pick = (french: string, translation: string | null | undefined) => english && translation ? { text: translation, lang: undefined } : { text: french, lang: english ? "fr" as const : undefined };
  const name = pick(offer.name, offer.nameEn);
  const description = pick(offer.description ?? "", offer.descriptionEn);
  return { name: name.text, nameLang: name.lang, description: description.text, descriptionLang: description.lang };
}
