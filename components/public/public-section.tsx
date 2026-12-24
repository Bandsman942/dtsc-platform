import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

const grounds = {
  cloth: "dtsc-cloth",
  mist: "bg-dtsc-mist",
  paper: "bg-dtsc-surface",
  soft: "border-t-[3px] border-double border-dtsc-gold bg-dtsc-soft",
} as const;

/** The column shared by the header, every section and the footer. */
export const publicColumn = "mx-auto w-full max-w-[92rem] min-w-0 px-4 sm:px-6 lg:px-8";

const actionBase = "inline-flex min-h-12 items-center justify-center gap-2 rounded-label text-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus";
/** `gold` on cloth and `navy` on paper: one per section. The two links are for everything else. */
export const publicAction = {
  gold: `${actionBase} bg-dtsc-gold-action px-6 text-dtsc-on-accent hover:bg-dtsc-gold-action-hover`,
  navy: `${actionBase} bg-dtsc-action px-6 text-dtsc-action-text hover:bg-dtsc-action-hover`,
  link: `${actionBase} text-dtsc-blue underline underline-offset-4 hover:text-dtsc-ink`,
  clothLink: `${actionBase} text-white underline decoration-dtsc-gold underline-offset-4 hover:text-dtsc-gold-action`,
} as const;

/** What DTSC points out on a line: bordeaux when it is urgent, gold to watch, green when it is settled. */
export const signalTones = { danger: "bg-dtsc-danger-soft", warning: "bg-dtsc-warning-soft", success: "bg-dtsc-success-soft" } as const;

/** One section of a public page: a ground, the shared column and the vertical rhythm. */
export function PublicSection({ ground, id, titleId, className, children }: { ground: keyof typeof grounds; id?: string; titleId: string; className?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={titleId} className={cn("scroll-mt-20", grounds[ground])}>
      <div className={cn(publicColumn, "py-14 sm:py-20 lg:py-24", className)}>{children}</div>
    </section>
  );
}

/** Cards on complete rows, three or four across: never a single card alone on the last one. */
export function filledRows(count: number) {
  return { className: "dtsc-filled-rows", style: { "--dtsc-row-items": count % 4 === 1 || count % 3 === 0 ? 3 : 4 } as CSSProperties };
}

/** The opening of every inner page: cover cloth, one title, a few lines, one main action at most. `overlap` leaves room for a sheet laid over its edge. */
export function PublicPageHeader({ title, lead, quote, overlap = false, before, children }: { title: string; lead: string; quote?: string; overlap?: boolean; before?: ReactNode; children?: ReactNode }) {
  return (
    <header className="dtsc-cloth">
      <div className={cn(publicColumn, "pt-10 sm:pt-14 lg:pt-16", overlap ? "pb-20 sm:pb-24" : "pb-12 sm:pb-16 lg:pb-20")}>
        {before}
        {quote ? <p className="dtsc-hand text-xl leading-10 !text-dtsc-gold-action sm:text-2xl sm:leading-[3rem]">{quote}</p> : null}
        <h1 className={cn("dtsc-page-title max-w-[15em] text-balance", quote && "mt-4")}>{title}</h1>
        <p className="mt-6 max-w-[38rem] text-xl leading-8 text-dtsc-cloth-muted">{lead}</p>
        {children ? <div className="mt-8 flex flex-wrap items-center gap-x-7 gap-y-3">{children}</div> : null}
      </div>
    </header>
  );
}

/** Titles and texts between black rules, never in cards. */
export function RuledList({ items, className, as: Title = "h3" }: { items: Array<{ title: string; text: string }>; className?: string; as?: "h2" | "h3" }) {
  return (
    <ul className={cn("border-b border-dtsc-ink", className)}>
      {items.map((item) => (
        <li key={item.title} className="border-t border-dtsc-ink py-5">
          <Title className="text-xl font-semibold leading-7">{item.title}</Title>
          <p className="mt-1.5 text-lg leading-7 text-dtsc-muted">{item.text}</p>
        </li>
      ))}
    </ul>
  );
}
