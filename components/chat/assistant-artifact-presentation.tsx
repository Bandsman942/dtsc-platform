"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Play } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { ARTIFACT_PRESENTATION_THEMES, readArtifactDeck,writeArtifactDeck,type ArtifactDeck } from "@/lib/ai/assistant-artifact-contract";
export function AssistantArtifactPresentation({content,title,locale,readOnly,onChange}:{content:string;title:string;locale:string;readOnly:boolean;onChange:(value:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const saved=readArtifactDeck(content);
  const [editing,setEditing]=useState<{source:string;deck:ArtifactDeck}|null>(null);
  const [error,setError]=useState("");
  const [slideshow, setSlideshow] = useState<{ deck: ArtifactDeck; index: number } | null>(null);
  function start(){setError("");setEditing({source:content,deck:saved?structuredClone(saved.deck):{slides:[{title:title.replace(/[\r\n\t]/g," ").slice(0,80),lines:[""]}]}});}
  function update(slides: ArtifactDeck["slides"]) {
    setEditing(current => current ? { ...current, deck: { ...current.deck, slides } } : null);
    setError("");
  }

  function moveSlide(from: number, to: number) {
    if (to < 0 || to >= slides.length) return;
    const reordered = [...slides];
    const [slide] = reordered.splice(from, 1);
    reordered.splice(to, 0, slide);
    update(reordered);
  }

  function moveSlideshow(step: number) {
    setSlideshow(current => current
      ? { ...current, index: Math.min(current.deck.slides.length - 1, Math.max(0, current.index + step)) }
      : null);
  }
  function apply(){
    if(!editing||readOnly)return;
    if(editing.source!==content){setError(t("presentationChanged"));toastError(t("presentationChanged"));return;}
    const next=writeArtifactDeck(content,editing.deck);
    if(next===null){setError(t("presentationInvalid"));toastError(t("presentationInvalid"));return;}
    onChange(next);setEditing(null);setError("");toastSuccess(t("presentationApplied"));
  }
  const slides=editing?.deck.slides??[];
  const activeSlide = slideshow?.deck.slides[slideshow.index];
  const slideTheme = ARTIFACT_PRESENTATION_THEMES[slideshow?.deck.theme ?? "classic"];
  const editingTheme = ARTIFACT_PRESENTATION_THEMES[editing?.deck.theme ?? "classic"];
  return <><details data-artifact-presentation className="min-w-0 rounded-xl border border-dtsc-border p-3">
    <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="presentation">{t("presentation")}</StudioSectionLabel></summary>
    <p className="my-2 text-xs text-dtsc-muted">{t("presentationHelp")}</p>
    {!editing?<><Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={start}>{t(saved?"presentationEdit":"presentationCreate")}</Button>{saved ? <Button type="button" variant="ghost" size="sm" className="ml-2 min-h-10 gap-1.5" onClick={() => setSlideshow({ deck: saved.deck, index: 0 })}><Play className="h-4 w-4" aria-hidden="true" />{t("presentationPlay")}</Button> : null}{saved?<div className="mt-2 grid gap-2 sm:grid-cols-2">{saved.deck.slides.map((slide,i)=><div key={i} className="min-w-0 rounded-lg border border-dtsc-border p-3 [overflow-wrap:anywhere]"><p className="text-xs text-dtsc-muted">{t("presentationSlide")} {i+1}</p><p className="font-semibold">{slide.title}</p>{slide.lines.map((line,j)=><p className="text-xs" key={j}>{line}</p>)}</div>)}</div>:null}</>:null}
    {editing?<div className="grid min-w-0 gap-3">
      <label className="grid max-w-xs gap-1 text-xs font-semibold">{t("presentationTheme")}
        <select
          className="min-h-11 rounded-lg border border-dtsc-border bg-dtsc-page px-2"
          value={editing.deck.theme ?? "classic"}
          disabled={readOnly}
          onChange={event => {
            const theme = event.target.value as NonNullable<ArtifactDeck["theme"]>;
            setEditing(current => current ? { ...current, deck: { ...current.deck, theme } } : null);
          }}
        >
          <option value="classic">{t("presentationThemeClassic")}</option>
          <option value="briefing">{t("presentationThemeBriefing")}</option>
          <option value="contrast">{t("presentationThemeContrast")}</option>
        </select>
      </label>
      <label className="grid min-w-0 gap-1 text-xs font-semibold">{t("presentationBranding")}<Input data-presentation-branding maxLength={80} value={editing.deck.branding??""} disabled={readOnly} onChange={e=>{setEditing(current=>current?{...current,deck:{...current.deck,branding:e.target.value||undefined}}:null);setError("");}}/><span className="font-normal text-dtsc-muted">{t("presentationBrandingHelp")}</span></label>
      {slides.map((slide,i)=><section key={i} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h4 className="font-semibold">{t("presentationSlide")} {i+1}</h4>
        <div className="flex min-w-0 flex-wrap gap-1">
          <Button type="button" variant="ghost" size="icon" aria-label={t("presentationMoveUp")} title={t("presentationMoveUp")} disabled={readOnly || i === 0} onClick={() => moveSlide(i, i - 1)}><ArrowUp aria-hidden="true" className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label={t("presentationMoveDown")} title={t("presentationMoveDown")} disabled={readOnly || i === slides.length - 1} onClick={() => moveSlide(i, i + 1)}><ArrowDown aria-hidden="true" className="h-4 w-4" /></Button>
          <Button type="button" variant="ghost" size="icon" aria-label={t("presentationDuplicate")} title={t("presentationDuplicate")} disabled={readOnly || slides.length >= 20} onClick={() => update([...slides.slice(0, i + 1), { ...slide, lines: [...slide.lines] }, ...slides.slice(i + 1)])}><Copy aria-hidden="true" className="h-4 w-4" /></Button>
          <Button type="button" variant="outline" size="sm" disabled={readOnly||slides.length<=1} onClick={()=>update(slides.filter((_,j)=>i!==j))}>{t("presentationRemoveSlide")}</Button>
        </div>
      </div>
      <label className="grid gap-1 text-xs">{t("presentationTitle")} (80)<Input data-artifact-slide-title value={slide.title} maxLength={80} disabled={readOnly} onChange={e=>update(slides.map((s,j)=>i===j?{...s,title:e.target.value}:s))}/></label>
      {slide.lines.map((line,k)=><div key={k} className="flex min-w-0 flex-wrap items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs">{t("presentationLine")} {k+1} (100)<Input data-artifact-slide-line value={line} maxLength={100} disabled={readOnly} onChange={e=>update(slides.map((s,j)=>i===j?{...s,lines:s.lines.map((v,l)=>l===k?e.target.value:v)}:s))}/></label><Button type="button" variant="outline" size="sm" disabled={readOnly||slide.lines.length<=1} onClick={()=>update(slides.map((s,j)=>i===j?{...s,lines:s.lines.filter((_,l)=>l!==k)}:s))}>{t("presentationRemoveLine")}</Button></div>)}
      <Button type="button" variant="outline" size="sm" disabled={readOnly||slide.lines.length>=5} onClick={()=>update(slides.map((s,j)=>i===j?{...s,lines:[...s.lines,""]}:s))}>{t("presentationAddLine")}</Button>
      <div data-slide-live-preview className="min-w-0 rounded-lg border border-dtsc-border p-4 [overflow-wrap:anywhere]" style={{backgroundColor:"#"+editingTheme.background,color:"#"+editingTheme.body}}><p className="text-xs font-semibold" style={{color:"#"+editingTheme.accent}}>{t("presentationSlide")} {i+1}</p><p className="mt-1 font-semibold" style={{color:"#"+editingTheme.title}}>{slide.title}</p>{slide.lines.map((line,k)=><p key={k} className="mt-1 text-xs">{line}</p>)}<p data-slide-branding-preview className="mt-3 border-t pt-2 text-xs font-semibold" style={{color:"#"+editingTheme.accent,borderColor:"#"+editingTheme.accent}}>{editing.deck.branding??"DTSC Platform"} · {i+1}/{slides.length}</p></div>
    </section>)}
    {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
    <div data-responsive-actions className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={readOnly||slides.length>=20} onClick={()=>update([...slides,{title:"",lines:[""]}])}>{t("presentationAddSlide")}</Button><Button type="button" variant="outline" size="sm" onClick={()=>{setEditing(null);setError("");}}>{t("presentationCancel")}</Button><Button type="button" size="sm" disabled={readOnly} onClick={apply}>{t("presentationApply")}</Button></div>
    </div>:null}
  </details>
    {slideshow && activeSlide ? <Dialog
      open
      title={t("presentationPlay")}
      onClose={() => setSlideshow(null)}
      presentation="editor"
      mobileFullscreen
      className="max-w-5xl"
      footer={<>
        <Button type="button" variant="outline" disabled={slideshow.index === 0} onClick={() => moveSlideshow(-1)}>{t("presentationPrevious")}</Button>
        <Button type="button" disabled={slideshow.index === slideshow.deck.slides.length - 1} onClick={() => moveSlideshow(1)}>{t("presentationNext")}</Button>
      </>}
    >
      <section
        data-artifact-slideshow
        aria-live="polite"
        className="m-3 min-w-0 rounded-xl border border-dtsc-border p-4 [overflow-wrap:anywhere] sm:m-5 sm:p-8"
        style={{ backgroundColor: "#" + slideTheme.background, color: "#" + slideTheme.body }}
      >
        <p className="text-sm font-semibold" style={{ color: "#" + slideTheme.accent }}>{t("presentationSlide")} {slideshow.index + 1} / {slideshow.deck.slides.length}</p>
        <h3 className="mt-2 text-2xl font-bold sm:text-4xl" style={{ color: "#" + slideTheme.title }}>{activeSlide.title}</h3>
        <div className="mt-4 space-y-2 text-base sm:text-xl">{activeSlide.lines.map((line, index) => <p key={index}>{line}</p>)}</div>
        <p data-slideshow-branding className="mt-6 border-t pt-2 text-sm font-semibold" style={{color:"#"+slideTheme.accent,borderColor:"#"+slideTheme.accent}}>{slideshow.deck.branding??"DTSC Platform"}</p>
      </section>
    </Dialog> : null}
  </>;
}
