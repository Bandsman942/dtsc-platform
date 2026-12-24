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
