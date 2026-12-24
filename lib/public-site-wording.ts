import type { PublicCard } from "@/lib/public-site";

/** Replaces the wording of a list of cards and keeps their icons. */
export const withWording = (cards: PublicCard[], wording: Array<[title: string, text: string]>): PublicCard[] =>
  cards.map((card, index) => ({ ...card, title: wording[index][0], text: wording[index][1] }));
