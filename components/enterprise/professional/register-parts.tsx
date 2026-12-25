"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { professionalErpT, useProfessionalErpLocale } from "@/components/enterprise/professional/professional-erp-i18n";
import { Button } from "@/components/ui/button";
import { ContextActions, type BusinessContextAction } from "@/components/workspace/context-actions";

/** A total that has not been read is left out: a zero would be a false figure. */
export function knownTotal<V>(collection: { loading: boolean; error: string; items: unknown[] }, value: V) {
  return collection.error || (collection.loading && !collection.items.length) ? undefined : value;
}

/** The two things looked for first, at the same place on every line: how much, and where it stands. `inRecord`: at the top of a record, with its text. */
export function RegisterStanding({ amount, children, inRecord = false }: { amount?: ReactNode; children?: ReactNode; inRecord?: boolean }) {
  return <span className={`flex min-w-0 max-w-full flex-wrap items-center gap-x-2 gap-y-1${inRecord ? "" : " sm:justify-end"}`}>
    {amount !== undefined ? <span className="min-w-0 text-body font-semibold tabular-nums text-dtsc-ink [overflow-wrap:anywhere]">{amount}</span> : null}
    {children}
  </span>;
}

/** Nothing to show for a single page. */
export function RegisterPager({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (page: number) => void }) {
  const locale = useProfessionalErpLocale();
  if (pageCount <= 1) return null;
  return <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 text-meta text-dtsc-muted">
    <span>{professionalErpT(locale, "common.pageOf", { page, pageCount })}</span>
    <div className="flex gap-2">
      <Button variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>{professionalErpT(locale, "common.previous")}</Button>
      <Button variant="outline" disabled={page >= pageCount} onClick={() => onPage(page + 1)}>{professionalErpT(locale, "common.next")}</Button>
    </div>
  </div>;
}

/** What the person does next, always in sight, and the rest behind "…". A dialog opens in the place of the record, never above it. */
export function RecordFooter({ label, actions, next, busy = false, onClose }: { label: string; actions: BusinessContextAction[]; next?: string; busy?: boolean; onClose: () => void }) {
  const main = actions.find((action) => action.id === next);
  const others = actions.filter((action) => action !== main).map((action) => ({ ...action, disabled: busy || action.disabled, onSelect: () => { onClose(); action.onSelect(); } }));
  const Icon = main?.icon;
  // Without a next step, one or two actions stay in sight: a lone "…" would hide them.
  if (!main && others.length <= 2) return <>{others.map((action) => <Button key={action.id} type="button" variant="outline" className={action.destructive ? "text-dtsc-danger" : undefined} disabled={action.disabled} onClick={action.onSelect}>{action.icon ? <action.icon aria-hidden="true" /> : null}{action.label}</Button>)}</>;
  return <>
    {others.length ? <ContextActions label={label} orientation="horizontal" actions={others} /> : null}
    {main ? <Button type="button" disabled={busy || main.disabled} onClick={main.onSelect}>{Icon ? <Icon aria-hidden="true" /> : null}{main.label}</Button> : null}
  </>;
}

/** One figure of a record: its name, then its value. */
export function RecordFacts({ facts }: { facts: Array<{ label: string; value: ReactNode }> }) {
  return <dl className="grid min-w-0 gap-x-6 gap-y-3 sm:grid-cols-2">
    {facts.map((fact) => <div key={fact.label} className="min-w-0"><dt className="text-meta text-dtsc-muted">{fact.label}</dt><dd className="mt-0.5 min-w-0 text-body text-dtsc-ink [overflow-wrap:anywhere]">{fact.value}</dd></div>)}
  </dl>;
}

/** `null` and not the state of the router: with it, Next.js would not pass the new address on to `useSearchParams`. */
export function replaceAddress(change: (params: URLSearchParams) => void) {
  const url = new URL(window.location.href);
  change(url.searchParams);
  window.history.replaceState(null, "", url.pathname + url.search + url.hash);
}

/**
 * The address holds the view, and a tap changes it at once. Next can miss a change made while the page is still starting:
 * the screen would keep its former view under the new address. What was asked last therefore stays here until Next follows.
 */
export function useAddress() {
  const known = useSearchParams();
  const former = known.toString();
  const [asked, setAsked] = useState<{ former: string; params: URLSearchParams } | null>(null);
  const change = useCallback((update: (params: URLSearchParams) => void) => { replaceAddress(update); setAsked({ former, params: new URLSearchParams(window.location.search) }); }, [former]);
  return [asked && asked.former === former ? asked.params : known, change] as const;
}

/**
 * A notification names one record in the address. It opens wherever the record stands in the list, with the rights of
 * the list. Closing it clears the address, so that a refresh does not open it again. `entityType`: the links between
 * modules name the record and its kind instead (`recordId` and `entityType`).
 */
export function useAddressedRecord<T>({ param, entityType, endpoint, onFound, onMissing }: { param: string; entityType?: string; endpoint: string; onFound: (item: T) => void; onMissing: () => void }) {
  const address = useSearchParams();
  const id = address.get(param) || (entityType && address.get("entityType") === entityType ? address.get("recordId") : "") || "";
  const handlers = useRef({ onFound, onMissing });
  useEffect(() => { handlers.current = { onFound, onMissing }; });
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void fetch(`${endpoint}?${new URLSearchParams({ id, page: "1", pageSize: "5" })}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json().catch(() => null) as { items?: Array<T & { id: string }> } | null;
        const item = response.ok ? body?.items?.find((candidate) => candidate.id === id) : undefined;
        if (controller.signal.aborted) return;
        if (item) handlers.current.onFound(item); else handlers.current.onMissing();
      })
      .catch(() => { if (!controller.signal.aborted) handlers.current.onMissing(); });
    return () => controller.abort();
  }, [endpoint, id]);
  return () => { if (id) replaceAddress((params) => { [param, "section", "recordId", "entityType"].forEach((name) => params.delete(name)); }); };
}
