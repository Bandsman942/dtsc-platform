import { Prisma } from "@prisma/client";

export type Values = Record<string, string | number | boolean | Date | Prisma.Decimal | null | undefined>;

const plain = (value: Values[string]) => value instanceof Date ? value.toISOString() : value instanceof Prisma.Decimal ? value.toFixed(2) : value ?? null;
/** What this write changes, with what stood there before: the history keeps both. */
export function changesBetween(before: Values, after: Values) {
  return Object.keys(after).filter((field) => plain(before[field]) !== plain(after[field])).map((field) => ({ field, from: plain(before[field]), to: plain(after[field]) }));
}

const LONG_TEXT = ["description", "mitigationPlan", "notes"];
/** A long text keeps its former words only: the new ones are on the record. */
export const historyOf = (changes: ReturnType<typeof changesBetween>) => changes.map((change) => LONG_TEXT.includes(change.field) ? { field: change.field, from: change.from } : change);
