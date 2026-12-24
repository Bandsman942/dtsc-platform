"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { Check, LayoutDashboard, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ACCENT_SURFACES, DTSC_ACCENT, accentFor, chosenAccent, normalizeAccent, type AccentTheme } from "@/lib/company-accent";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

const BRAND_COLORS = [
  { value: "#0891b2", fr: "Cyan", en: "Cyan" },
  { value: "#0f766e", fr: "Sarcelle", en: "Teal" },
  { value: "#15803d", fr: "Vert", en: "Green" },
  { value: "#7c3aed", fr: "Violet", en: "Violet" },
  { value: "#be123c", fr: "Framboise", en: "Crimson" },
  { value: "#c2410c", fr: "Orange", en: "Orange" },
  { value: "#334155", fr: "Ardoise", en: "Slate" },
] as const;

/** The colour of a company, or an empty value for the DTSC accent. Shows both themes before anything is saved. */
export function CompanyAccentField({ value, onChange, companyName, locale }: {
  value: string;
  onChange: (value: string) => void;
  companyName: string;
  locale?: string | null;
}) {
  const copy = getExperienceCopy(locale).companyAccent;
  const codeId = useId();
  const pickerId = useId();
  const [code, setCode] = useState(value);
  const codeRef = useRef<HTMLInputElement>(null);
  const invalid = Boolean(code.trim()) && !normalizeAccent(code);

  // An unfinished code blocks the form instead of saving the previous colour silently.
  useEffect(() => codeRef.current?.setCustomValidity(invalid ? copy.codeInvalid : ""), [copy.codeInvalid, invalid]);

  function choose(next: string) {
    const accent = chosenAccent(next) ?? "";
    onChange(accent);
    setCode(accent);
  }

  function typeCode(next: string) {
    setCode(next);
    const accent = normalizeAccent(next);
    if (accent) onChange(chosenAccent(accent) ?? "");
    else if (!next.trim()) onChange("");
  }

  const swatches = [{ value: "", fill: DTSC_ACCENT.light, label: copy.dtsc }, ...BRAND_COLORS.map((colour) => ({ value: colour.value, fill: colour.value, label: locale === "en" ? colour.en : colour.fr }))];

  return (
    <fieldset data-company-accent-field className="min-w-0 sm:col-span-2">
      <legend className="text-body font-semibold text-dtsc-ink">{copy.legend}</legend>
      <p className="mt-1 text-meta text-dtsc-muted">{copy.help}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {swatches.map((swatch) => {
          const selected = value === swatch.value;
          return (
            <button
              key={swatch.value || "dtsc"}
              type="button"
              onClick={() => choose(swatch.value)}
              aria-pressed={selected}
              aria-label={swatch.label}
              title={swatch.label}
              className={cn("grid h-11 w-11 place-items-center rounded-control border-2 p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus", selected ? "border-dtsc-ink" : "border-transparent")}
            >
              <span className="grid h-full w-full place-items-center rounded-lg" style={{ background: swatch.fill, color: accentFor(swatch.fill, "light").text }}>
                {selected ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex min-w-0 flex-wrap items-end gap-3">
        <div className="min-w-0">
          <label htmlFor={pickerId} className="block text-meta font-medium text-dtsc-ink">{copy.custom}</label>
          <input id={pickerId} type="color" value={value || DTSC_ACCENT.light} onChange={(event) => choose(event.target.value)} className="mt-1 block h-11 w-16 cursor-pointer rounded-control border border-dtsc-border bg-dtsc-surface p-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus" />
        </div>
        <div className="w-40 min-w-0">
          <label htmlFor={codeId} className="block text-meta font-medium text-dtsc-ink">{copy.code}</label>
          <Input
            id={codeId}
            value={code}
            ref={codeRef}
            onChange={(event) => typeCode(event.target.value)}
            maxLength={9}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={invalid || undefined}
            aria-describedby={`${codeId}-help`}
            className="mt-1"
          />
        </div>
        <Button type="button" variant="outline" disabled={!value && !code} onClick={() => choose("")}><RotateCcw className="h-4 w-4" aria-hidden="true" />{copy.reset}</Button>
      </div>
      <p id={`${codeId}-help`} role={invalid ? "alert" : undefined} className={cn("mt-1.5 text-meta", invalid ? "text-dtsc-danger" : "text-dtsc-muted")}>{invalid ? copy.codeInvalid : copy.codeHelp}</p>
      <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2" role="group" aria-label={copy.preview} aria-live="polite">
        {(["light", "dark"] as const).map((theme) => <AccentPreview key={theme} theme={theme} value={value} companyName={companyName} copy={copy} />)}
      </div>
    </fieldset>
  );
}

function AccentPreview({ theme, value, companyName, copy }: { theme: AccentTheme; value: string; companyName: string; copy: ReturnType<typeof getExperienceCopy>["companyAccent"] }) {
  // The preview shows the theme it names, whatever the theme of the screen.
  const { accent, text, adjusted } = accentFor(value || DTSC_ACCENT[theme], theme);
  const roles = Object.fromEntries(Object.entries({ ...ACCENT_SURFACES[theme], accent, "accent-text": text }).map(([role, colour]) => [`--dtsc-${role}`, colour])) as CSSProperties;
  const note = !value ? copy.dtsc : !adjusted ? copy.kept : theme === "light" ? copy.darker : copy.lighter;
  return (
    <div data-accent-preview={theme} data-accent={accent} style={roles} className="min-w-0 rounded-group border border-dtsc-border bg-dtsc-page p-3 text-dtsc-ink">
      <p className="text-caption font-medium text-dtsc-muted">{theme === "light" ? copy.light : copy.dark}</p>
      <div className="mt-2 rounded-control bg-dtsc-surface p-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-dtsc-accent text-caption font-semibold text-dtsc-accent-text" aria-hidden="true">{initials(companyName)}</span>
          <span className="min-w-0 flex-1 truncate text-meta font-semibold">{companyName}</span>
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-control border-l-2 border-dtsc-accent bg-dtsc-selected px-2 py-2 text-meta font-semibold">
          <LayoutDashboard className="h-4 w-4 shrink-0 text-dtsc-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate">{copy.sampleMenu}</span>
          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-dtsc-accent px-1 text-caption font-semibold text-dtsc-accent-text" aria-hidden="true">3</span>
        </div>
        <p className="mt-3 text-caption text-dtsc-muted">{copy.sampleProgress}</p>
        <div className="mt-1 h-2 overflow-hidden rounded-full bg-dtsc-soft" aria-hidden="true"><div className="h-full w-2/3 rounded-full bg-dtsc-accent" /></div>
      </div>
      <p className="mt-2 text-caption text-dtsc-muted">{note}</p>
    </div>
  );
}
