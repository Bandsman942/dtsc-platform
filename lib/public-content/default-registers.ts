import type { SiteItems } from "@/lib/public-content/site-content";
import { publicHomeCopy } from "@/lib/public-i18n/home";

/** The three sample registers of the site, in the shape of the Console. Shown until somebody publishes others. */
export const defaultRegisters: SiteItems["registers"] = publicHomeCopy.fr.ledger.pages.map((page, index) => {
  const english = publicHomeCopy.en.ledger.pages[index];
  return {
    id: page.id, visible: true, from: null, until: null,
    tabFr: page.tab, tabEn: english.tab, titleFr: page.title, titleEn: english.title,
    columnsFr: page.columns, columnsEn: english.columns,
    rows: page.rows.map((row, line) => ({
      labelFr: row.label, labelEn: english.rows[line].label,
      first: row.first ?? null, second: row.second ?? null, result: row.result,
      firstWritten: row.firstWritten ?? null, resultWritten: row.resultWritten ?? null,
      signalFr: row.signal ?? null, signalEn: english.rows[line].signal ?? null, tone: row.tone ?? "success",
    })),
  };
});
