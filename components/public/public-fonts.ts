import { Playwrite_BE_WAL, Schibsted_Grotesk } from "next/font/google";

/** Print: every text of the public website. */
const print = Schibsted_Grotesk({ subsets: ["latin"], display: "swap" });
/** Handwriting: what a client says or writes, never what DTSC answers. */
const hand = Playwrite_BE_WAL({ weight: "400", display: "swap" });

/** The page and the dialogs opened outside it read the same two names. */
export const publicFontStyles = `body:has(.dtsc-public-header){--font-public-print:${print.style.fontFamily};--font-public-hand:${hand.style.fontFamily}}`;
