"use client";

import { createElement, useEffect, useMemo, useState } from "react";
import { ArrowDown } from "lucide-react";
import { Streamdown } from "streamdown";
import { ASSISTANT_LINK_STYLES, resolveAssistantModuleDeeplinks } from "@/components/chat/assistant-markdown";
import { cn } from "@/lib/utils";
import { translate } from "@/lib/i18n";
import { assistantCalendarDays, splitAssistantResponse, type AssistantWidget } from "@/lib/ai/assistant-rich-response";
import { assistantChartGeometry } from "@/lib/ai/assistant-rich-chart";
import { parseCollaborationMath } from "@/lib/collaboration-math";

export const ASSISTANT_CHART_COLORS = ["var(--dtsc-chart-1)", "var(--dtsc-chart-2)", "var(--dtsc-chart-3)", "var(--dtsc-chart-4)", "var(--dtsc-chart-5)", "var(--dtsc-chart-6)"] as const;
import { formulaElement } from "@/components/chat/collaboration-formatted-text";

export function AssistantRichContent({ content, className }: { content: string; className?: string }) {
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const resolvedContent = useMemo(
    () => (origin ? resolveAssistantModuleDeeplinks(content, origin) : content),
    [content, origin],
  );

  return (
    <div className={cn("dtsc-assistant-markdown min-w-0 leading-7", ASSISTANT_LINK_STYLES, className)}>
      <Streamdown>{resolvedContent}</Streamdown>
    </div>
  );
}

/** Shared presentation-only renderer for both assistants. Unfinished local
 * responses remain ordinary Markdown until reconciled with server history. */
export function AssistantResponseBody({ children, locale, enabled }: { children: string; locale: string; enabled: boolean }) {
  const [origin, setOrigin] = useState("");
  useEffect(() => { setOrigin(window.location.origin); }, []);
  const parts = useMemo(() => enabled ? splitAssistantResponse(children) : [{ kind: "markdown" as const, content: children }], [children, enabled]);
  return <div className="min-w-0 max-w-full space-y-3">
    {parts.map((part, index) => part.kind === "markdown"
      ? <Streamdown key={index}>{origin ? resolveAssistantModuleDeeplinks(part.content, origin) : part.content}</Streamdown>
      : <RichResponseWidget key={index} widget={part.widget} locale={locale} />)}
  </div>;
}

