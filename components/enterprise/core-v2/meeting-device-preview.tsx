"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";

// Local-only check. No LiveKit room, token, upload or attendance side effect.
export function MeetingDevicePreview({ videoMode, locale }: { videoMode: boolean; locale?: string | null }) {
  const stream = useRef<MediaStream | null>(null);
  const generation = useRef(0);
  const preview = useRef<HTMLVideoElement>(null);
  const [status,setStatus] = useState<"IDLE"|"CHECKING"|"READY"|"ERROR">("IDLE");
  const [devices,setDevices] = useState<MediaDeviceInfo[]>([]);
  const [mic,setMic] = useState("");
  const [camera,setCamera] = useState("");
  const stop = () => { generation.current++; stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; if (preview.current) preview.current.srcObject = null; };
  useEffect(() => { return () => { generation.current++; stream.current?.getTracks().forEach((track) => track.stop()); stream.current = null; }; }, []);
  async function check() {
    stop(); const attempt = generation.current; setStatus("CHECKING");
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Error("MEDIA_UNAVAILABLE");
      const local = await navigator.mediaDevices.getUserMedia({ audio: mic ? { deviceId: { exact: mic } } : true, video: videoMode ? camera ? { deviceId: { exact: camera } } : true : false });
      if (generation.current !== attempt) { local.getTracks().forEach((track) => track.stop()); return; }
      stream.current = local;
      if (preview.current) preview.current.srcObject = local;
      setStatus("READY");
      const list = await navigator.mediaDevices.enumerateDevices();
      if (generation.current === attempt) setDevices(list.filter((device) => device.kind === "audioinput" || device.kind === "videoinput"));
    } catch { if (generation.current === attempt) { stop(); setStatus("ERROR"); } }
  }
  return <section data-meeting-device-preview className="grid gap-2 rounded-lg border border-dtsc-border p-3">
    <h5 className="flex items-center gap-2 text-sm font-semibold"><Mic className="h-4 w-4 text-dtsc-blue" />{enterpriseCoreT(locale,"meetings.devices.title")}</h5>
    <p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.devices.local")}</p>
    {videoMode ? <video ref={preview} autoPlay playsInline muted className={status === "READY" ? "aspect-video w-full max-w-sm rounded-lg bg-black object-contain" : "hidden"} aria-label={enterpriseCoreT(locale,"meetings.devices.camera")} /> : null}
    {devices.some((device) => device.kind === "audioinput") ? <label className="grid gap-1 text-xs">{enterpriseCoreT(locale,"meetings.devices.microphone")}<select className="rounded-lg border border-dtsc-border bg-dtsc-surface p-2" value={mic} onChange={(event) => { stop(); setStatus("IDLE"); setMic(event.target.value); }}><option value="">{enterpriseCoreT(locale,"meetings.devices.default")}</option>{devices.filter((device) => device.kind === "audioinput").map((device,index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || enterpriseCoreT(locale,"meetings.devices.microphone")+" "+(index+1)}</option>)}</select></label> : null}
    {videoMode && devices.some((device) => device.kind === "videoinput") ? <label className="grid gap-1 text-xs">{enterpriseCoreT(locale,"meetings.devices.camera")}<select className="rounded-lg border border-dtsc-border bg-dtsc-surface p-2" value={camera} onChange={(event) => { stop(); setStatus("IDLE"); setCamera(event.target.value); }}><option value="">{enterpriseCoreT(locale,"meetings.devices.default")}</option>{devices.filter((device) => device.kind === "videoinput").map((device,index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || enterpriseCoreT(locale,"meetings.devices.camera")+" "+(index+1)}</option>)}</select></label> : null}
    <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant="outline" disabled={status === "CHECKING" || status === "READY"} onClick={() => void check()}>{videoMode ? <Video className="h-4 w-4" /> : <Mic className="h-4 w-4" />}{enterpriseCoreT(locale,"meetings.devices.check")}</Button>{status === "READY" || status === "CHECKING" ? <Button type="button" size="sm" variant="outline" onClick={() => { stop(); setStatus("IDLE"); }}>{enterpriseCoreT(locale,"meetings.devices.stop")}</Button> : null}</div>
    {status === "READY" ? <p role="status" className="text-xs text-emerald-700 dark:text-emerald-300">{enterpriseCoreT(locale,"meetings.devices.ready")}</p> : status === "ERROR" ? <p role="alert" className="text-xs text-red-700 dark:text-red-300">{enterpriseCoreT(locale,"meetings.devices.error")}</p> : null}
  </section>;
}
