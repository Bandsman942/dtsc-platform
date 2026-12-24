"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { BookOpen, CircleHelp, LifeBuoy, Search } from "lucide-react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Input } from "@/components/ui/input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { MODULE_REFRESH_EVENT } from "@/components/workspace/module-refresh-button";
import { cn } from "@/lib/utils";

export type ProfessionalPagination = { page: number; pageSize: number; total: number; pageCount: number };

export class ProfessionalApiError extends Error {
  readonly code: string;
  readonly clientMessage: string | null;
  readonly details: unknown;
  readonly status: number;
  readonly supportReference: string | null;

  constructor({
    code,
    clientMessage,
    details,
    status,
    supportReference = null,
  }: {
    code: string;
    clientMessage: string | null;
    details: unknown;
    status: number;
    supportReference?: string | null;
  }) {
    const supportSuffix = supportReference && clientMessage && !clientMessage.includes(supportReference)
      ? ` · Support: ${supportReference}`
      : "";
    super(`${clientMessage || code}${supportSuffix}`);
    this.name = "ProfessionalApiError";
    this.code = code;
    this.clientMessage = clientMessage;
    this.details = details;
    this.status = status;
    this.supportReference = supportReference;
  }
}

type ProfessionalRequestOptions = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  payload?: unknown;
  cache?: RequestCache;
  fallbackCode?: string;
  fallbackMessage?: string;
};

function professionalApiError(
  body: { error?: string; message?: string; details?: unknown; supportReference?: string } | null,
  status: number,
  fallbackCode: string,
  fallbackMessage?: string,
) {
  const code = typeof body?.error === "string" && body.error.trim() ? body.error.trim() : fallbackCode;
  const clientMessage = typeof body?.message === "string" && body.message.trim()
    ? body.message.trim()
    : fallbackMessage?.trim() || null;
  const supportReference = typeof body?.supportReference === "string" && body.supportReference.trim()
    ? body.supportReference.trim()
    : null;
  return new ProfessionalApiError({ code, clientMessage, details: body?.details, status, supportReference });
}

export async function professionalRequest<T = Record<string, unknown>>(
  endpoint: string,
  options: ProfessionalRequestOptions = {},
): Promise<T> {
  const {
    method = "GET",
    payload,
    cache = "no-store",
    fallbackCode = method === "GET" ? "PROFESSIONAL_READ_FAILED" : "PROFESSIONAL_MUTATION_FAILED",
    fallbackMessage,
  } = options;
  const response = await fetch(endpoint, {
    method,
    cache,
    headers: payload === undefined ? undefined : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await response.json().catch(() => null) as ({ error?: string; message?: string; details?: unknown; supportReference?: string } & Record<string, unknown>) | null;
  if (!response.ok || !body) throw professionalApiError(body, response.status || 500, fallbackCode, fallbackMessage);
  return body as T;
}

const professionalUiCopy = {
  fr: {
    loadFailed: "Chargement impossible.",
    tabNavigation: "Navigation du module",
    search: "Rechercher…",
    userGuide: "Guide utilisateur",
    contactSupport: "Contacter le support",
    permissions: "Permissions et configuration",
  },
  en: {
    loadFailed: "Unable to load data.",
    tabNavigation: "Module navigation",
    search: "Search…",
    userGuide: "User guide",
    contactSupport: "Contact support",
    permissions: "Permissions and configuration",
  },
} as const;

function uiCopy(locale: string | null | undefined) {
  return professionalUiCopy[locale === "en" ? "en" : "fr"];
}

export function useProfessionalCollection<T, TExtra extends Record<string, unknown> = Record<string, never>>({
  endpoint,
  params,
  refreshKey = 0,
}: {
  endpoint: string;
  params: URLSearchParams;
  refreshKey?: number;
}) {
  const locale = useAppLocale();
  const copy = uiCopy(locale);
  const [items, setItems] = useState<T[]>([]);
  const [pagination, setPagination] = useState<ProfessionalPagination>({ page: 1, pageSize: 20, total: 0, pageCount: 1 });
  const [metrics, setMetrics] = useState<Record<string, number>>({});
  const [extra, setExtra] = useState<TExtra>({} as TExtra);
  const [canManage, setCanManage] = useState(false);
  const [canWrite, setCanWrite] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const serializedParams = params.toString();
  const requestRevision = useRef(0);

  const load = useCallback(async () => {
    const revision = ++requestRevision.current;
    setLoading(true);
    setError("");
    try {
      const body = await professionalRequest<TExtra & { items?: T[]; pagination?: ProfessionalPagination; metrics?: Record<string, number>; canManage?: boolean; canWrite?: boolean }>(
        `${endpoint}?${serializedParams}`,
        { fallbackCode: "PROFESSIONAL_COLLECTION_READ_FAILED", fallbackMessage: copy.loadFailed },
      );
      if (revision !== requestRevision.current) return;
      if (!body?.items || !body.pagination) {
        throw new ProfessionalApiError({
          code: "PROFESSIONAL_COLLECTION_INVALID",
          clientMessage: copy.loadFailed,
          details: null,
          status: 502,
        });
      }
      setItems(body.items);
      setPagination(body.pagination);
      setMetrics(body.metrics || {});
      setCanManage(Boolean(body.canManage));
      setCanWrite(Boolean(body.canWrite ?? body.canManage));
      const rest = Object.fromEntries(
        Object.entries(body).filter(([key]) => !["items", "pagination", "metrics", "canManage", "canWrite"].includes(key)),
      );
      setExtra(rest as TExtra);
    } catch (loadError) {
      if (revision === requestRevision.current) setError(loadError instanceof Error ? loadError.message : copy.loadFailed);
    } finally {
      if (revision === requestRevision.current) setLoading(false);
    }
  }, [copy.loadFailed, endpoint, serializedParams]);

  useEffect(() => { void load(); return () => { requestRevision.current++; }; }, [load, refreshKey]);
  // The refresh of the header reaches the lists read by the browser (#1363, #1366).
  useEffect(() => {
    const refresh = () => { void load(); };
    window.addEventListener(MODULE_REFRESH_EVENT, refresh);
    return () => window.removeEventListener(MODULE_REFRESH_EVENT, refresh);
  }, [load]);
  return { items, pagination, metrics, extra, canManage, canWrite, loading, error, reload: load };
}

export async function professionalMutation(endpoint: string, payload: unknown, method: "POST" | "PATCH" | "DELETE" = "POST") {
  return professionalRequest<Record<string, unknown>>(endpoint, {
    method,
    payload,
    fallbackCode: "PROFESSIONAL_MUTATION_FAILED",
  });
}

export function ProfessionalTabs<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  /** `attention`: what waits in a tab, said in words and shown as a dot. */
  items: Array<{ id: T; label: string; count?: number; attention?: string }>;
  label?: string;
}) {
  const locale = useAppLocale();
  const railRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const active = rail.querySelector<HTMLElement>("[data-professional-tab-active='true']");
    active?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [value]);

  // Totals arrive after the first render and push the tabs: keep the open one in view, without moving the page.
  const widths = items.map((item) => `${item.count ?? ""}${item.attention ?? ""}`).join("|");
  useEffect(() => {
    const rail = railRef.current;
    const active = rail?.querySelector<HTMLElement>("[data-professional-tab-active='true']");
    if (!rail || !active) return;
    const [outer, inner] = [rail.getBoundingClientRect(), active.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right) rail.scrollLeft += inner.left + inner.width / 2 - outer.left - outer.width / 2;
  }, [widths]);

  return (
    <nav
      ref={railRef}
      aria-label={label || uiCopy(locale).tabNavigation}
      data-professional-tabs
      data-horizontal-rail
      className="flex w-full min-w-0 max-w-full snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-0.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          data-professional-tab-active={value === item.id ? "true" : undefined}
          aria-pressed={value === item.id}
          onClick={() => onChange(item.id)}
          className={cn(
            "inline-flex min-h-11 shrink-0 snap-center items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-dtsc-focus",
            value === item.id ? "border-transparent bg-dtsc-selected font-semibold text-dtsc-ink" : "border-dtsc-border bg-dtsc-surface font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink",
          )}
        >
          {item.label}{item.count !== undefined ? ` · ${item.count}` : ""}
          {item.attention ? <span className="relative size-2 shrink-0 rounded-full bg-dtsc-warning" title={item.attention}><span className="sr-only">{item.attention}</span></span> : null}
        </button>
      ))}
    </nav>
  );
}

