import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { ASSISTANCE_STATES, ASSISTANCE_SUBJECTS, type AssistanceState, type AssistanceSubject } from "@/lib/assistance/catalog";

const TONES: Partial<Record<AssistanceState, StatusBadgeTone>> = { WAITING: "warning", OPEN: "success", DECLINED: "danger" };
export function AssistanceStateBadge({ state, locale }: { state: AssistanceState; locale: "fr" | "en" }) {
  return <StatusBadge tone={TONES[state]}>{ASSISTANCE_STATES[state][locale === "en" ? 1 : 0]}</StatusBadge>;
}

/** The subjects with what each one shows. Also used where the company answers. */
export function AssistanceSubjectChoice({ subjects, checked, locale, legend }: { subjects: readonly AssistanceSubject[]; checked: readonly AssistanceSubject[]; locale: "fr" | "en"; legend: string }) {
  const index = locale === "en" ? 1 : 0;
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-meta font-medium text-dtsc-ink">{legend}</legend>
      <div className="divide-y divide-dtsc-border border-y border-dtsc-border">
        {subjects.map((subject) => (
          <label key={subject} className="flex min-h-11 min-w-0 cursor-pointer items-start gap-3 py-3">
            <input type="checkbox" name="subjects" value={subject} defaultChecked={checked.includes(subject)} className="mt-0.5 size-5 shrink-0 accent-dtsc-action" />
            <span className="min-w-0"><span className="block text-sm font-medium text-dtsc-ink">{ASSISTANCE_SUBJECTS[subject].label[index]}</span><span className="block text-sm text-dtsc-muted">{ASSISTANCE_SUBJECTS[subject].shows[index]}</span></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
