import type { PublicLocale } from "@/lib/public-locale";

type Wording = { name: string; short: string; purpose: string };

/** Laws quoted by the legal pages. Links lead to a public copy of the text, not to a commentary. */
export const laws = {
  digitalCode: {
    href: "https://www.refworld.org/node/150225",
    fr: { name: "Ordonnance-loi n° 23/010 du 13 mars 2023 portant Code du numérique (RDC)", short: "Code du numérique", purpose: "Services numériques, commerce électronique, données personnelles et cybersécurité." },
    en: { name: "Ordinance-Law No. 23/010 of 13 March 2023 on the Digital Code (DRC)", short: "Digital Code", purpose: "Digital services, e-commerce, personal data and cybersecurity." },
  },
  constitution: {
    href: "https://www.wipo.int/wipolex/fr/legislation/details/7449",
    fr: { name: "Constitution de la République démocratique du Congo du 18 février 2006", short: "Constitution", purpose: "Droit au respect de la vie privée et au secret des communications." },
    en: { name: "Constitution of the Democratic Republic of the Congo of 18 February 2006", short: "Constitution", purpose: "Right to privacy and to the secrecy of communications." },
  },
  malabo: {
    href: "https://au.int/en/treaties/african-union-convention-cyber-security-and-personal-data-protection",
    fr: { name: "Convention de l’Union africaine sur la cybersécurité et la protection des données à caractère personnel (Malabo, 27 juin 2014)", short: "Convention de Malabo", purpose: "Cadre africain, ratifié par la RDC en 2025." },
    en: { name: "African Union Convention on Cyber Security and Personal Data Protection (Malabo, 27 June 2014)", short: "Malabo Convention", purpose: "African framework, ratified by the DRC in 2025." },
  },
  health: {
    href: "https://extranet.who.int/mindbank/item/6906",
    fr: { name: "Loi n° 18/035 du 13 décembre 2018 fixant les principes fondamentaux relatifs à l’organisation de la santé publique (RDC)", short: "Loi sur la santé publique", purpose: "Dossier médical, secret professionnel et durée de conservation." },
    en: { name: "Law No. 18/035 of 13 December 2018 on the fundamental principles of public health organization (DRC)", short: "Public Health Law", purpose: "Medical records, professional secrecy and retention period." },
  },
  accounting: {
    href: "https://www.vie-publique.sn/documents/11026/acte-uniforme-droit-comptable-information-financiere-ohada-2017",
    fr: { name: "Acte uniforme OHADA relatif au droit comptable et à l’information financière du 26 janvier 2017", short: "Acte uniforme comptable OHADA", purpose: "Conservation des livres et des pièces comptables pendant dix ans." },
    en: { name: "OHADA Uniform Act on Accounting Law and Financial Reporting of 26 January 2017", short: "OHADA Accounting Act", purpose: "Accounting books and supporting documents kept for ten years." },
  },
  copyright: {
    href: "https://www.wipo.int/wipolex/en/text/492192",
    fr: { name: "Ordonnance-loi n° 86-033 du 5 avril 1986 portant protection des droits d’auteur et des droits voisins (RDC)", short: "Loi sur le droit d’auteur", purpose: "Protection des œuvres, des logiciels et des contenus." },
    en: { name: "Ordinance-Law No. 86-033 of 5 April 1986 on the Protection of Copyright and Neighboring Rights (DRC)", short: "Copyright Law", purpose: "Protection of works, software and content." },
  },
  gdpr: {
    href: "https://eur-lex.europa.eu/legal-content/EN-FR/TXT/?uri=CELEX%3A32016R0679",
    fr: { name: "Règlement (UE) 2016/679, RGPD", short: "RGPD", purpose: "Référence complémentaire, applicable aux personnes que le règlement protège." },
    en: { name: "Regulation (EU) 2016/679, GDPR", short: "GDPR", purpose: "Additional reference, applicable to the people it protects." },
  },
} satisfies Record<string, { href: string } & Record<PublicLocale, Wording>>;

export type LawKey = keyof typeof laws;