function RichResponseWidget({ widget, locale }: { widget: AssistantWidget; locale: string }) {
  const t = (key: string) => translate(locale, "assistantRich." + key);
  return <section data-assistant-rich-widget={widget.kind} className="min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm leading-normal [overflow-wrap:anywhere]">
    <div className="font-semibold text-dtsc-ink">{widget.title}</div>
    <div className="mt-1 text-xs text-dtsc-muted">{widget.context}</div>
    <div className="mt-1 text-caption text-dtsc-muted">{t("generated")}</div>
    {widget.kind === "kpi" ? <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
      {widget.items.map((item, index) => <div key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2">
        <div className="text-xs text-dtsc-muted">{item.label}</div>
        <div className="mt-1 text-xl font-semibold tabular-nums text-dtsc-ink">{item.value} <span className="text-xs font-medium">{item.unit}</span></div>
        {item.detail ? <div className="mt-1 text-xs text-dtsc-muted">{item.detail}</div> : null}
      </div>)}
    </div> : null}
    {widget.kind === "bar" ? <RichChartView widget={widget} locale={locale} /> : null}
    {widget.kind === "table" ? <RichDataTable headers={widget.headers} rows={widget.rows} label={widget.title} /> : null}
    {widget.kind === "timeline" ? <div className="mt-3 space-y-3 border-l border-dtsc-border pl-3">
      {widget.items.map((item, index) => <div key={index} className="min-w-0">
        <div className="text-xs font-semibold text-dtsc-muted">{item.when}</div>
        <div className="font-semibold text-dtsc-ink">{item.label}</div>
        <div className="text-sm text-dtsc-muted">{item.detail}</div>
      </div>)}
    </div> : null}
    {widget.kind === "calendar" ? <RichCalendar widget={widget} locale={locale} /> : null}
    {widget.kind === "flow" ? <div className="mt-3 space-y-2">
      {widget.steps.map((step,index) => <div key={index}>
        {index > 0 ? <ArrowDown aria-hidden="true" className="mx-auto mb-2 h-4 w-4 text-dtsc-muted" /> : null}
        <div className="flex min-w-0 items-start gap-2 rounded-lg border border-dtsc-border p-2">
          <span className="shrink-0 rounded-md bg-dtsc-soft px-2 py-1 text-xs font-semibold tabular-nums text-dtsc-ink">{index + 1}</span>
          <div className="min-w-0"><div className="font-semibold text-dtsc-ink">{step.label}</div>{step.detail ? <div className="text-xs text-dtsc-muted">{step.detail}</div> : null}</div>
        </div>
      </div>)}
    </div> : null}
    {widget.kind === "comparison" ? <div className="min-w-0">
      <RichDataTable headers={[t("criterion"), ...widget.options.map(option => option.label)]} rows={widget.criteria.map(criterion => [criterion.label, ...criterion.values])} label={widget.title} />
      {widget.options.some(option => option.detail) ? <div className="mt-2 space-y-1">{widget.options.map((option,index) => option.detail ? <div key={index} className="text-xs text-dtsc-muted"><strong>{option.label}:</strong> {option.detail}</div> : null)}</div> : null}
    </div> : null}
    {widget.kind === "formula" ? <RichFormula expression={widget.expression} detail={widget.detail} locale={locale} /> : null}
    {widget.kind === "preview" ? <details className="mt-3 min-w-0 rounded-lg border border-dtsc-border p-2">
      <summary className="cursor-pointer text-sm font-semibold text-dtsc-ink">{widget.label}</summary>
      <div className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-dtsc-soft p-2 text-sm text-dtsc-ink" tabIndex={0} aria-label={widget.label}>{widget.text}</div>
    </details> : null}
    {widget.kind === "alert" ? <div className={cn("mt-3 rounded-control border p-2", widget.tone === "danger" ? "border-dtsc-danger/30 bg-dtsc-danger-soft" : widget.tone === "warning" ? "border-dtsc-warning/30 bg-dtsc-warning-soft" : "border-dtsc-info/25 bg-dtsc-info-soft")}>
      <div className="text-xs font-semibold text-dtsc-ink">{t(widget.tone)}</div>
      <div className="mt-1 text-sm text-dtsc-ink">{widget.detail}</div>
    </div> : null}
  </section>;
}

