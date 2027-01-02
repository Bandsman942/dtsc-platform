/** What a report says first, read from its snapshot. Money is never added up between two currencies, nor guessed when it is missing. */
type Dict = Record<string, unknown>;
const record = (value: unknown): Dict => value && typeof value === "object" && !Array.isArray(value) ? value as Dict : {};
const list = (value: unknown) => Array.isArray(value) ? value.map(record) : [];
const num = (value: unknown) => { const read = Number(value); return Number.isFinite(read) ? read : 0; };
const str = (value: unknown) => typeof value === "string" ? value : "";
/** Amounts have two decimals: a sum keeps them exact. */
const cents = (value: unknown) => Math.round(num(value) * 100);
const money = (value: number) => value / 100;

export type ReportPart = { id: string; name: string | null; amount: number; planned?: number; count?: number };
export type PartKind = "department" | "category" | "line" | "supplier" | "status";
export type ReportParts = { kind: PartKind; parts: ReportPart[] };
export type CurrencyFigures = {
  currency: string;
  budget?: { planned: number; actual: number; committed: number; available: number; percent: number };
  expenses?: { amount: number; count: number; unbudgeted: number };
  purchases?: { amount: number; count: number; dropped: number; unbudgeted: number };
  /** The part that spent more than planned, the furthest first. */ over: ReportPart[]; groups: ReportParts[];
};
export type ReportLine = { id: string; name: string; group: string; currency: string; planned: number; committed: number; actual: number; available: number; url: string | null };
export type ReportFigures = { currencies: CurrencyFigures[]; receipts: number | null; lines: ReportLine[]; truncated: boolean; totalLines: number };
/** A purchase that was refused or cancelled was asked for, but never bought. */
const DROPPED = ["CANCELLED", "REJECTED"];

function gather(rows: Dict[], key: (row: Dict) => string, name: (row: Dict) => string | null, amount: (row: Dict) => unknown, planned?: (row: Dict) => unknown) {
  const parts = new Map<string, { id: string; name: string | null; amount: number; planned: number; count: number }>();
  for (const row of rows) {
    const id = key(row);
    const part = parts.get(id) || { id, name: name(row), amount: 0, planned: 0, count: 0 };
    part.amount += cents(amount(row)); part.planned += planned ? cents(planned(row)) : 0; part.count += num(row.count);
    parts.set(id, part);
  }
  return [...parts.values()].map((part): ReportPart => ({ id: part.id, name: part.name, amount: money(part.amount), ...(planned ? { planned: money(part.planned) } : { count: part.count }) })).sort((left, right) => right.amount - left.amount);
}
const ofCurrency = (rows: Dict[], currency: string) => rows.filter((row) => str(row.currency) === currency);
const internal = (url: unknown) => { const read = str(url); return read.startsWith("/enterprise-modules/") && !read.includes("\\") ? read : null; };

