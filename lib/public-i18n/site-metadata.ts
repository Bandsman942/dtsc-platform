// Default title, description and link preview of the public website.
const fr = {
  title: "DTSC | 7 leviers numériques de performance",
  description: "DTSC aide les organisations à améliorer leur performance grâce à sept leviers numériques complémentaires.",
  template: "%s | Site public",
  keywords: ["DTSC", "Data & BI", "intelligence artificielle", "solutions digitales", "audit", "formations", "marketing digital", "imprimerie numérique", "Kinshasa", "RDC", "Afrique"],
  openGraphLocale: "fr_CD",
  logo: "Logo DTSC",
};

const en: typeof fr = {
  title: "DTSC | 7 digital services for better performance",
  description: "DTSC helps organizations improve their performance with seven complementary digital services.",
  // Neutral suffix: some pages still have a French title.
  template: "%s | DTSC",
  keywords: ["DTSC", "Data & BI", "artificial intelligence", "digital solutions", "audit", "training", "digital marketing", "digital printing", "Kinshasa", "DRC", "Africa"],
  openGraphLocale: "en_US",
  logo: "DTSC logo",
};

export const publicSiteMetadata = { fr, en };
