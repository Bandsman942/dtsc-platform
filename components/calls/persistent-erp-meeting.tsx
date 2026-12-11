"use client";
import { useCallback,useEffect,useMemo,useRef,useState } from "react";
import Link from "next/link";
import { LiveKitRoom, RoomAudioRenderer, VideoConference,Chat,useParticipants,useLocalParticipant } from "@livekit/components-react";
import { MeetingCoordinationPanel } from "@/components/enterprise/core-v2/meeting-coordination-panel";
import { Room, ConnectionState, RoomEvent, type RemoteParticipant } from "livekit-client";
import { Button } from "@/components/ui/button";
import { enterpriseCoreT } from "@/lib/enterprise-core-i18n";
import { Mic,MicOff,PhoneOff,Minimize2,Maximize2,Hand } from "lucide-react";

export type ErpMediaSession={organizationId:string;meetingId:string;token:string;livekitUrl:string;expiresAt:string;endsAt:string;callType:"AUDIO"|"VIDEO";locale?:string|null};
/** One room mounted by the authenticated persistent call host, not the lobby.
 * Tokens live only in memory. No rejoin via a cached application token. */
export function PersistentErpMeeting({session,onClosed}:{session:ErpMediaSession;onClosed:()=>void}){
  const [compact,setCompact]=useState(false);
  const [connected,setConnected]=useState(false);
  const [surface,setSurface]=useState<"media"|"coordination">("media");
  const [coordinationOpened,setCoordinationOpened]=useState(false);
  const room=useMemo(()=>new Room({adaptiveStream:true,dynacast:true,disconnectOnPageLeave:true}),[]);
  const closed=useRef(false);
  const close=useCallback(()=>{if(closed.current)return;closed.current=true;void room.disconnect();onClosed();},[room,onClosed]);
  useEffect(()=>{
    let stopped=false;
    let timer:number|undefined;
    let checking=false;
    let checkedAt=0;
    const controller=new AbortController();
    const endpoint="/api/enterprise/"+encodeURIComponent(session.organizationId)+"/meetings/"+encodeURIComponent(session.meetingId)+"/actions";
    async function verify(){
      if(stopped||closed.current||checking)return;
      checking=true;
      window.clearTimeout(timer);
      try{
        const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"MEDIA_CHECK"}),cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(8000)])});
        const result=await response.json();
        const end=Date.parse(result.endsAt);
        if(!response.ok||result.allowed!==true||!Number.isFinite(end)||end<=Date.now())throw Error("MEETING_MEDIA_FORBIDDEN");
        checkedAt=Date.now();
      }catch{if(!stopped)close();return;}
      finally{checking=false;}
      if(!stopped&&!closed.current)timer=window.setTimeout(()=>void verify(),20000);
    }
    timer=window.setTimeout(()=>void verify(),20000);
    const endTimer=window.setTimeout(close,Math.max(0,Math.min(2147483647,Date.parse(session.endsAt)-Date.now())));
    const verifyAfterReturn=()=>{
      if(Date.parse(session.endsAt)<=Date.now()){close();return;}
      // Reuse the existing single-flight check; no token refresh, no second poller.
      if(Date.now()-checkedAt>=3000)void verify();
    };
    const visibility=()=>{if(document.visibilityState==="visible")verifyAfterReturn();};
    room.on(RoomEvent.Reconnected,verifyAfterReturn);
    document.addEventListener("visibilitychange",visibility);
    return()=>{stopped=true;controller.abort();window.clearTimeout(timer);window.clearTimeout(endTimer);document.removeEventListener("visibilitychange",visibility);room.off(RoomEvent.Reconnected,verifyAfterReturn);};
  },[close,room,session.organizationId,session.meetingId,session.endsAt]);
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
        <MeetingLiveRoster room={room} connected={connected} locale={session.locale}/>
        {session.callType==="AUDIO"?<details className="rounded-xl border border-dtsc-border p-2"><summary className="cursor-pointer text-sm font-semibold">{enterpriseCoreT(session.locale,"meetings.workspace.chat")}</summary><p className="py-2 text-xs text-dtsc-muted">{enterpriseCoreT(session.locale,"meetings.workspace.chatHelp")}</p><div className="h-52 overflow-hidden"><Chat/></div></details>:null}
      </div>
      {session.callType==="AUDIO"?<MeetingAudioMicrophone connected={connected} locale={session.locale}/>:null}
    </LiveKitRoom>
    {/* Keep the same room and the same editor mounted across tab changes.
        Opening coordination uses the existing authorized HTTP surface. */}
    {coordinationOpened?<div data-meeting-call-coordination className={compact||surface!=="coordination"?"hidden":"max-h-[min(52dvh,30rem)] min-w-0 overflow-y-auto overscroll-contain px-3 pb-3"}><MeetingCoordinationPanel organizationId={session.organizationId} meetingId={session.meetingId} members={[]} locale={session.locale}/></div>:null}
    <Link className="block px-3 pb-3 text-xs font-semibold text-dtsc-blue" href={"/enterprise-modules/MEETINGS?meeting="+encodeURIComponent(session.meetingId)} onClick={()=>setCompact(true)}>{enterpriseCoreT(session.locale,"meetings.lobby.title")}</Link>
  </div>;
}

