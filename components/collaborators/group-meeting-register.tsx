"use client";

import { MeetingMinutesExportActions } from "@/components/enterprise/core-v2/meeting-minutes-export-actions";

import Link from "next/link";
import { CalendarDays, FileCheck2, RefreshCw, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/workspace/status-badge";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { MeetingInvitationActions } from "@/components/enterprise/core-v2/meeting-invitation-actions";
import { MeetingLobbyPanel } from "@/components/enterprise/core-v2/meeting-lobby-panel";
import { MeetingCoordinationPanel } from "@/components/enterprise/core-v2/meeting-coordination-panel";
import type { EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";
import { formatEnterpriseDate, statusLabel, statusTone } from "@/components/enterprise/core-v2/erp-v2-ui";

type Row = { id: string; title: string; startAt: string; endAt: string; status: string; publishedVersion: number | null; canCoordinate?: boolean; conferenceMode?: string | null; canUseLobby?: boolean; revision: number; ownResponseStatus: string | null };

export function GroupMeetingRegister({ groupId, organizationId, locale, members }: { groupId: string; organizationId: string; locale?: string | null; members: EnterpriseChoice[] }) {
  const [page, setPage] = useState(1);
  const [coordinatingId, setCoordinatingId] = useState<string | null>(null);
  const [lobbyId, setLobbyId] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [data, setData] = useState<{ meetings: Row[]; pageCount: number; canSchedule?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    setData(null);
    const query = new URLSearchParams({ groupMeetings: groupId, page: String(page) });
    void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("MEETINGS_UNAVAILABLE");
        const next = await response.json() as { meetings: Row[]; pageCount: number; canSchedule?: boolean };
        if (!controller.signal.aborted) setData(next);
      }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [groupId, organizationId, page, refresh]);
  async function refreshPublishedVersion(meetingId: string) {
    const query = new URLSearchParams({ groupMeetings: groupId, publishedMinutesFor: meetingId });
    const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const body = await response.json().catch(() => null) as { version?: { versionNumber: number } | null } | null;
    if (!body) return;
    setData((current) => current ? { ...current, meetings: current.meetings.map((meeting) => meeting.id === meetingId ? { ...meeting, publishedVersion: body.version?.versionNumber ?? null } : meeting) } : current);
  }
  return <section className="grid min-w-0 gap-2 border-y border-dtsc-border py-3">
    <div className="flex items-center justify-between gap-2"><h4 className="flex items-center gap-2 text-sm font-semibold"><CalendarDays className="h-4 w-4 text-dtsc-blue" />{enterpriseCoreT(locale, "meetings.group.register")}</h4><Button type="button" variant="outline" size="sm" disabled={loading} aria-label={enterpriseCoreT(locale, "meetings.group.refresh")} onClick={() => setRefresh((value) => value + 1)}><RefreshCw className="h-4 w-4" /></Button></div>
    {data?.canSchedule ? <Link href={`/enterprise-modules/MEETINGS?scheduleGroup=${encodeURIComponent(groupId)}`} className="flex w-fit items-center gap-2 rounded-lg border border-dtsc-border px-3 py-2 text-xs font-semibold text-dtsc-blue"><Plus className="h-4 w-4" />{enterpriseCoreT(locale, "meetings.group.schedule")}</Link> : null}
    {loading ? <p role="status" className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "common.loading")}</p> : error ? <p role="alert" className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "meetings.group.registerUnavailable")}</p> : data?.meetings.length ? <div className="grid gap-1">{data.meetings.map((meeting) => <article key={meeting.id} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border px-3 py-2"><Link href={`/enterprise-modules/MEETINGS?meeting=${encodeURIComponent(meeting.id)}`} className="grid min-w-0 gap-1 rounded focus-visible:ring-2">
      <span className="break-words text-sm font-semibold">{meeting.title}</span><span className="text-xs text-dtsc-muted">{formatEnterpriseDate(meeting.startAt, locale)}</span><div className="flex flex-wrap items-center gap-2"><StatusBadge tone={statusTone(meeting.status)}>{statusLabel(locale, meeting.status)}</StatusBadge>{meeting.publishedVersion !== null ? <span className="inline-flex items-center gap-1 text-xs text-dtsc-muted"><FileCheck2 className="h-4 w-4 text-emerald-600" />{enterpriseCoreT(locale, "meetings.group.published")} v{meeting.publishedVersion}</span> : null}</div>
    </Link>{meeting.ownResponseStatus && meeting.status === "SCHEDULED" ? <MeetingInvitationActions organizationId={organizationId} meetingId={meeting.id} revision={meeting.revision} responseStatus={meeting.ownResponseStatus} locale={locale} onResponse={(status, revision) => { setData((current) => current ? { ...current, meetings: current.meetings.map((row) => row.id === meeting.id ? { ...row, ownResponseStatus: status, revision, canUseLobby: status !== "DECLINED" } : row) } : current); if (status === "DECLINED") setLobbyId(null); }} onConflict={() => setRefresh((value) => value + 1)} /> : null}{meeting.canUseLobby && (meeting.conferenceMode === "DTSC_AUDIO" || meeting.conferenceMode === "DTSC_VIDEO") && ["SCHEDULED", "IN_PROGRESS"].includes(meeting.status) ? <><Button type="button" size="sm" variant="outline" aria-expanded={lobbyId === meeting.id} onClick={() => setLobbyId(lobbyId === meeting.id ? null : meeting.id)}>{enterpriseCoreT(locale, "meetings.lobby.title")}</Button>{lobbyId === meeting.id ? <MeetingLobbyPanel key={meeting.id} organizationId={organizationId} meetingId={meeting.id} conferenceMode={meeting.conferenceMode} members={members} locale={locale} /> : null}</> : null}{meeting.publishedVersion !== null ? <GroupPublishedMinutes key={meeting.publishedVersion} organizationId={organizationId} groupId={groupId} meetingId={meeting.id} locale={locale} /> : null}{meeting.canCoordinate ? <Button type="button" variant="outline" size="sm" aria-expanded={coordinatingId === meeting.id} onClick={() => { if (coordinatingId === meeting.id) { setCoordinatingId(null); setRefresh((value) => value + 1); } else setCoordinatingId(meeting.id); }} className="w-fit">{enterpriseCoreT(locale, coordinatingId === meeting.id ? "meetings.group.closeCoordination" : "meetings.group.coordinate")}</Button> : null}{meeting.canCoordinate && coordinatingId === meeting.id ? <MeetingCoordinationPanel key={meeting.id} organizationId={organizationId} meetingId={meeting.id} groupId={groupId} members={members} locale={locale} onChanged={() => { void refreshPublishedVersion(meeting.id); }} /> : null}</article>)}</div> : <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale, "meetings.group.registerEmpty")}</p>}
    {data && data.pageCount > 1 ? <div className="flex items-center justify-between gap-2"><Button type="button" size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>{enterpriseCoreT(locale, "meetings.group.previous")}</Button><span className="text-xs text-dtsc-muted">{page} / {data.pageCount}</span><Button type="button" size="sm" variant="outline" disabled={page >= data.pageCount || loading} onClick={() => setPage((value) => value + 1)}>{enterpriseCoreT(locale, "meetings.group.next")}</Button></div> : null}
  </section>;
}