/** `null`: the report was made by another module, in a form of its own. */
export function reportFigures(snapshot: unknown): ReportFigures | null {
  const envelope = record(snapshot);
  const data = record(envelope.data || snapshot);
  const schema = str(data.schema);
  const empty = { receipts: null, lines: [], truncated: false, totalLines: 0 };
  if (schema.startsWith("budget-vs-actual")) {
    const lines = list(data.lines);
    // The widest heading that every line has: a line left aside would make the bars say less than the total.
    const kind: PartKind = lines.length && lines.every((line) => str(line.departmentId)) ? "department" : lines.some((line) => str(line.category)) ? "category" : "line";
    const key = (line: Dict) => kind === "department" ? str(line.departmentId) : kind === "category" ? str(line.category) : str(line.budgetLineId);
    const name = (line: Dict) => kind === "department" ? null : kind === "category" ? str(line.category) || null : str(line.name) || str(line.code) || null;
    return {
      ...empty, truncated: data.truncated === true, totalLines: num(data.totalLineCount) || lines.length,
      lines: lines.map((line) => ({ id: str(line.budgetLineId), name: str(line.name) || str(line.code), group: str(line.budgetTitle) || str(line.budgetReference), currency: str(line.currency), planned: num(line.planned), committed: num(line.committed), actual: num(line.actual), available: num(line.available), url: internal(line.deepLink) })),
      currencies: list(data.currencies).map((entry) => {
        const currency = str(entry.currency);
        const parts = gather(ofCurrency(lines, currency), key, name, (line) => line.actual, (line) => line.planned);
        const over = parts.filter((part) => part.amount > (part.planned ?? 0)).sort((left, right) => (right.amount - (right.planned ?? 0)) - (left.amount - (left.planned ?? 0)));
        return { currency, budget: budgetOf(entry), over, groups: parts.length ? [{ kind, parts }] : [] };
      }),
    };
  }
  if (schema.startsWith("expense-summary")) return {
    ...empty,
    currencies: list(data.currencies).map((entry) => {
      const currency = str(entry.currency);
      const groups: ReportParts[] = [
        { kind: "category", parts: gather(ofCurrency(list(data.byCategory), currency), (row) => str(row.category), (row) => str(row.category) === "UNCATEGORIZED" ? null : str(row.category) || null, (row) => row.amount) },
        { kind: "department", parts: gather(ofCurrency(list(data.byDepartment), currency), (row) => str(row.departmentId), () => null, (row) => row.amount) },
        { kind: "supplier", parts: gather(ofCurrency(list(data.bySupplier), currency), (row) => str(row.supplierId), (row) => str(row.supplier) || null, (row) => row.amount) },
      ];
      return { currency, expenses: { amount: num(entry.amount), count: num(entry.count), unbudgeted: num(ofCurrency(list(data.unbudgeted), currency)[0]?.amount) }, over: [], groups: groups.filter((group, index) => index === 0 ? group.parts.length : group.parts.some((part) => part.id)) };
    }),
  };
  if (schema.startsWith("procurement-summary")) {
    const byStatus = list(data.byStatus);
    return {
      ...empty, receipts: num(data.receiptCount),
      currencies: [...new Set(byStatus.map((row) => str(row.currency)))].map((currency) => ({
        currency, purchases: purchasesOf(ofCurrency(byStatus, currency), ofCurrency(list(data.unbudgeted), currency)), over: [],
        groups: ([
          { kind: "supplier", parts: gather(ofCurrency(list(data.bySupplier), currency), (row) => str(row.supplierId), (row) => str(row.supplier) || null, (row) => row.amount) },
          { kind: "status", parts: gather(ofCurrency(byStatus, currency), (row) => str(row.status), (row) => str(row.status), (row) => row.amount) },
        ] satisfies ReportParts[]).filter((group) => group.parts.length),
      })),
    };
  }
  if (schema.startsWith("finance-overview")) {
    const budgets = list(data.budgetCurrencies), expenses = list(data.expenseCurrencies), purchases = list(data.procurementByStatus);
    return {
      ...empty,
      currencies: [...new Set([...budgets, ...expenses, ...purchases].map((row) => str(row.currency)))].filter(Boolean).map((currency) => {
        const budget = ofCurrency(budgets, currency)[0], expense = ofCurrency(expenses, currency)[0], bought = ofCurrency(purchases, currency);
        return {
          currency, over: [], groups: [], ...(budget ? { budget: budgetOf(budget) } : {}),
          ...(expense ? { expenses: { amount: num(expense.amount), count: num(expense.count), unbudgeted: num(ofCurrency(list(data.unbudgetedExpenses), currency)[0]?.amount) } } : {}),
          ...(bought.length ? { purchases: purchasesOf(bought, ofCurrency(list(data.unbudgetedPurchases), currency)) } : {}),
        };
      }),
    };
  }
  return null;
}
const budgetOf = (entry: Dict) => ({ planned: num(entry.planned), actual: num(entry.actual), committed: num(entry.committed), available: num(entry.available), percent: num(entry.utilizationPercent) });
function purchasesOf(byStatus: Dict[], unbudgeted: Dict[]) {
  const sum = (rows: Dict[]) => money(rows.reduce((total, row) => total + cents(row.amount), 0));
  return { amount: sum(byStatus), count: byStatus.reduce((total, row) => total + num(row.count), 0), dropped: sum(byStatus.filter((row) => DROPPED.includes(str(row.status)))), unbudgeted: num(unbudgeted[0]?.amount) };
}
