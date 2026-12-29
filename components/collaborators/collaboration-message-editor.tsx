"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { RichTextEditor } from "@/components/ui/rich-text-editor";
import { CollaborationFormattedText } from "@/components/chat/collaboration-formatted-text";
import { collaborationClipboardToText, collaborationTextToEditorHtml, richClipboardToText } from "@/lib/collaboration-clipboard";
import { COLLABORATION_TEXT_LIMIT, insertCollaborationRichPaste } from "@/lib/collaboration-text-format";
import { collaborationExperienceT } from "@/lib/collaboration-experience-i18n";
import { confirmSensitiveAction } from "@/lib/client-confirmation";

export function CollaborationMessageEditor({initialContent,locale,onSave,onClose}:{
  initialContent:string; locale?:string|null; onSave:(value:string)=>Promise<boolean>; onClose:()=>void;
}) {
  const t=(key:Parameters<typeof collaborationExperienceT>[1])=>collaborationExperienceT(locale,key);
  const [value,setValue]=useState(initialContent);
  const [mode,setMode]=useState<"source"|"visual">("source");
  const [visualInitial,setVisualInitial]=useState("");
  const [visualInvalid,setVisualInvalid]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState(false);
  const [pasteError,setPasteError]=useState(false);
  const [lossless,setLossless]=useState(false);
  const busy=useRef(false);
  useEffect(()=>{
    const html=collaborationTextToEditorHtml(initialContent);
    const exact=richClipboardToText(html,document)===initialContent;
    setLossless(exact);
    if(exact){setVisualInitial(html);setMode("visual");}
  },[initialContent]);
  function openVisual(){
    const html=collaborationTextToEditorHtml(value);
    const exact=richClipboardToText(html,document)===value;
    setLossless(exact);
    if(exact){setVisualInitial(html);setVisualInvalid(false);setPasteError(false);setMode("visual");}
  }
  async function close(){
    if(busy.current)return;
    if((value!==initialContent||visualInvalid)&&!(await confirmSensitiveAction({title:t("edit"),description:t("messageEditDiscard"),confirmLabel:t("cancel"),tone:"warning"})).confirmed)return;
    onClose();
  }
  async function save(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy.current||visualInvalid||!value.trim()||value.length>COLLABORATION_TEXT_LIMIT)return;
    if(value===initialContent){onClose();return;}
    busy.current=true;setSaving(true);setError(false);
    try {if(!await onSave(value))setError(true);}
    catch{setError(true);}
    finally{busy.current=false;setSaving(false);}
  }
  return <Dialog open title={t("edit")} description={t("messageEditHelp")} className="max-w-2xl max-h-[92dvh]" onClose={()=>void close()}>
    <form data-collaboration-message-editor onSubmit={save} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <div data-responsive-actions className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant={mode==="source"?"default":"outline"} aria-pressed={mode==="source"} disabled={saving||visualInvalid} onClick={()=>setMode("source")}>{t("messageEditSource")}</Button>
        <Button type="button" size="sm" variant={mode==="visual"?"default":"outline"} aria-pressed={mode==="visual"} disabled={saving||mode==="visual"} onClick={openVisual}>{t("messageEditVisual")}</Button>
      </div>
      {mode==="source"?<>
        <p className="text-xs text-dtsc-muted">{t(lossless?"messageEditSourceHelp":"messageEditLossless")}</p>
        <textarea data-collaboration-edit-source aria-label={t("messageEditSource")} value={value} onChange={event=>{setPasteError(false);setValue(event.target.value);}} onPaste={event=>{
          const field=event.currentTarget;
          const plain=event.clipboardData.getData("text/plain");
          const rich=collaborationClipboardToText(event.clipboardData.getData("text/html"),plain,field.ownerDocument);
          setPasteError(false);
          if(!rich){
            if(value.length-(field.selectionEnd-field.selectionStart)+plain.length>COLLABORATION_TEXT_LIMIT){event.preventDefault();setPasteError(true);}
            return;
          }
          event.preventDefault();
          const next=insertCollaborationRichPaste(value,field.selectionStart,field.selectionEnd,rich);
          if(!next){setPasteError(true);return;}
          setValue(next.value);
          window.requestAnimationFrame(()=>field.setSelectionRange(next.caret,next.caret));
        }} maxLength={COLLABORATION_TEXT_LIMIT} rows={8} disabled={saving} className="min-h-32 max-h-[38dvh] w-full min-w-0 resize-y rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm leading-relaxed text-dtsc-ink focus-visible:outline focus-visible:outline-2"/>
      </>:<RichTextEditor textName="collaborationEditText" htmlName="collaborationEditHtml" placeholder={t("messageEditVisual")} defaultValue={visualInitial} collaborationMode={{locale:locale==="en"?"en":"fr"}} minHeightClassName="min-h-32" maxHeightClassName="max-h-[38dvh]" disabled={saving} onContentChange={({html})=>{const next=richClipboardToText(html,document);setVisualInvalid(next===null);if(next!==null)setValue(next);}}/>}
      {visualInvalid?<div role="alert" className="text-sm text-dtsc-muted">{t("formatVisualInvalid")} <Button type="button" variant="outline" size="sm" onClick={()=>{setVisualInvalid(false);setMode("source");}}>{t("messageEditSource")}</Button></div>:null}
      <section data-collaboration-edit-preview className="min-w-0 max-h-[28dvh] overflow-y-auto rounded-lg border border-dtsc-border bg-dtsc-surface p-3"><h3 className="mb-2 text-xs font-semibold text-dtsc-muted">{t("messageEditPreview")}</h3><CollaborationFormattedText content={value}/></section>
      {pasteError?<p role="alert" className="text-sm text-dtsc-muted">{t("formatMessageTooLong")}</p>:null}
      {error?<p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{t("conversationUiUnableToEditMessage")}</p>:null}
      <div data-responsive-actions className="flex flex-wrap items-center justify-end gap-2"><span className="mr-auto text-xs text-dtsc-muted">{value.length} / {COLLABORATION_TEXT_LIMIT}</span><Button type="button" variant="outline" disabled={saving} onClick={()=>void close()}>{t("cancel")}</Button><Button type="submit" disabled={saving||visualInvalid||!value.trim()||value.length>COLLABORATION_TEXT_LIMIT}>{t(saving?"messageEditSaving":"save")}</Button></div>
    </form>
  </Dialog>;
}
