"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { toastSuccess } from "@/lib/client-toast";
import { readArtifactDeck,writeArtifactDeck,type ArtifactDeck } from "@/lib/ai/assistant-artifact-contract";
export function AssistantArtifactPresentation({content,title,locale,readOnly,onChange}:{content:string;title:string;locale:string;readOnly:boolean;onChange:(value:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const saved=readArtifactDeck(content);
  const [editing,setEditing]=useState<{source:string;deck:ArtifactDeck}|null>(null);
  const [error,setError]=useState("");
  function start(){setError("");setEditing({source:content,deck:saved?structuredClone(saved.deck):{slides:[{title:title.replace(/[\r\n\t]/g," ").slice(0,80),lines:[""]}]}});}
  function update(slides:ArtifactDeck["slides"]){setEditing(current=>current?{...current,deck:{slides}}:null);setError("");}
  function apply(){
    if(!editing||readOnly)return;
    if(editing.source!==content){setError(t("presentationChanged"));return;}
    const next=writeArtifactDeck(content,editing.deck);
    if(next===null){setError(t("presentationInvalid"));return;}
    onChange(next);setEditing(null);setError("");toastSuccess(t("presentationApplied"));
  }
  const slides=editing?.deck.slides??[];
  return <details data-artifact-presentation className="min-w-0 rounded-xl border border-dtsc-border p-3" open={editing?true:undefined}>
    <summary className="cursor-pointer font-semibold">{t("presentation")}</summary>
    <p className="my-2 text-xs text-dtsc-muted">{t("presentationHelp")}</p>
    {!editing?<><Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={start}>{t(saved?"presentationEdit":"presentationCreate")}</Button>{saved?<div className="mt-2 grid gap-2 sm:grid-cols-2">{saved.deck.slides.map((slide,i)=><div key={i} className="min-w-0 rounded-lg border border-dtsc-border p-3 [overflow-wrap:anywhere]"><p className="text-xs text-dtsc-muted">{t("presentationSlide")} {i+1}</p><p className="font-semibold">{slide.title}</p>{slide.lines.map((line,j)=><p className="text-xs" key={j}>{line}</p>)}</div>)}</div>:null}</>:null}
    {editing?<div className="grid min-w-0 gap-3">{slides.map((slide,i)=><section key={i} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{t("presentationSlide")} {i+1}</h4><Button type="button" variant="outline" size="sm" disabled={readOnly||slides.length<=1} onClick={()=>update(slides.filter((_,j)=>i!==j))}>{t("presentationRemoveSlide")}</Button></div>
      <label className="grid gap-1 text-xs">{t("presentationTitle")} (80)<Input data-artifact-slide-title value={slide.title} maxLength={80} disabled={readOnly} onChange={e=>update(slides.map((s,j)=>i===j?{...s,title:e.target.value}:s))}/></label>
      {slide.lines.map((line,k)=><div key={k} className="flex min-w-0 flex-wrap items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs">{t("presentationLine")} {k+1} (100)<Input data-artifact-slide-line value={line} maxLength={100} disabled={readOnly} onChange={e=>update(slides.map((s,j)=>i===j?{...s,lines:s.lines.map((v,l)=>l===k?e.target.value:v)}:s))}/></label><Button type="button" variant="outline" size="sm" disabled={readOnly||slide.lines.length<=1} onClick={()=>update(slides.map((s,j)=>i===j?{...s,lines:s.lines.filter((_,l)=>l!==k)}:s))}>{t("presentationRemoveLine")}</Button></div>)}
      <Button type="button" variant="outline" size="sm" disabled={readOnly||slide.lines.length>=5} onClick={()=>update(slides.map((s,j)=>i===j?{...s,lines:[...s.lines,""]}:s))}>{t("presentationAddLine")}</Button>
      <div className="min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-3 [overflow-wrap:anywhere]"><p className="font-semibold">{slide.title}</p>{slide.lines.map((line,k)=><p key={k} className="text-xs">{line}</p>)}</div>
    </section>)}
    {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    <div data-responsive-actions className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={readOnly||slides.length>=20} onClick={()=>update([...slides,{title:"",lines:[""]}])}>{t("presentationAddSlide")}</Button><Button type="button" variant="outline" size="sm" onClick={()=>{setEditing(null);setError("");}}>{t("presentationCancel")}</Button><Button type="button" size="sm" disabled={readOnly} onClick={apply}>{t("presentationApply")}</Button></div>
    </div>:null}
  </details>;
}
