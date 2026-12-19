import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";

type Props = {
  page: number;
  pageCount: number;
  query: Record<string, string | number | boolean | undefined>;
  locale?: "fr" | "en";
  path?: string;
};

export function SupportPagination({ page, pageCount, query, locale, path = "/support" }: Props) {
  if (pageCount <= 1) return null;
  const en = locale === "en";
  function href(nextPage: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (!value || ["page", "ticketId", "messageId", "eventPage"].includes(key)) continue;
      const name = key === "assignedToDtscUserId" ? "assignedTo" : key === "overdueOnly" ? "overdue" : key;
      params.set(name, String(value));
    }
    params.set("page", String(nextPage));
    return path + "?" + params.toString() + "#tickets";
  }
  return (
    <nav
      aria-label={en ? "Ticket pages" : "Pages des tickets"}
      className="flex flex-wrap items-center justify-between gap-2 py-3"
    >
      {page > 1 ? (
        <Link prefetch={false} className="p-3" aria-label={en ? "Previous" : "Précédent"} href={href(page - 1)}>
          <ArrowLeft />
        </Link>
      ) : (
        <span />
      )}
      <span>
        {page} / {pageCount}
      </span>
      {page < pageCount ? (
        <Link prefetch={false} className="p-3" aria-label={en ? "Next" : "Suivant"} href={href(page + 1)}>
          <ArrowRight />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}
