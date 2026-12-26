import { FieldError } from "@/components/auth/field-error";
import { cn } from "@/lib/utils";

export type LegalConsent = { text: string; parts: Array<{ text: string; href?: string }> };

/** Shows the exact sentence that the server records. The pieces come from lib/account-consent.ts, through the page. */
export function LegalConsentField({ consent, checked, onChange, hint, error }: {
  consent: LegalConsent;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint: string;
  error?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-control border bg-dtsc-page p-3 text-sm leading-6 text-dtsc-ink", error ? "border-dtsc-danger" : "border-dtsc-border")}>
        <input
          name="legalConsent"
          value="true"
          type="checkbox"
          required
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "legal-consent-hint legal-consent-error" : "legal-consent-hint"}
          className="h-6 w-6 shrink-0 accent-dtsc-action focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus"
        />
        <span data-legal-statement>
          {consent.parts.map((part) => part.href
            ? <a key={part.text} href={part.href} target="_blank" rel="noopener noreferrer" className="font-semibold text-dtsc-blue underline underline-offset-4 hover:text-dtsc-ink">{part.text}</a>
            : part.text)}
        </span>
      </label>
      <p id="legal-consent-hint" className="text-xs leading-5 text-dtsc-muted">{hint}</p>
      <FieldError id="legal-consent-error" text={error} />
    </div>
  );
}
