"use client";
import { requestPersistentErpMeeting } from "@/components/calls/persistent-call-events";
import { MeetingDevicePreview } from "@/components/enterprise/core-v2/meeting-device-preview";
import { useState } from "react";
import { Clock3, Mic, Video, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import type { EnterpriseChoice } from "@/components/enterprise/core-v2/erp-v2-ui";

type Lobby = { host: boolean; canModerate: boolean; status: "WAITING" | "ADMITTED" | "DENIED" | "CLOSED" | "NOT_REQUESTED"; queue: Array<{ userId: string; status: string; requestedAt: string }>; admitted?: Array<{userId:string}>; mediaEnabled: boolean };
type Command = { action: "OPEN_OR_REQUEST" | "STATUS" | "WITHDRAW" } | { action: "ADMIT" | "DENY" | "REVOKE"; targetUserId: string };
export function MeetingLobbyPanel({ organizationId, meetingId, conferenceMode, members, locale }: { organizationId: string; meetingId: string; conferenceMode: string; members: EnterpriseChoice[]; locale?: string | null }) {
  const [lobby, setLobby] = useState<Lobby | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const t = (key: "title" | "mediaPending" | "error" | "request" | "refresh" | "queue" | "empty" | "participant" | "admit" | "deny" | "withdraw" | `status.${Lobby["status"]}`) => enterpriseCoreT(locale, `meetings.lobby.${key}`);
  async function command(value: Command) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const response = await fetch(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(meetingId)}/actions`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "LOBBY", command: value }), cache: "no-store" });
      const body = await response.json().catch(() => null) as { lobby?: Lobby; error?: string } | null;
      if (!response.ok || !body?.lobby) {
        setLobby(null);
        const key = body?.error === "MEETING_NOT_OPEN" ? "meetings.lobby.notOpen" : body?.error === "MEETING_HOST_REQUIRED" ? "meetings.lobby.hostRequired" : body?.error === "MEETING_ROOM_CLOSED" ? "meetings.lobby.status.CLOSED" : body?.error === "MEETING_LOBBY_REQUEST_CHANGED" ? "meetings.lobby.requestChanged" : "meetings.lobby.error";
        setMessage(enterpriseCoreT(locale,key)); return;
      }
      setLobby(body.lobby);
    } catch { setMessage(t("error")); }
    finally { setBusy(false); }
  }
  const Icon = conferenceMode === "DTSC_VIDEO" ? Video : Mic;
  return <section data-meeting-lobby className="grid min-w-0 gap-3 rounded-xl border border-dtsc-border bg-dtsc-surface p-3 sm:p-4">
    <h4 className="flex items-center gap-2 font-semibold"><Icon className="h-5 w-5 text-dtsc-blue" />{t("title")}</h4>
    {lobby ? <p className="text-xs text-dtsc-muted">{lobby.mediaEnabled ? enterpriseCoreT(locale,"meetings.media.acceptance") : t("mediaPending")}</p> : null}
    {message ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{message}</p> : null}
    {lobby ? <p role="status" className="flex items-center gap-2 text-sm font-medium"><Clock3 className="h-4 w-4 text-amber-600" />{t(`status.${lobby.status}`)}</p> : null}
    <div className="flex flex-wrap gap-2">
      {!lobby || lobby.status === "NOT_REQUESTED" || lobby.status === "CLOSED" ? <Button disabled={busy} type="button" onClick={() => void command({ action: "OPEN_OR_REQUEST" })}>{t("request")}</Button> : null}
      {!lobby?.host && lobby?.status === "WAITING" ? <Button disabled={busy} type="button" variant="outline" onClick={() => void command({ action: "WITHDRAW" })}>{t("withdraw")}</Button> : null}
      {lobby?.mediaEnabled&&lobby.status==="ADMITTED"?<Button type="button" disabled={busy} onClick={()=>{setBusy(true);setMessage("");void requestPersistentErpMeeting(organizationId,meetingId,locale).catch(()=>setMessage(enterpriseCoreT(locale,"meetings.media.unavailable"))).finally(()=>setBusy(false));}}>{enterpriseCoreT(locale,"meetings.media.join")}</Button>:null}
      <Button disabled={busy} type="button" variant="outline" onClick={() => void command({ action: "STATUS" })}><RefreshCw className="h-4 w-4" />{t("refresh")}</Button>
    </div>
    <MeetingDevicePreview key={conferenceMode} videoMode={conferenceMode === "DTSC_VIDEO"} locale={locale} />
    {lobby?.canModerate ? <div className="grid gap-2 border-t border-dtsc-border pt-3"><h5 className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-emerald-600" />{t("queue")}</h5>
      {!lobby.queue.some((entry) => entry.status === "WAITING") ? <p className="text-xs text-dtsc-muted">{t("empty")}</p> : null}
      {lobby.queue.filter((entry) => entry.status === "WAITING").map((entry) => <div key={entry.userId} className="flex flex-wrap items-center gap-2 rounded-lg border border-dtsc-border p-2"><span className="min-w-0 flex-1 break-words text-sm">{members.find((member) => member.id === entry.userId)?.label || t("participant")}</span><Button type="button" size="sm" disabled={busy} onClick={() => void command({ action: "ADMIT", targetUserId: entry.userId })}>{t("admit")}</Button><Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void command({ action: "DENY", targetUserId: entry.userId })}>{t("deny")}</Button></div>)}
      {lobby.admitted?.length?<div className="grid gap-2 border-t border-dtsc-border pt-2"><h5 className="text-sm font-semibold">{enterpriseCoreT(locale,"meetings.media.admitted")}</h5>{lobby.admitted.map(entry=><div key={entry.userId} className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-words text-sm">{members.find(member=>member.id===entry.userId)?.label||t("participant")}</span><Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void command({action:"REVOKE",targetUserId:entry.userId})}>{enterpriseCoreT(locale,"meetings.media.revoke")}</Button></div>)}</div>:null}
    </div> : null}
  </section>;
}
