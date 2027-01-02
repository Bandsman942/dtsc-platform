import { Wrench } from "lucide-react";
import Link from "next/link";

/** Shown on every page of the application while the maintenance mode is on. */
export function MaintenanceBanner({ staff, locale }: { staff: boolean; locale?: string | null }) {
  const en = locale === "en";
  return (
    <div data-maintenance-banner role="status" className="mb-5 flex min-w-0 items-start gap-3 rounded-group border border-dtsc-warning/25 bg-dtsc-warning-soft px-4 py-3 text-sm text-dtsc-ink">
      <Wrench className="mt-0.5 size-5 shrink-0 text-dtsc-warning" aria-hidden="true" />
      <p className="min-w-0 break-words">
        <span className="font-semibold">{en ? "Maintenance in progress." : "Maintenance en cours."}</span>{" "}
        {staff
          ? <>{en ? "Clients read their pages but cannot save. " : "Les clients consultent leurs pages sans pouvoir enregistrer. "}<Link href="/admin/platform-settings" className="inline-flex min-h-11 items-center font-medium text-dtsc-blue underline underline-offset-4 sm:min-h-0">{en ? "Open the settings" : "Ouvrir les réglages"}</Link></>
          : en ? "You can read your pages. Saving comes back as soon as it is over; the support stays open." : "Vous pouvez consulter vos pages. L’enregistrement reprendra dès la fin ; le support reste joignable."}
      </p>
    </div>
  );
}
