"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";

/** A list, and the open record beside it on a wide screen or in its place on a phone. */
export function ConsoleBoard({ opened, backHref, anchor, tools, list, children }: {
  opened: string | null;
  /** Address of the list, without the open record. */
  backHref: string;
  anchor: string;
  tools?: ReactNode;
  list: ReactNode;
  /** The open record. */
  children?: ReactNode;
}) {
  const { tr } = useConsoleCopy();
  const focus = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!opened) return;
    focus.current?.focus({ preventScroll: true });
    focus.current?.scrollIntoView({ block: "start" });
  }, [opened]);
  return (
    <>
      <div className={opened ? "hidden min-w-0 space-y-3 lg:block" : "min-w-0 space-y-3"}>{tools}</div>
      <div className={opened ? "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]" : "min-w-0"}>
        <div className={opened ? "hidden min-w-0 lg:block" : "min-w-0"}>{list}</div>
        {opened ? (
          <article id={anchor} data-console-record={opened} ref={focus} tabIndex={-1} className="min-w-0 scroll-mt-28 pb-[calc(5rem+env(safe-area-inset-bottom))] outline-none">
            <Link href={backHref} className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-control text-sm font-medium text-dtsc-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus"><ArrowLeft className="size-4" aria-hidden="true" />{tr("Retour à la liste")}</Link>
            {children}
          </article>
        ) : null}
      </div>
    </>
  );
}
