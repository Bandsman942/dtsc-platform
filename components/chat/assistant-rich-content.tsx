"use client";

import { useEffect, useMemo, useState } from "react";
import { Streamdown } from "streamdown";
import { ASSISTANT_LINK_STYLES, resolveAssistantModuleDeeplinks } from "@/components/chat/assistant-markdown";
import { cn } from "@/lib/utils";
import { translate } from "@/lib/i18n";
import { splitAssistantResponse, type AssistantWidget } from "@/lib/ai/assistant-rich-response";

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
  const parts = useMemo(() => enabled ? splitAssistantResponse(children) : [{ kind: "markdown" as const, content: children }], [children, enabled]);
  return <div className="min-w-0 max-w-full space-y-3">
    {parts.map((part, index) => part.kind === "markdown"
      ? <Streamdown key={index}>{part.content}</Streamdown>
      : <RichResponseWidget key={index} widget={part.widget} locale={locale} />)}
  </div>;
}

function RichResponseWidget({ widget, locale }: { widget: AssistantWidget; locale: string }) {
  const t = (key: string) => translate(locale, "assistantRich." + key);
  return <section data-assistant-rich-widget={widget.kind} className="min-w-0 max-w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm leading-normal [overflow-wrap:anywhere]">
    <div className="font-semibold text-dtsc-ink">{widget.title}</div>
    <div className="mt-1 text-xs text-dtsc-muted">{widget.context}</div>
    <div className="mt-1 text-[0.68rem] text-dtsc-muted">{t("generated")}</div>
    {widget.kind === "kpi" ? <div className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
      {widget.items.map((item, index) => <div key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2">
        <div className="text-xs text-dtsc-muted">{item.label}</div>
        <div className="mt-1 text-xl font-semibold tabular-nums text-dtsc-ink">{item.value} <span className="text-xs font-medium">{item.unit}</span></div>
        {item.detail ? <div className="mt-1 text-xs text-dtsc-muted">{item.detail}</div> : null}
      </div>)}
    </div> : null}
    {widget.kind === "bar" ? <RichBarChart widget={widget} locale={locale} /> : null}
    {widget.kind === "table" ? <RichDataTable headers={widget.headers} rows={widget.rows} label={widget.title} /> : null}
    {widget.kind === "timeline" ? <div className="mt-3 space-y-3 border-l border-dtsc-border pl-3">
      {widget.items.map((item, index) => <div key={index} className="min-w-0">
        <div className="text-xs font-semibold text-dtsc-muted">{item.when}</div>
        <div className="font-semibold text-dtsc-ink">{item.label}</div>
        <div className="text-sm text-dtsc-muted">{item.detail}</div>
      </div>)}
    </div> : null}
    {widget.kind === "alert" ? <div className={cn("mt-3 rounded-lg border p-2", widget.tone === "danger" ? "border-rose-500/40 bg-rose-500/10" : widget.tone === "warning" ? "border-amber-500/40 bg-amber-500/10" : "border-cyan-500/40 bg-cyan-500/10")}>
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
          <div className="absolute inset-y-0 rounded-sm bg-cyan-600 dark:bg-cyan-400" style={{left: Math.min(zero, endpoint) + "%", width: Math.abs(endpoint - zero) + "%"}} />
        </div>
      </div>;
    })}
    <details className="min-w-0">
      <summary className="cursor-pointer text-xs font-semibold text-dtsc-ink">{translate(locale, "assistantRich.showData")}</summary>
      <RichDataTable label={widget.title} headers={[translate(locale, "assistantRich.label"), widget.unit]} rows={widget.items.map(item => [item.label, item.value])} />
    </details>
  </div>;
}
