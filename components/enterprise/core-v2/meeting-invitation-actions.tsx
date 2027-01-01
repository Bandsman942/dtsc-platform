"use client";
import { useState } from "react";
import { Check, Clock3, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { enterpriseV2Mutation } from "@/components/enterprise/core-v2/use-enterprise-v2-collection";

export function MeetingInvitationActions({ organizationId, meetingId, revision, responseStatus, locale, onResponse, onConflict }: { organizationId: string; meetingId: string; revision: number; responseStatus: string; locale?: string | null; onResponse: (status: string, revision: number) => void; onConflict?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function respond(status: "ACCEPTED" | "DECLINED" | "TENTATIVE") {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      const result = await enterpriseV2Mutation(`/api/enterprise/${encodeURIComponent(organizationId)}/meetings/${encodeURIComponent(meetingId)}/actions`, "POST", { action: "RESPOND", revision, responseStatus: status });
      if (typeof result?.revision !== "number") throw new Error(enterpriseCoreT(locale, "meetings.this.meeting.is.unavailable"));
      onResponse(status, result.revision);
      setMessage(enterpriseCoreT(locale, "meetings.rsvp.saved"));
    } catch (error) { setMessage(error instanceof Error ? error.message : enterpriseCoreT(locale, "meetings.this.meeting.is.unavailable")); onConflict?.(); }
    finally { setBusy(false); }
  }
  return <div data-meeting-rsvp className="grid gap-2"><div className="flex flex-wrap gap-2">{(["ACCEPTED","TENTATIVE","DECLINED"] as const).map((status) => {
    const Icon = status === "ACCEPTED" ? Check : status === "TENTATIVE" ? Clock3 : X;
    return <Button key={status} type="button" size="sm" variant="outline" aria-pressed={responseStatus === status} className={responseStatus === status ? "border-dtsc-ink bg-dtsc-page font-semibold" : undefined} disabled={busy} onClick={() => { if (responseStatus !== status) void respond(status); }}><Icon aria-hidden="true" className={`h-4 w-4 ${status === "ACCEPTED" ? "text-dtsc-success" : status === "TENTATIVE" ? "text-dtsc-warning" : "text-dtsc-danger"}`} />{enterpriseCoreT(locale, status === "ACCEPTED" ? "meetings.rsvp.accept" : status === "DECLINED" ? "meetings.rsvp.decline" : "meetings.rsvp.tentative")}</Button>;
  })}</div>{message ? <p role="status" className="text-xs text-dtsc-muted">{message}</p> : null}</div>;
}
