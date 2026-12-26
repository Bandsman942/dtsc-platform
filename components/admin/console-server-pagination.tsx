import Link from "next/link";
import type { ConsolePagination } from "@/lib/console/console-pagination";
import { cn } from "@/lib/utils";

/** Pages of a list read by the server. Filters and the open view stay in the address. One page: the total alone. */
export function ConsoleServerPagination({
  pagination, pathname, searchParams, focus, pageKey = "page", locale = "fr",
}: {
  pagination: ConsolePagination; pageKey?: string; pathname: string;
  searchParams: Record<string, string | undefined>;
  focus?: string | null; locale?: "fr" | "en";
}) {
  const en = locale === "en";
  const href = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(searchParams)) if (value) params.set(key, value);
    if (focus) params.set("focus", focus);
    params.set(pageKey, String(page));
    params.set("pageSize", String(pagination.pageSize));
    return `${pathname}?${params.toString()}`;
  };
  const minPage = Math.max(1, pagination.page - 2);
  const maxPage = Math.min(pagination.totalPages, minPage + 4);
  const startPage = Math.max(1, maxPage - 4);
  const pages = Array.from({ length: maxPage - startPage + 1 }, (_, i) => startPage + i);
  const number = (value: number) => value.toLocaleString(en ? "en-US" : "fr-FR");
  const navLink = (target: number, label: string, enabled: boolean, current = false) => (
    <Link key={label} href={href(target)} aria-disabled={!enabled} tabIndex={enabled ? 0 : -1}
      aria-current={current ? "page" : undefined}
      className={cn("inline-flex min-h-11 min-w-11 items-center justify-center rounded-control px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus",
        current ? "bg-dtsc-selected font-semibold text-dtsc-ink" : enabled ? "font-medium text-dtsc-muted hover:bg-dtsc-soft hover:text-dtsc-ink" : "pointer-events-none text-dtsc-muted opacity-50")}>
      {label}
    </Link>
  );
  return (
    <nav data-console-server-pagination
      className="mt-3 flex min-w-0 max-w-full flex-wrap items-center justify-between gap-2"
      aria-label={en ? "Pages of the list" : "Pages de la liste"}>
      <p className="min-w-0 break-words text-meta text-dtsc-muted">
        {number(pagination.total)} {en ? pagination.total === 1 ? "item" : "items" : pagination.total > 1 ? "éléments" : "élément"}
        {pagination.totalPages > 1 ? ` · page ${number(pagination.page)} ${en ? "of" : "sur"} ${number(pagination.totalPages)}` : null}
      </p>
      {pagination.totalPages > 1 ? <div className="flex min-w-0 flex-wrap gap-1">
        {navLink(Math.max(1, pagination.page - 1), en ? "Previous" : "Précédent", pagination.hasPreviousPage)}
        {pages.map((page) => navLink(page, String(page), true, page === pagination.page))}
        {navLink(Math.min(pagination.totalPages, pagination.page + 1), en ? "Next" : "Suivant", pagination.hasNextPage)}
      </div> : null}
    </nav>
  );
}