// No new privileges or provider metadata mutations. The signal belongs to the
// connected sender, is transient and never counts as attendance or a decision.
const HAND_TOPIC = "dtsc.meeting.hand.v1";
const HAND_UP = 1;
const HAND_DOWN = 0;
const HAND_SYNC = 2;

function MeetingAudioMicrophone({connected,locale}:{connected:boolean;locale?:string|null}) {
  const {localParticipant,isMicrophoneEnabled}=useLocalParticipant();
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const pending=useRef(false);
  async function toggle(){
    if(!connected||pending.current)return;
    pending.current=true;setBusy(true);setFailed(false);
    try{await localParticipant.setMicrophoneEnabled(!localParticipant.isMicrophoneEnabled);}
    catch{setFailed(true);}
    finally{pending.current=false;setBusy(false);}
  }
  return <div className="flex min-w-0 flex-wrap items-center gap-2 p-2" data-responsive-actions>
    <Button type="button" variant="outline" disabled={!connected||busy} aria-busy={busy} aria-pressed={isMicrophoneEnabled} onClick={()=>void toggle()}>{isMicrophoneEnabled?<Mic aria-hidden="true" className="h-4 w-4"/>:<MicOff aria-hidden="true" className="h-4 w-4"/>}{enterpriseCoreT(locale,isMicrophoneEnabled?"meetings.media.micOn":"meetings.media.micOff")}</Button>
    {failed?<span role="alert" className="text-xs text-red-600 dark:text-red-300">{enterpriseCoreT(locale,"meetings.media.micError")}</span>:null}
  </div>;
}

