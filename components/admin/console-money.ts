/** An amount in its own currency, as the reader writes numbers. Never a conversion. */
export function consoleMoney(amount: string | number, currency: string, dateLocale: string) {
  return `${new Intl.NumberFormat(dateLocale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(amount))} ${currency}`;
}
