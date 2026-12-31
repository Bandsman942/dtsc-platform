import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The banner as people see it. The Console shows the same one before it goes out. */
export function PromotionalBannerCard({ title, description, linkLabel, linkUrl, closeLabel, onClose }: { title: string; description: string; linkLabel?: string | null; linkUrl?: string | null; closeLabel: string; onClose?: () => void }) {
  return (
    <section data-promotional-banner className="flex min-w-0 items-start gap-2 rounded-group border border-dtsc-border bg-dtsc-surface p-3 text-dtsc-ink shadow-lg">
      <div className="min-w-0 flex-1 px-1 py-0.5">
        <p className="break-words text-sm font-semibold">{title}</p>
        <p className="mt-0.5 break-words text-sm text-dtsc-muted">{description}</p>
        {linkUrl && linkLabel ? (
          <a href={onClose ? linkUrl : undefined} className="mt-1 inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus">{linkLabel}</a>
        ) : null}
      </div>
      <Button type="button" variant="ghost" size="icon" aria-label={closeLabel} onClick={onClose} tabIndex={onClose ? undefined : -1}><X aria-hidden="true" /></Button>
    </section>
  );
}
