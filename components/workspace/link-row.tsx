import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/** One item of a list that leads somewhere. The whole line opens it, and the link is named after the item. */
export function LinkRow({ href, title, meta, badges, prefetch = false, ...data }: { href: string; title: ReactNode; meta?: ReactNode; badges?: ReactNode; prefetch?: boolean; "data-action-kind"?: string; "data-internal-action-kind"?: string }) {
  return (
    <article {...data} data-link-row className="relative flex min-h-11 min-w-0 items-center gap-2 px-2 py-3 transition-colors hover:bg-dtsc-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-dtsc-focus">
      <div className="min-w-0 flex-1">
        <Link href={href} prefetch={prefetch} className="break-words text-body font-semibold text-dtsc-ink outline-none [overflow-wrap:anywhere] after:absolute after:inset-0">{title}</Link>
        {meta ? <p className="mt-0.5 break-words text-meta text-dtsc-muted">{meta}</p> : null}
        {badges ? <div className="mt-1.5 flex min-w-0 flex-wrap gap-1.5 empty:hidden">{badges}</div> : null}
      </div>
      <ChevronRight className="size-5 shrink-0 text-dtsc-muted" aria-hidden="true" />
    </article>
  );
}
