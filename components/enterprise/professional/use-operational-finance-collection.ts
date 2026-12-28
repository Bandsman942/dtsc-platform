"use client";

import { useEffect, useMemo, useState } from "react";
import { financeClientLocale, safeFinanceError, type FinanceLocale } from "@/components/enterprise/professional/finance-professional-ui";
import { FinanceApiError, type FinanceRecord } from "@/components/enterprise/professional/finance-professional-workspace-shared";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import type { MonetaryScopes } from "@/lib/enterprise/common/analytics";

type Pagination = { page: number; pageSize: number; total: number; pageCount: number };
const EMPTY_PAGINATION: Pagination = { page: 1, pageSize: 25, total: 0, pageCount: 1 };
const EMPTY_TOTALS: MonetaryScopes = { filteredTotals: [], generalTotals: [], pageTotals: [] };
const NO_ITEMS: never[] = [];
const NO_TOTALS: Record<string, number> = {};
/** A name is typed in one go: the server is asked once, not at each letter. */
const SEARCH_DELAY_MS = 300;

type FinanceReadPayload = {
  error?: string;
  items?: unknown;
  pagination?: Pagination;
  metrics?: Record<string, unknown>;
  statusTotals?: Record<string, number>;
  filteredTotals?: MonetaryScopes["filteredTotals"];
  generalTotals?: MonetaryScopes["generalTotals"];
  pageTotals?: MonetaryScopes["pageTotals"];
  [key: string]: unknown;
};

/** Reads retain the authoritative status and code, never arbitrary backend text. */
export async function fetchOperationalFinanceJson(endpoint: string, options: { signal?: AbortSignal; fallbackCode?: string } = {}): Promise<FinanceReadPayload> {
  let response: Response;
  try {
    response = await fetch(endpoint, { cache: "no-store", signal: options.signal });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new FinanceApiError({ code: "FINANCE_READ_NETWORK_UNAVAILABLE", status: 0 });
  }
  const value: unknown = await response.json().catch(() => null);
  const body = value && typeof value === "object" && !Array.isArray(value) ? value as FinanceReadPayload : null;
  if (!response.ok) {
    throw new FinanceApiError({
      code: typeof body?.error === "string" ? body.error : options.fallbackCode || "FINANCE_COLLECTION_READ_FAILED",
      status: response.status,
    });
  }
  if (!body) throw new FinanceApiError({ code: "FINANCE_RESPONSE_INVALID", status: response.status });
  return body;
}

export function useOperationalFinanceCollection<T extends FinanceRecord>({
  endpoint,
  page,
  search,
  status,
  filters,
  refreshKey,
  locale: preferredLocale,
}: {
  endpoint: string;
  page: number;
  search?: string;
  status?: string;
  filters?: Record<string, string | boolean | undefined>;
  refreshKey: number;
  locale?: FinanceLocale;
}) {
  const locale = financeClientLocale(preferredLocale);
  const [items, setItems] = useState<T[]>([]);
  const [pagination, setPagination] = useState<Pagination>(EMPTY_PAGINATION);
  const [metrics, setMetrics] = useState<Record<string, unknown>>({});
  const [amountTotals, setAmountTotals] = useState<MonetaryScopes>(EMPTY_TOTALS);
  const [statusTotals, setStatusTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  /** The list these lines came from: another one never shows them, not even for one frame. */
  const [source, setSource] = useState(endpoint);
  const [error, setError] = useState("");
  const [refreshed, setRefreshed] = useState(0);
  const wanted = search?.trim() || "";
  const [term, setTerm] = useState(wanted);

  useEffect(() => {
    if (wanted === term) return;
    const timer = window.setTimeout(() => setTerm(wanted), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [term, wanted]);

  // "Actualiser", in the header of the module, reads the list again.
  useEffect(() => {
    const refresh = () => setRefreshed((value) => value + 1);
    window.addEventListener(MODULE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh);
  }, []);
  const filterQuery = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== "" && value !== false) params.set(key, String(value));
    });
    return params.toString();
  }, [filters]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(filterQuery);
    params.set("page", String(page));
    params.set("pageSize", "25");
    if (term) params.set("search", term);
    if (status) params.set("status", status);
    setLoading(true);
    setError("");
    fetchOperationalFinanceJson(`${endpoint}?${params.toString()}`, { signal: controller.signal })
      .then((body) => {
        if (controller.signal.aborted) return;
        setAmountTotals({
          filteredTotals: Array.isArray(body.filteredTotals) ? body.filteredTotals : [],
          generalTotals: Array.isArray(body.generalTotals) ? body.generalTotals : [],
          pageTotals: Array.isArray(body.pageTotals) ? body.pageTotals : [],
        });
        setItems(Array.isArray(body.items) ? body.items : []);
        setSource(endpoint);
        setPagination(body.pagination || EMPTY_PAGINATION);
        setMetrics(body.metrics || {});
        setStatusTotals(body.statusTotals || {});
      })
      .catch((requestError) => {
        if (controller.signal.aborted || (requestError instanceof DOMException && requestError.name === "AbortError")) return;
        setAmountTotals(EMPTY_TOTALS);
        setItems([]);
        setSource(endpoint);
        setPagination(EMPTY_PAGINATION);
        setMetrics({});
        setStatusTotals({});
        setError(safeFinanceError(requestError, locale === "en" ? "This Finance view could not be loaded." : "Impossible de charger cette vue Finance.", locale));
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, page, refreshKey, refreshed, term, status, filterQuery, locale]);

  if (source !== endpoint) return { items: NO_ITEMS as T[], pagination: EMPTY_PAGINATION, metrics: NO_TOTALS as Record<string, unknown>, statusTotals: NO_TOTALS, ...EMPTY_TOTALS, loading: true, error: "" };
  return { items, pagination, metrics, statusTotals, ...amountTotals, loading, error };
}

export async function fetchOperationalFinanceRecord<T extends FinanceRecord>(endpoint: string, recordId: string): Promise<T | null> {
  const params = new URLSearchParams({ page: "1", pageSize: "5", recordId });
  const body = await fetchOperationalFinanceJson(`${endpoint}?${params.toString()}`, { fallbackCode: "FINANCE_RECORD_READ_FAILED" });
  return Array.isArray(body.items) ? (body.items[0] as T | undefined) || null : null;
}
