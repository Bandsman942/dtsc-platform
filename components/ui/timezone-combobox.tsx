"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { supportedTimeZones } from "@/lib/timezones";

export function TimeZoneCombobox({ name, defaultValue = "Africa/Kinshasa", locale = "fr", disabled = false }: {
  name: string;
  defaultValue?: string | null;
  locale?: "fr" | "en";
  disabled?: boolean;
}) {
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const zones = useMemo(() => supportedTimeZones(), []);
  const [selected, setSelected] = useState(defaultValue || "UTC");
  const [query, setQuery] = useState(defaultValue || "UTC");
  // The whole list is offered until something is typed; the saved zone stays until another is chosen.
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const options = useMemo(() => {
    const needle = typed ? query.trim().replace(/\s+/g, "_").toLowerCase() : "";
    return needle ? zones.filter((zone) => zone.toLowerCase().includes(needle)) : zones;
  }, [query, typed, zones]);

  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${highlighted}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlighted, open, options]);

  const openList = () => {
    if (open || disabled) return;
    setHighlighted(typed ? 0 : Math.max(0, zones.indexOf(selected)));
    setOpen(true);
  };
  const choose = (zone: string) => {
    setSelected(zone);
    setQuery(zone);
    setTyped(false);
    setOpen(false);
  };
  const leave = () => {
    const exact = typed ? zones.find((zone) => zone.toLowerCase() === query.trim().replace(/\s+/g, "_").toLowerCase()) : undefined;
    choose(exact || selected);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      if (!open) return;
      // Only the list closes: the dialog around it must not receive this key.
      event.preventDefault();
      event.nativeEvent.stopImmediatePropagation();
      setOpen(false);
      return;
    }
    if (event.key === "Home" && open) { event.preventDefault(); setHighlighted(0); return; }
    if (event.key === "End" && open) { event.preventDefault(); setHighlighted(Math.max(0, options.length - 1)); return; }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { openList(); return; }
      setHighlighted((current) => Math.max(0, Math.min(options.length - 1, current + (event.key === "ArrowDown" ? 1 : -1))));
    }
    if (event.key === "Enter" && open && options[highlighted]) {
      event.preventDefault();
      choose(options[highlighted]);
    }
  };

  return <div className="relative min-w-0 max-w-full" data-dtsc-timezone-combobox>
    <input type="hidden" name={name} value={selected} />
    <div className="relative flex min-w-0 items-center">
      <Search aria-hidden="true" className="pointer-events-none absolute left-3 h-4 w-4 text-dtsc-muted" />
      <input
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && options[highlighted] ? `${listId}-option-${highlighted}` : undefined}
        aria-label={locale === "en" ? "Search for a time zone" : "Rechercher un fuseau horaire"}
        value={query}
        onChange={(event) => { setQuery(event.target.value); setTyped(true); setHighlighted(0); setOpen(true); }}
        onFocus={(event) => event.currentTarget.select()}
        onClick={openList}
        onBlur={leave}
        onKeyDown={onKeyDown}
        disabled={disabled}
        placeholder={locale === "en" ? "Search IANA time zones…" : "Rechercher parmi les fuseaux IANA…"}
        className="min-h-11 w-full min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface py-2 pl-9 pr-9 text-base text-dtsc-ink outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus disabled:opacity-60"
      />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 h-4 w-4 text-dtsc-muted" />
    </div>
    {open ? <div ref={listRef} id={listId} role="listbox" onMouseDown={(event) => event.preventDefault()} className="absolute inset-x-0 z-[1250] mt-1 max-h-60 overflow-y-auto overscroll-contain rounded-xl border border-dtsc-border bg-dtsc-surface p-1 shadow-xl">
      {options.length ? options.map((zone, index) => <button
        type="button"
        role="option"
        aria-selected={selected === zone}
        id={`${listId}-option-${index}`}
        data-index={index}
        tabIndex={-1}
        key={zone}
        onClick={() => choose(zone)}
        className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-dtsc-ink hover:bg-dtsc-soft ${highlighted === index ? "bg-dtsc-soft" : ""}`}
      ><span className="min-w-0 break-words">{zone}</span>{selected === zone ? <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" /> : null}</button>) : <p className="p-3 text-sm text-dtsc-muted">{locale === "en" ? "No matching time zone" : "Aucun fuseau horaire correspondant"}</p>}
    </div> : null}
  </div>;
}