export function ProfessionalSearch({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder?: string; label?: string }) {
  const locale = useAppLocale();
  return (
    <div className="relative min-w-0">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-dtsc-muted" />
      <Input value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} placeholder={placeholder || uiCopy(locale).search} className="min-h-11 rounded-xl pl-9" />
    </div>
  );
}

export function ProfessionalFormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-t border-dtsc-border pt-5 first:border-t-0 first:pt-0">
      <legend className="px-0 text-heading text-dtsc-ink">{title}</legend>
      {description ? <p className="mt-1 text-meta text-dtsc-muted">{description}</p> : null}
      <div className="mt-4 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function ProfessionalHelp({ moduleCode }: { moduleCode: string }) {
  const locale = useAppLocale();
  const copy = uiCopy(locale);
  return (
    <div data-professional-help className="grid border-t border-dtsc-border pt-2 text-sm text-dtsc-muted sm:grid-cols-3 sm:gap-3">
      <Link href={`/help/enterprise?module=${encodeURIComponent(moduleCode)}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold text-dtsc-blue hover:bg-dtsc-soft"><BookOpen className="size-4 shrink-0" aria-hidden="true" />{copy.userGuide}</Link>
      <Link href="/support" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold text-dtsc-blue hover:bg-dtsc-soft"><LifeBuoy className="size-4 shrink-0" aria-hidden="true" />{copy.contactSupport}</Link>
      <Link href="/enterprise-admin" className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold text-dtsc-blue hover:bg-dtsc-soft"><CircleHelp className="size-4 shrink-0" aria-hidden="true" />{copy.permissions}</Link>
    </div>
  );
}

export function ProfessionalError({ message, notify = true }: { message: string; notify?: boolean }) {
  useToastMessage(notify ? message : null, "error");
  return <div role="alert" className="rounded-xl border border-dtsc-danger/25 bg-dtsc-danger-soft px-4 py-3 text-sm font-semibold text-dtsc-danger">{message}</div>;
}

export function ProfessionalLoading({ rows = 4 }: { rows?: number }) {
  return <div className="grid gap-3">{Array.from({ length: rows }).map((_, index) => <div key={index} className="h-24 animate-pulse rounded-xl bg-dtsc-soft" />)}</div>;
}