function GroupPublishedMinutes({ organizationId, groupId, meetingId, locale }: { organizationId: string; groupId: string; meetingId: string; locale?: string | null }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ loading: boolean; error?: boolean; version?: { versionNumber: number; content: string; publishedAt: string } | null }>({ loading: true });
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setState({ loading: true });
    const query = new URLSearchParams({ groupMeetings: groupId, publishedMinutesFor: meetingId });
    void fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings?${query}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("MINUTES_UNAVAILABLE");
        const body = await response.json() as { version: { versionNumber: number; content: string; publishedAt: string } | null };
        if (!controller.signal.aborted) setState({ loading: false, version: body.version });
      }).catch(() => { if (!controller.signal.aborted) setState({ loading: false, error: true }); });
    return () => controller.abort();
  }, [open, groupId, meetingId, organizationId]);
  return <div className="grid gap-2">
    <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => { if (open) setState({ loading: true }); setOpen(!open); }} className="w-fit">{enterpriseCoreT(locale, open ? "meetings.group.closeMinutes" : "meetings.group.readMinutes")}</Button>
    {open ? <div className="grid min-w-0 gap-1 rounded-lg bg-dtsc-page p-3 text-sm">
      {state.loading ? <p role="status">{enterpriseCoreT(locale, "common.loading")}</p> : state.error || !state.version ? <p role="alert">{enterpriseCoreT(locale, "meetings.group.minutesUnavailable")}</p> : <><p className="text-xs font-semibold text-dtsc-muted">v{state.version.versionNumber} · {formatEnterpriseDate(state.version.publishedAt, locale)}</p><p className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words">{state.version.content}</p><MeetingMinutesExportActions organizationId={organizationId} meetingId={meetingId} groupId={groupId} version={state.version.versionNumber} locale={locale} /></>}
    </div> : null}
  </div>;
}