function RichDataTable({ headers, rows, label }: { headers: string[]; rows: string[][]; label: string }) {
  return <div data-horizontal-rail data-no-group-swipe tabIndex={0} role="region" aria-label={label} className="mt-3 min-w-0 max-w-full overflow-x-auto rounded-lg border border-dtsc-border focus-visible:outline focus-visible:outline-2">
    <table className="min-w-max table-auto text-left text-xs">
      <thead><tr>{headers.map((header, index) => <th key={index} scope="col" className="min-w-[6rem] max-w-[20rem]">{header}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column} className="min-w-[6rem] max-w-[20rem] [overflow-wrap:break-word]">{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}

function RichChartView({ widget, locale }: { widget: Extract<AssistantWidget, {kind: "bar"}>; locale: string }) {
  const [mode,setMode] = useState<"bar"|"line"|"pie"|"donut">("bar");
  const geometry = assistantChartGeometry(widget.items.map(item=>item.value));
  const composition = Boolean(geometry?.slices);
  const current = !composition && (mode==="pie"||mode==="donut") ? "bar" : mode;
  const labels = locale==="en" ? {bar:"Bars",line:"Line",pie:"Pie",donut:"Donut",warning:"Composition requires nonnegative values and a positive total."} : {bar:"Barres",line:"Courbe",pie:"Secteurs",donut:"Anneau",warning:"Une composition exige des valeurs positives ou nulles et un total positif."};
  // The six series of the 3.0 chart palette, each at least 3 against the surface in both themes (#1472).
  const colors = ASSISTANT_CHART_COLORS;
  return <div className="min-w-0">
    <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label={widget.title}>
      {(["bar","line","pie","donut"] as const).map(kind=><button key={kind} type="button" disabled={(kind==="pie"||kind==="donut")&&!composition} aria-pressed={current===kind} onClick={()=>setMode(kind)} className="min-h-11 rounded-lg border border-dtsc-border px-2 text-xs font-semibold text-dtsc-ink aria-pressed:bg-dtsc-soft disabled:opacity-50 focus-visible:outline focus-visible:outline-2">{labels[kind]}</button>)}
    </div>
    {!composition?<p className="mt-1 text-xs text-dtsc-muted">{labels.warning}</p>:null}
    {current==="bar"||!geometry?<RichBarChart widget={widget} locale={locale}/>:<>
      {current==="line"?<svg viewBox="0 0 320 160" className="mt-2 w-full max-h-64 text-dtsc-ink" role="img" aria-label={widget.title}><line x1="20" x2="300" y1={geometry.zero} y2={geometry.zero} stroke="currentColor" strokeDasharray="4 3" opacity=".5"/><polyline points={geometry.points.map(p=>p.x+","+p.y).join(" ")} fill="none" stroke={ASSISTANT_CHART_COLORS[0]} strokeWidth="2"/>{geometry.points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r="4" fill={ASSISTANT_CHART_COLORS[0]}><title>{widget.items[i].label}: {widget.items[i].value} {widget.unit}</title></circle>)}</svg>:<svg viewBox="0 0 120 120" className="mx-auto mt-2 w-44 max-w-full" role="img" aria-label={widget.title}>{geometry.slices?.map((slice,i)=>slice.portion>0?<circle key={i} cx="60" cy="60" r={current==="pie"?30:44} fill="none" stroke={colors[i%colors.length]} strokeWidth={current==="pie"?60:22} pathLength="100" strokeDasharray={slice.portion+" "+(100-slice.portion)} strokeDashoffset={-slice.offset} transform="rotate(-90 60 60)"><title>{widget.items[i].label}: {widget.items[i].value} {widget.unit}</title></circle>:null)}</svg>}
      <ul className="mt-2 space-y-1 text-xs text-dtsc-ink">{widget.items.map((item,i)=><li key={i} className="flex flex-wrap items-center justify-between gap-1"><span className="flex items-center gap-1"><span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{backgroundColor:current==="line"?ASSISTANT_CHART_COLORS[0]:colors[i%colors.length]}}/>{item.label}</span><span className="tabular-nums">{item.value} {widget.unit}</span></li>)}</ul>
    </>}
  </div>;
}

function RichBarChart({ widget, locale }: { widget: Extract<AssistantWidget, {kind: "bar"}>; locale: string }) {
  const numeric = widget.items.map(item => Number(item.value));
  const low = Math.min(0, ...numeric);
  const high = Math.max(0, ...numeric);
  const range = high - low || 1;
  const zero = -low / range * 100;
  return <div className="mt-3 min-w-0 space-y-3">
    {widget.items.map((item, index) => {
      const endpoint = (numeric[index] - low) / range * 100;
      return <div key={index} className="min-w-0">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-xs">
          <span className="min-w-0 text-dtsc-ink">{item.label}</span><span className="font-semibold tabular-nums text-dtsc-ink">{item.value} {widget.unit}</span>
        </div>
        <div aria-hidden="true" className="relative mt-1 h-3 rounded bg-dtsc-soft">
          <div className="absolute inset-y-0 w-px bg-dtsc-muted" style={{left: zero + "%"}} />
          <div className="absolute inset-y-0 rounded-sm bg-dtsc-info" style={{left: Math.min(zero, endpoint) + "%", width: Math.abs(endpoint - zero) + "%"}} />
        </div>
      </div>;
    })}
    <details className="min-w-0">
      <summary className="cursor-pointer text-xs font-semibold text-dtsc-ink">{translate(locale, "assistantRich.showData")}</summary>
      <RichDataTable label={widget.title} headers={[translate(locale, "assistantRich.label"), widget.unit]} rows={widget.items.map(item => [item.label, item.value])} />
    </details>
  </div>;
}

