import { Playwrite_BE_WAL, Schibsted_Grotesk } from "next/font/google";

// The two typefaces of the public site, for the preview only: the Console never loads them in advance.
// The handwriting has no subset, so Next.js does not preload it either.
const print = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", preload: false });
const hand = Playwrite_BE_WAL({ weight: "400", display: "swap" });

export const previewFontStyles = `body{--font-public-print:${print.style.fontFamily};--font-public-hand:${hand.style.fontFamily}}`;
