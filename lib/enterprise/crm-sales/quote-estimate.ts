/** The amounts of a quote while it is typed, as exact decimal texts. The server computes them again when the quote is saved. */
export type QuoteEstimate = { subtotal: string; discount: string; tax: string; total: string };
export type QuoteEstimateLine = { quantity: string; unitPrice: string; discountRate: string; taxRate: string };

/** "12.345" with 2 decimals → 1235: whole units, so that no binary rounding slips in. Half goes up, as on the server. */
function units(value: string, decimals: number) {
  const match = /^\s*(\d*)(?:[.,](\d*))?\s*$/.exec(value);
  if (!match || !(match[1] || match[2])) return null;
  const fraction = (match[2] || "").padEnd(decimals + 1, "0");
  const kept = BigInt((match[1] || "0") + fraction.slice(0, decimals));
  return fraction[decimals] >= "5" ? kept + BigInt(1) : kept;
}

/** Half up division of two positive whole numbers. */
function divide(value: bigint, by: bigint) {
  return (value * BigInt(2) + by) / (by * BigInt(2));
}

/**
 * Same steps and same roundings as `createEnterpriseQuote`: line subtotal, discount, then tax, each rounded to the cent.
 * `null` while a line cannot be counted: an amount is never invented.
 */
export function estimateQuote(lines: QuoteEstimateLine[]): QuoteEstimate | null {
  let [subtotal, discount, tax] = [BigInt(0), BigInt(0), BigInt(0)];
  for (const line of lines) {
    const quantity = units(line.quantity, 6);
    const unitPrice = units(line.unitPrice, 2);
    const discountRate = units(line.discountRate || "0", 4);
    const taxRate = units(line.taxRate || "0", 4);
    if (quantity === null || unitPrice === null || discountRate === null || taxRate === null || discountRate > BigInt(1_000_000) || taxRate > BigInt(1_000_000)) return null;
    const lineSubtotal = divide(quantity * unitPrice, BigInt(1_000_000));
    const lineDiscount = divide(lineSubtotal * discountRate, BigInt(1_000_000));
    subtotal += lineSubtotal;
    discount += lineDiscount;
    tax += divide((lineSubtotal - lineDiscount) * taxRate, BigInt(1_000_000));
  }
  const amount = (cents: bigint) => cents.toString().padStart(3, "0").replace(/(\d{2})$/, ".$1");
  return { subtotal: amount(subtotal), discount: amount(discount), tax: amount(tax), total: amount(subtotal - discount + tax) };
}