function RichFormula({ expression, detail, locale }: { expression: string; detail?: string; locale: string }) {
  const formula = useMemo(() => parseCollaborationMath(expression), [expression]);
  return <div className="mt-3 min-w-0 space-y-2">
    <div data-horizontal-rail data-no-group-swipe tabIndex={0} role="region" aria-label={expression} className="max-w-full overflow-x-auto rounded-lg bg-dtsc-soft p-3 text-lg text-dtsc-ink">
      {formula ? createElement("math", {xmlns:"http://www.w3.org/1998/Math/MathML", "aria-label":expression}, formulaElement(formula)) : <span className="whitespace-pre-wrap break-words text-sm">{expression}</span>}
    </div>
    {!formula ? <div className="text-xs text-dtsc-muted">{translate(locale, "assistantRich.formulaText")}</div> : null}
    {detail ? <div className="text-sm text-dtsc-muted">{detail}</div> : null}
  </div>;
}

function RichCalendar({ widget, locale }: { widget: Extract<AssistantWidget,{kind:"calendar"}>; locale: string }) {
  const days = assistantCalendarDays(widget.month);
  const [selected, setSelected] = useState<string | null>(null);
  const active = selected && selected.startsWith(widget.month + "-") ? selected : null;
  const t = (key:string) => translate(locale,"assistantRich."+key);
  const language = locale === "en" ? "en" : "fr";
  const monthLabel = new Intl.DateTimeFormat(language,{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(widget.month+"-01T00:00:00Z"));
  const dateLabel = (date:string) => new Intl.DateTimeFormat(language,{dateStyle:"full",timeZone:"UTC"}).format(new Date(date+"T00:00:00Z"));
  const week = Array.from({length:7},(_,i)=>new Intl.DateTimeFormat(language,{weekday:"short",timeZone:"UTC"}).format(new Date(Date.UTC(2024,0,1+i))));
  const events = widget.events.filter(event => !active || event.date === active).sort((a,b)=>a.date.localeCompare(b.date));
  return <div className="mt-3 min-w-0 space-y-2">
    <div className="font-semibold capitalize text-dtsc-ink">{monthLabel}</div>
    <div className="grid min-w-0 grid-cols-7 gap-0.5">
      {week.map((day,index)=><div key={index} className="min-w-0 text-center text-caption font-semibold text-dtsc-muted">{day}</div>)}
      {days.map((date,index)=>{
        if (!date) return <span key={index} aria-hidden="true"/>;
        const count = widget.events.filter(event=>event.date===date).length;
        return <button key={date} type="button" data-assistant-calendar-date={date} aria-label={dateLabel(date)+" · "+count+" "+t("events")} aria-pressed={active===date} onClick={()=>setSelected(current=>current===date?null:date)} className={cn("flex min-h-10 min-w-0 flex-col items-center justify-center rounded-md border px-0.5 py-1 text-xs tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-dtsc-focus",active===date?"border-dtsc-ink bg-dtsc-selected text-dtsc-ink":"border-dtsc-border bg-dtsc-surface text-dtsc-ink")}>
          <span>{Number(date.slice(-2))}</span>{count ? <span className="text-caption font-semibold text-dtsc-info">{count}</span> : null}
        </button>;
      })}
    </div>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-1 text-xs text-dtsc-muted">
      <span>{active ? dateLabel(active) : t("allEvents")}</span>
      {active ? <button type="button" className="min-h-10 rounded px-2 font-semibold text-dtsc-ink focus-visible:outline focus-visible:outline-2" onClick={()=>setSelected(null)}>{t("allEvents")}</button> : null}
    </div>
    <div aria-live="polite" className="max-h-64 space-y-2 overflow-y-auto">
      {events.length ? events.map((event,index)=><div key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2">
        <div className="text-xs text-dtsc-muted">{dateLabel(event.date)}</div><div className="font-semibold text-dtsc-ink">{event.label}</div>{event.detail ? <div className="text-xs text-dtsc-muted">{event.detail}</div> : null}
      </div>) : <div className="text-xs text-dtsc-muted">{t("noEvents")}</div>}
    </div>
  </div>;
}
