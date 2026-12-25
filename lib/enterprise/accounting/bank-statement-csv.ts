import { translateEnterpriseFinance } from "@/lib/i18n";

export type ParsedBankLine = {
  transactionDate: string;
  valueDate?: string;
  description: string;
  reference?: string;
  counterparty?: string;
  debit: string;
  credit: string;
  runningBalance?: string;
};

/** `delimiter`: the one of the whole file. A comma is also the decimal mark of French amounts. */
function parseCsvRow(row: string, delimiter: string) {
  const values: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < row.length; index += 1) {
    const character = row[index];
    if (character === '"') {
      if (quoted && row[index + 1] === '"') { current += '"'; index += 1; }
      else quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      values.push(current.trim());
      current = "";
    } else current += character;
  }
  values.push(current.trim());
  return values;
}

function safeText(value: string) {
  const trimmed = value.trim();
  return /^[=+@]/.test(trimmed) || /^-[^\d.,]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

/** `31/12/2026` or `2026-12-31`. Read as the day first: left as it is, a browser would take the month first. */
function civilDate(value: string) {
  const [, day, month, year] = value.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/) || [];
  const iso = year ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : value.trim();
  const date = new Date(`${iso}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : null;
}

/** The bank file, as Excel writes it in French (`;` and `1 000,25`) or in English (`,` and `1000.25`). */
export function parseBankCsv(content: string, locale: "fr" | "en"): ParsedBankLine[] {
  const rows = content.replace(/^\uFEFF/, "").split(/\r?\n/).filter((row) => row.trim());
  if (rows.length < 2) throw new Error(translateEnterpriseFinance(locale, "cashCsvNoRows"));
  const delimiter = [";", "\t", ","].find((mark) => rows[0].includes(mark)) || ",";
  const headers = parseCsvRow(rows[0], delimiter).map((value) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\s_-]+/g, ""));
  const indexFor = (...names: string[]) => headers.findIndex((header) => names.includes(header));
  const indexes = {
    transactionDate: indexFor("date", "transactiondate", "datedoperation"),
    valueDate: indexFor("valuedate", "datedevaleur"),
    description: indexFor("description", "libelle", "label"),
    reference: indexFor("reference", "ref"),
    counterparty: indexFor("counterparty", "contrepartie", "tiers"),
    debit: indexFor("debit"),
    credit: indexFor("credit"),
    runningBalance: indexFor("balance", "solde", "runningbalance"),
  };
  if (indexes.transactionDate < 0 || indexes.description < 0 || (indexes.debit < 0 && indexes.credit < 0)) throw new Error(translateEnterpriseFinance(locale, "cashCsvRequiredColumns"));
  return rows.slice(1).map((row, rowIndex) => {
    const cells = parseCsvRow(row, delimiter);
    const transactionDate = cells[indexes.transactionDate] ? civilDate(cells[indexes.transactionDate]) : "";
    const valueDate = indexes.valueDate >= 0 && cells[indexes.valueDate] ? civilDate(cells[indexes.valueDate]) : undefined;
    const description = safeText(cells[indexes.description] || "");
    if (transactionDate === null || valueDate === null) throw new Error(`${rowIndex + 2}: ${translateEnterpriseFinance(locale, "csvDateUnreadable")}`);
    if (!transactionDate || !description) throw new Error(`${rowIndex + 2}: ${translateEnterpriseFinance(locale, "lineIncomplete")}`);
    return {
      transactionDate,
      valueDate,
      description,
      reference: indexes.reference >= 0 ? safeText(cells[indexes.reference] || "") || undefined : undefined,
      counterparty: indexes.counterparty >= 0 ? safeText(cells[indexes.counterparty] || "") || undefined : undefined,
      debit: indexes.debit >= 0 ? (cells[indexes.debit] || "0").replace(/\s/g, "").replace(",", ".") : "0",
      credit: indexes.credit >= 0 ? (cells[indexes.credit] || "0").replace(/\s/g, "").replace(",", ".") : "0",
      runningBalance: indexes.runningBalance >= 0 ? (cells[indexes.runningBalance] || "").replace(/\s/g, "").replace(",", ".") || undefined : undefined,
    };
  });
}
