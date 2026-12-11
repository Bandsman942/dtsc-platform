"use client";
import { useCallback,useEffect,useMemo,useState } from "react";
import Link from "next/link";
import { LiveKitRoom, RoomAudioRenderer, VideoConference,Chat,useParticipants } from "@livekit/components-react";
import { MeetingCoordinationPanel } from "@/components/enterprise/core-v2/meeting-coordination-panel";
import { Room, ConnectionState, RoomEvent } from "livekit-client";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { Mic,MicOff,PhoneOff,Minimize2,Maximize2 } from "lucide-react";

export type ErpMediaSession={organizationId:string;meetingId:string;token:string;livekitUrl:string;expiresAt:string;endsAt:string;callType:"AUDIO"|"VIDEO";locale?:string|null};
/** One room mounted by the authenticated persistent call host, not the lobby.
 * Tokens live only in memory. No rejoin via a cached application token. */
export function PersistentErpMeeting({session,onClosed}:{session:ErpMediaSession;onClosed:()=>void}){
  const [compact,setCompact]=useState(false);
  const [connected,setConnected]=useState(false);
  const [mic,setMic]=useState(false);
  const [surface,setSurface]=useState<"media"|"coordination">("media");
  const [coordinationOpened,setCoordinationOpened]=useState(false);
  const room=useMemo(()=>new Room({adaptiveStream:true,dynacast:true,disconnectOnPageLeave:true}),[]);
  const close=useCallback(()=>{void room.disconnect();onClosed();},[room,onClosed]);
  useEffect(()=>{
    let stopped=false;
    let timer:number|undefined;
    const controller=new AbortController();
    const endpoint="/api/enterprise/"+encodeURIComponent(session.organizationId)+"/meetings/"+encodeURIComponent(session.meetingId)+"/actions";
    async function verify(){
      try{
        const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"MEDIA_CHECK"}),cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
        const result=await response.json();
        if(!response.ok||result.allowed!==true||Date.parse(result.endsAt)<=Date.now())throw Error("MEETING_MEDIA_FORBIDDEN");
      }catch{if(!stopped)close();return;}
      if(!stopped)timer=window.setTimeout(()=>void verify(),20000);
    }
    timer=window.setTimeout(()=>void verify(),20000);
    const endTimer=window.setTimeout(close,Math.max(0,Math.min(2147483647,Date.parse(session.endsAt)-Date.now())));
    const visibility=()=>{if(document.visibilityState==="visible"&&Date.parse(session.endsAt)<=Date.now())close();};
    document.addEventListener("visibilitychange",visibility);
    return()=>{stopped=true;controller.abort();window.clearTimeout(timer);window.clearTimeout(endTimer);document.removeEventListener("visibilitychange",visibility);};
  },[close,session.organizationId,session.meetingId,session.endsAt]);
  useEffect(()=>{
    const update=()=>setConnected(room.state===ConnectionState.Connected);
    room.on(RoomEvent.ConnectionStateChanged,update);
    return()=>{room.off(RoomEvent.ConnectionStateChanged,update);void room.disconnect();};
  },[room]);
  const t=(key:"title"|"minimize"|"expand"|"leave"|"connected"|"connecting"|"microphone")=>enterpriseCoreT(session.locale,`meetings.media.${key}`);
  return <div data-persistent-erp-meeting className={`fixed z-[76] overflow-hidden rounded-2xl border border-dtsc-border bg-dtsc-surface shadow-2xl ${compact?"bottom-20 inset-x-3 sm:left-auto sm:right-5 sm:w-96":"inset-x-2 bottom-20 sm:left-auto sm:right-5 sm:w-[min(52rem,calc(100vw-2rem))]"}`}>
    <header className="flex flex-wrap items-center gap-2 p-3"><div className="min-w-0 flex-1"><strong className="block text-sm">{t("title")}</strong><span role="status" className="text-xs text-dtsc-muted">{t(connected?"connected":"connecting")}</span></div><Button type="button" size="icon" variant="outline" aria-label={t(compact?"expand":"minimize")} onClick={()=>setCompact(value=>!value)}>{compact?<Maximize2 className="h-4 w-4"/>:<Minimize2 className="h-4 w-4"/>}</Button><Button type="button" size="icon" className="bg-red-600 text-white" aria-label={t("leave")} onClick={close}><PhoneOff className="h-4 w-4"/></Button></header>
    {!compact?<div className="flex flex-wrap gap-2 border-t border-dtsc-border px-3 py-2" role="group" aria-label={enterpriseCoreT(session.locale,"meetings.workspace.title")}>
      <Button type="button" size="sm" variant={surface==="media"?"default":"outline"} aria-pressed={surface==="media"} onClick={()=>setSurface("media")}>{enterpriseCoreT(session.locale,"meetings.workspace.media")}</Button>
      <Button type="button" size="sm" variant={surface==="coordination"?"default":"outline"} aria-pressed={surface==="coordination"} onClick={()=>{setCoordinationOpened(true);setSurface("coordination");}}>{enterpriseCoreT(session.locale,"meetings.workspace.coordination")}</Button>
    </div>:null}
    <LiveKitRoom room={room} token={session.token} serverUrl={session.livekitUrl} connect audio={false} video={false} onDisconnected={close} onError={close} data-lk-theme="default">
      {session.callType==="VIDEO"?<div className={compact||surface!=="media"?"hidden":"h-[min(45dvh,24rem)] overflow-hidden"}><VideoConference/></div>:<RoomAudioRenderer/>}
      <div className={compact||surface!=="media"?"hidden":"grid gap-2 px-3 pb-2"}>
        <MeetingLiveRoster locale={session.locale}/>
        {session.callType==="AUDIO"?<details className="rounded-xl border border-dtsc-border p-2"><summary className="cursor-pointer text-sm font-semibold">{enterpriseCoreT(session.locale,"meetings.workspace.chat")}</summary><p className="py-2 text-xs text-dtsc-muted">{enterpriseCoreT(session.locale,"meetings.workspace.chatHelp")}</p><div className="h-52 overflow-hidden"><Chat/></div></details>:null}
      </div>
      {session.callType==="AUDIO"?<Button type="button" variant="outline" className="m-2" aria-pressed={mic} onClick={()=>{void room.localParticipant.setMicrophoneEnabled(!mic).then(()=>setMic(!mic)).catch(()=>setMic(false));}}>{mic?<Mic className="h-4 w-4"/>:<MicOff className="h-4 w-4"/>}{t("microphone")}</Button>:null}
    </LiveKitRoom>
    {/* Keep the same room and the same editor mounted across tab changes.
        Opening coordination uses the existing authorized HTTP surface. */}
    {coordinationOpened?<div data-meeting-call-coordination className={compact||surface!=="coordination"?"hidden":"max-h-[min(52dvh,30rem)] min-w-0 overflow-y-auto overscroll-contain px-3 pb-3"}><MeetingCoordinationPanel organizationId={session.organizationId} meetingId={session.meetingId} members={[]} locale={session.locale}/></div>:null}
    <Link className="block px-3 pb-3 text-xs font-semibold text-dtsc-blue" href={"/enterprise-modules/MEETINGS?meeting="+encodeURIComponent(session.meetingId)} onClick={()=>setCompact(true)}>{enterpriseCoreT(session.locale,"meetings.lobby.title")}</Link>
  </div>;
}

function MeetingLiveRoster({locale}:{locale?:string|null}){
  const participants=useParticipants();
  return <details className="rounded-lg border border-dtsc-border p-2"><summary className="cursor-pointer text-sm font-semibold">{enterpriseCoreT(locale,"meetings.workspace.roster")} · {participants.length}</summary><p className="py-1 text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.workspace.rosterHelp")}</p><div className="grid max-h-32 gap-1 overflow-y-auto">{participants.slice(0,100).map(participant=><div key={participant.identity} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 break-words">{participant.name||enterpriseCoreT(locale,"meetings.attendance.unknownMember")}</span>{participant.isMicrophoneEnabled?<Mic aria-hidden="true" className="h-3 w-3"/>:<MicOff aria-hidden="true" className="h-3 w-3"/>}</div>)}</div>{participants.length>100?<p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUps.partial")}</p>:null}</details>;
}
