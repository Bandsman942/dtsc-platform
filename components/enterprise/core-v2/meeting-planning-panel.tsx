"use client";
import { useEffect, useRef, useState } from "react";
import { CalendarClock, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import type { EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";

type Result = { participants: Array<{ userId: string; status: "VISIBLE_CONFLICT" | "NOT_CONFIRMED" }>; truncated: boolean; calendarChecked?: boolean; availabilityChecked?: boolean };
export function MeetingPlanningPanel({ organizationId, startAt, endAt, participantIds, members, locale }: { organizationId: string; startAt: string; endAt: string; participantIds: string[]; members: EnterpriseChoice[]; locale?: string | null }) {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const key = JSON.stringify([organizationId, startAt, endAt, [...participantIds].sort()]);
  useEffect(() => { controller.current?.abort(); setResult(null); setBusy(false); setError(false); return () => controller.current?.abort(); }, [key]);
  const start = new Date(startAt), end = new Date(endAt);
  const valid = Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && end > start && end.getTime() - start.getTime() <= 7 * 86400000;
  async function check() {
    if (!valid || busy) return;
    controller.current?.abort();
    const active = new AbortController(); controller.current = active;
    setBusy(true); setError(false); setResult(null);
    const query = new URLSearchParams({ planning: "1", startAt: start.toISOString(), endAt: end.toISOString() });
    for (const id of participantIds) query.append("participantId", id);
    try {
      const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store", signal: active.signal });
      if (!response.ok) throw Error("PLANNING_UNAVAILABLE");
      const body = await response.json() as Result;
      if (!active.signal.aborted) setResult(body);
    } catch { if (!active.signal.aborted) setError(true); }
    finally { if (!active.signal.aborted) setBusy(false); }
  }
  return <section data-meeting-planning className="grid gap-2 rounded-xl border border-dtsc-border p-3">
    <h4 className="flex items-center gap-2 text-sm font-semibold"><CalendarClock className="h-4 w-4 text-dtsc-blue" />{enterpriseCoreT(locale,"meetings.planning.title")}</h4>
    <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.planning.scope")}</p>
    <Button type="button" variant="outline" disabled={!valid || busy} className="w-fit" onClick={() => void check()}>{enterpriseCoreT(locale, busy ? "common.loading" : "meetings.planning.check")}</Button>
    {error ? <p role="alert" className="text-sm text-red-600">{enterpriseCoreT(locale,"meetings.planning.error")}</p> : null}
    {result ? <div aria-live="polite" className="grid gap-1"><p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,result.calendarChecked ? "meetings.planning.calendarChecked" : "meetings.planning.calendarUnavailable")}</p><p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,result.availabilityChecked ? "meetings.planning.availabilityChecked" : "meetings.planning.availabilityUnavailable")}</p>{result.participants.map((row) => <div key={row.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dtsc-border px-2 py-1 text-xs"><span>{members.find((member) => member.id === row.userId)?.label || enterpriseCoreT(locale,"meetings.planning.organizer")}</span><span className={row.status === "VISIBLE_CONFLICT" ? "flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400" : "text-dtsc-muted"}>{row.status === "VISIBLE_CONFLICT" ? <AlertTriangle className="h-3.5 w-3.5" /> : null}{enterpriseCoreT(locale,row.status === "VISIBLE_CONFLICT" ? "meetings.planning.conflict" : "meetings.planning.unknown")}</span></div>)}{result.truncated ? <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.planning.truncated")}</p> : null}</div> : null}
  </section>;
}