function MeetingLiveRoster({room,connected,locale}:{room:Room;connected:boolean;locale?:string|null}){
  const participants=useParticipants();
  const [raised,setRaised]=useState(false);
  const [remoteRaised,setRemoteRaised]=useState<Set<string>>(()=>new Set());
  const [busy,setBusy]=useState(false);
  const [failed,setFailed]=useState(false);
  const own=useRef(false);
  const pending=useRef(false);
  const send=useCallback(async(value:number,destination?:string)=>{
    if(room.state!==ConnectionState.Connected)throw Error("MEETING_SIGNAL_DISCONNECTED");
    await room.localParticipant.publishData(Uint8Array.of(value),{topic:HAND_TOPIC,reliable:true,...(destination?{destinationIdentities:[destination]}:{})});
  },[room]);
  useEffect(()=>{
    const lastSync=new Map<string,number>();
    const receive=(payload:Uint8Array,sender?:RemoteParticipant,_kind?:unknown,topic?:string)=>{
      if(topic!==HAND_TOPIC||payload.length!==1||!sender||room.remoteParticipants.get(sender.identity)?.sid!==sender.sid)return;
      const value=payload[0];
      if(value===HAND_SYNC){
        // An admitted participant can ask for state, but cannot modify any
        // other participant's hand. Bound replies to avoid request amplification.
        const now=Date.now();
        if(own.current&&now-(lastSync.get(sender.sid)??0)>3000){
          lastSync.set(sender.sid,now);
          void send(HAND_UP,sender.identity).catch(()=>{});
        }
        return;
      }
      if(value!==HAND_UP&&value!==HAND_DOWN)return;
      setRemoteRaised(previous=>{
        const next=new Set(previous);
        if(value===HAND_UP)next.add(sender.sid);else next.delete(sender.sid);
        return next;
      });
    };
    const remove=(participant:RemoteParticipant)=>{
      lastSync.delete(participant.sid);
      setRemoteRaised(previous=>{const next=new Set(previous);next.delete(participant.sid);return next;});
    };
    const sync=()=>{
      // Replay our current signal after reconnect and ask connected peers
      // for theirs. No stored chat or identity from a packet is trusted.
      void send(own.current?HAND_UP:HAND_DOWN).catch(()=>{});
      void send(HAND_SYNC).catch(()=>{});
    };
    const reconnect=()=>{lastSync.clear();setRemoteRaised(new Set());sync();};
    room.on(RoomEvent.DataReceived,receive);
    room.on(RoomEvent.ParticipantDisconnected,remove);
    room.on(RoomEvent.Connected,sync);
    room.on(RoomEvent.Reconnected,reconnect);
    if(room.state===ConnectionState.Connected)sync();
    return()=>{room.off(RoomEvent.DataReceived,receive);room.off(RoomEvent.ParticipantDisconnected,remove);room.off(RoomEvent.Connected,sync);room.off(RoomEvent.Reconnected,reconnect);};
  },[room,send]);
  async function toggle(){
    if(!connected||pending.current)return;
    pending.current=true;setBusy(true);setFailed(false);
    const next=!own.current;
    // Update before sending so a simultaneous state request sees the intent.
    own.current=next;
    try{await send(next?HAND_UP:HAND_DOWN);setRaised(next);}
    catch{own.current=!next;setFailed(true);}
    finally{pending.current=false;setBusy(false);}
  }
  const isRaised=(participant:(typeof participants)[number])=>participant.isLocal?raised:remoteRaised.has(participant.sid);
  const handCount=connected?participants.filter(isRaised).length:0;
  const ordered=[...participants].sort((a,b)=>Number(isRaised(b))-Number(isRaised(a)));
  const t=(key:"raiseHand"|"lowerHand"|"handRaised"|"handHelp"|"handError")=>enterpriseCoreT(locale,`meetings.workspace.${key}`);
  return <div data-meeting-hand-signal className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
    <div data-responsive-actions className="flex min-w-0 flex-wrap items-center gap-2">
      <Button type="button" variant="outline" disabled={!connected||busy} aria-busy={busy} aria-pressed={raised} onClick={()=>void toggle()}><Hand aria-hidden="true" className="h-4 w-4"/>{t(raised?"lowerHand":"raiseHand")}</Button>
      <span role="status" className="text-xs text-dtsc-muted">{t("handRaised")} · {handCount}</span>
    </div>
    <p className="text-xs text-dtsc-muted">{t("handHelp")}</p>
    {failed?<p role="alert" className="text-xs text-red-600 dark:text-red-300">{t("handError")}</p>:null}
    <details className="min-w-0 rounded-lg border border-dtsc-border p-2"><summary className="cursor-pointer text-sm font-semibold">{enterpriseCoreT(locale,"meetings.workspace.roster")} · {participants.length}</summary><p className="py-1 text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.workspace.rosterHelp")}</p><div className="grid max-h-32 grid-cols-[minmax(0,1fr)] gap-1 overflow-y-auto">{ordered.slice(0,100).map(participant=><div key={participant.sid} className="flex min-w-0 flex-wrap items-center gap-2 text-xs"><span className="min-w-0 flex-1 break-words">{participant.name||enterpriseCoreT(locale,"meetings.attendance.unknownMember")}</span>{connected&&isRaised(participant)?<span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"><Hand aria-hidden="true" className="h-3 w-3"/>{t("handRaised")}</span>:null}{participant.isMicrophoneEnabled?<Mic aria-hidden="true" className="h-3 w-3"/>:<MicOff aria-hidden="true" className="h-3 w-3"/>}</div>)}</div>{participants.length>100?<p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.followUps.partial")}</p>:null}</details>
  </div>;
}
