"use client";

import type { ReactNode } from "react";
import { InternalFullScreenSurface } from "@/components/admin/internal-full-screen-surface";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid } from "@/components/workspace/business-detail";

/** The record behind a line of a Console list. The browser's Back closes it and the list stays where it was. */
export function ConsoleRecord({ open, title, subtitle, status, facts, actions, onClose, children }: {
  open: boolean;
  title: string;
  subtitle?: string;
  status?: ReactNode;
  facts: Array<{ label: string; value: ReactNode }>;
  actions?: ReactNode;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <InternalFullScreenSurface open={open} title={title} subtitle={subtitle} actions={actions} onClose={onClose} level={2}>
      <div data-console-record className="mx-auto w-full max-w-3xl">
        <BusinessDetail>
          {status ? <div className="flex min-w-0 flex-wrap gap-2">{status}</div> : null}
          <BusinessDetailGrid>{facts.map((fact) => <BusinessDetailField key={fact.label} label={fact.label} value={fact.value} />)}</BusinessDetailGrid>
          {children}
        </BusinessDetail>
      </div>
    </InternalFullScreenSurface>
  );
}
