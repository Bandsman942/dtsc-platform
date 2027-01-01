import { buildConsolePagination, parseConsolePagination } from "@/lib/console/console-pagination";
import { formatEnumLabelForLocale } from "@/lib/labels-i18n";

export function validDate(value?: string) {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value));
}

export function parsePeriod(period?: string, date?: string) {
  const days = [1, 7, 30, 90, 200, 365].includes(Number(period)) ? Number(period) : 30;
  const selectedDate = validDate(date) ? date : undefined;
  const end = selectedDate ? new Date(selectedDate + "T23:59:59.999+01:00") : new Date();
  const day = new Date(end.getTime() + 3600000).toISOString().slice(0, 10);
  const start = new Date(day + "T00:00:00+01:00");
  if (!selectedDate) start.setUTCDate(start.getUTCDate() - days + 1);
  return { days, selectedDate, start, end };
}

/** What a screen needs to write a date: never the whole account. */
export const userDates = ({ locale, timezone, dateFormat }: { locale: string | null; timezone: string | null; dateFormat: string | null }) => ({ locale, timezone, dateFormat });

export function enumValue<T extends Record<string, string>>(enumObject: T, value?: string): T[keyof T] | undefined {
  return value && Object.values(enumObject).includes(value) ? value as T[keyof T] : undefined;
}

export const enumOptions = (values: string[], locale: "fr" | "en") => values.map((value) => ({ value, label: formatEnumLabelForLocale(value, locale) }));

/** A list opened from the page of a company: the filter is named and can be removed, never hidden. */
export function companyFilter(t: (key: string) => string, organizationId?: string, name?: string | null) {
  return organizationId && name ? [{ name: "organizationId", label: t("console.filters.company"), value: organizationId, options: [{ value: organizationId, label: name }] }] : [];
}

/** Pages of a list counted here rather than in its dataset. */
export function listPage(total: number, page?: string, pageSize?: string) {
  const asked = parseConsolePagination({ page, pageSize });
  const pagination = buildConsolePagination(total, asked.page, asked.pageSize);
  return { pagination, skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize };
}

/** Address of a list with its filters and its page, without the open record. */
export function listHref(pathname: string, params: Record<string, string | undefined>) {
  const query = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return query.size ? `${pathname}?${query}` : pathname;
}
