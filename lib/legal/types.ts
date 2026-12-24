import type { LawKey } from "@/lib/legal/references";

export type LegalPageKey = "terms" | "privacy" | "cookies";

export type LegalBlock =
  | { type: "text"; text: string }
  | { type: "list"; items: string[] }
  | { type: "table"; caption: string; head: string[]; rows: string[][] };

/** `articles` follows the numbering of the law and is shown next to its name. */
export type LegalReference = { law: LawKey; articles?: string };

export type LegalSection = {
  id: string;
  title: string;
  /** One plain sentence for a reader who will not read the article. */
  summary: string;
  blocks: LegalBlock[];
  references: LegalReference[];
};

export type LegalDocument = {
  title: string;
  intro: string;
  essentials: Array<{ title: string; text: string }>;
  sections: LegalSection[];
};
