"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {RichTextEditor} from "@/components/ui/rich-text-editor";
import {CollaborationFormattedText} from "@/components/chat/collaboration-formatted-text";
import {collaborationTextToEditorHtml,richClipboardToText} from "@/lib/collaboration-clipboard";
import {enterpriseCoreT} from "@/lib/enterprise-core-i18n";
export type MinutesFormat="PLAIN"|"FORMATTED";
export function MeetingMinutesEditor({content,format,locale,disabled,onChange,onFormat,onInvalid}:{content:string;format:MinutesFormat;locale?:string|null;disabled:boolean;onChange:(value:string)=>void;onFormat:(value:MinutesFormat)=>void;onInvalid:(value:boolean)=>void}){
  const [mode,setMode]=useState<"source"|"visual"|"preview">("source");
  const [initialHtml,setInitialHtml]=useState("");
  const [invalid,setInvalid]=useState(false);
  const [notice,setNotice]=useState(false);
  const [visualRevision,setVisualRevision]=useState(0);
  function source(){setMode("source");setInvalid(false);onInvalid(false);}
  function visual(){
    const html=collaborationTextToEditorHtml(content);
    // Don't silently normalize whitespace, markup or legacy plain text.
    if(content && richClipboardToText(html,document,40000)!==content){setNotice(true);return;}
    setNotice(false);setInitialHtml(html);setVisualRevision(value=>value+1);setMode("visual");onFormat("FORMATTED");
  }
  const placeholder=enterpriseCoreT(locale,"meetings.coordination.meeting.minutes.decisions.and.context");
  return <div data-meeting-minutes-editor className="grid min-w-0 gap-2">
    <div className="flex flex-wrap gap-2" role="group" aria-label={enterpriseCoreT(locale,"meetings.editor.title")}>
      <Button type="button" size="sm" variant={mode==="source"?"default":"outline"} disabled={disabled||invalid} aria-pressed={mode==="source"} onClick={source}>{enterpriseCoreT(locale,"meetings.editor.source")}</Button>
      <Button type="button" size="sm" variant={mode==="visual"?"default":"outline"} disabled={disabled||invalid||mode==="visual"||format!=="FORMATTED"} aria-pressed={mode==="visual"} onClick={visual}>{enterpriseCoreT(locale,"meetings.editor.visual")}</Button>
      <Button type="button" size="sm" variant={mode==="preview"?"default":"outline"} disabled={invalid} aria-pressed={mode==="preview"} onClick={()=>setMode("preview")}>{enterpriseCoreT(locale,"meetings.editor.preview")}</Button>
      {!disabled&&mode==="source"?<label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={format==="FORMATTED"} onChange={event=>{setNotice(false);onFormat(event.target.checked?"FORMATTED":"PLAIN");}}/>{enterpriseCoreT(locale,"meetings.editor.format")}</label>:null}
    </div>
    {notice?<p role="status" className="text-xs text-amber-700 dark:text-amber-300">{enterpriseCoreT(locale,"meetings.editor.lossless")}</p>:null}
    {mode==="visual"?<RichTextEditor key={visualRevision} textName="meetingMinutesText" htmlName="meetingMinutesHtml" defaultValue={initialHtml} placeholder={placeholder} collaborationMode={{locale:locale?.toLowerCase().startsWith("en")?"en":"fr"}} disabled={disabled} minHeightClassName="min-h-44" maxHeightClassName="max-h-[45dvh]" onContentChange={({text,html})=>{
      const value=text.trim()?richClipboardToText(html,document,40000):"";
      const bad=value===null;setInvalid(bad);onInvalid(bad);if(value!==null)onChange(value);
    }}/>:mode==="preview"?<div className="min-h-24 rounded-xl border border-dtsc-border p-3">{format==="FORMATTED"?<CollaborationFormattedText content={content}/>:<p className="whitespace-pre-wrap break-words">{content}</p>}</div>:<textarea maxLength={40000} value={content} onChange={event=>onChange(event.target.value)} disabled={disabled} aria-label={placeholder} className="min-h-44 w-full rounded-xl border border-dtsc-border bg-dtsc-surface p-3 text-sm disabled:opacity-60" placeholder={placeholder}/>}
    {invalid?<div role="alert" className="grid gap-2 text-sm text-amber-700 dark:text-amber-300"><p>{enterpriseCoreT(locale,"meetings.editor.invalid")}</p><Button type="button" variant="outline" onClick={source}>{enterpriseCoreT(locale,"meetings.editor.recover")}</Button></div>:null}
    {format==="FORMATTED"?<p className="text-xs text-dtsc-muted">{enterpriseCoreT(locale,"meetings.editor.exportHelp")}</p>:null}
  </div>;
}
