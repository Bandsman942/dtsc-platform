"use client";

import {StudioSectionLabel,type StudioSectionKind} from "@/components/chat/assistant-studio-section-label";
import { CollaborationFormattedText } from "@/components/chat/collaboration-formatted-text";
import { AssistantEnterpriseRadar } from "@/components/chat/assistant-enterprise-radar";
import { AssistantActionPreview } from "@/components/chat/assistant-action-preview";
import { AssistantVisualDocument } from "@/components/chat/assistant-visual-document";
import { AssistantRichDocument } from "@/components/chat/assistant-rich-document";
import { AssistantArtifactRecovery } from "@/components/chat/assistant-artifact-recovery";
import { AssistantArtifactSharePanel } from "@/components/chat/assistant-artifact-share-panel";
import { AssistantArtifactPresentation } from "@/components/chat/assistant-artifact-presentation";
import { AssistantArtifactForms } from "@/components/chat/assistant-artifact-forms";
import { exportArtifactFormAnswers, locateArtifactForms } from "@/lib/ai/assistant-artifact-form";
import { AssistantArtifactWidgets } from "@/components/chat/assistant-artifact-widgets";
import { AssistantArtifactTables } from "@/components/chat/assistant-artifact-tables";
import { AssistantArtifactWorkbook } from "@/components/chat/assistant-artifact-workbook";
import { exportArtifactWorkbookCsv } from "@/lib/ai/assistant-artifact-workbook-csv";
import { splitAssistantResponse } from "@/lib/ai/assistant-rich-response";
import { AssistantPrivateResearchPanel } from "@/components/chat/assistant-private-research-panel";
import { AssistantResearchPanel } from "@/components/chat/assistant-research-panel";
import { formatArtifactSelection } from "@/lib/ai/assistant-artifact-format";
import { FilePenLine, Bold, Italic, Heading2, List, Code2, Eye } from "lucide-react";
import { Undo2, Redo2 } from "lucide-react";
import { flushSync } from "react-dom";
import { resetDraftHistory, changeDraftHistory, moveDraftHistory } from "@/lib/ai/assistant-draft-history";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { confirmSensitiveAction } from "@/lib/client-confirmation";
import { toastError, toastSuccess } from "@/lib/client-toast";
import { translate } from "@/lib/i18n";
import { ARTIFACT_CONTENT_LIMIT, ARTIFACT_PRESENTATION_THEMES, ARTIFACT_VERSION_LIMIT, ASSISTANT_ARTIFACT_ENDPOINT, artifactExport, artifactGraphicSvg, type ArtifactGraphic, artifactTableCsv, artifactDocxEntries, artifactPptxEntries, artifactXlsxEntries, readArtifactDeck, readArtifactWorkbook, assertArtifactXmlText, type ArtifactScope, type ArtifactSnapshot } from "@/lib/ai/assistant-artifact-contract";

export function AssistantArtifactOpen({ locale, onOpen }: { locale: string; onOpen: () => void }) {
  const label = translate(locale, "assistantArtifact.open");
  return <button type="button" data-assistant-artifact-open aria-label={label} title={label} onClick={onOpen} className="inline-flex min-h-10 items-center gap-1 rounded-md px-2 text-xs font-semibold text-dtsc-muted hover:bg-dtsc-soft focus-visible:outline focus-visible:outline-2"><FilePenLine aria-hidden="true" className="h-4 w-4" /><span>{label}</span></button>;
}

export function AssistantArtifactStudio({ scope, messageId, locale, onClose, initialDocument, initialAction }: {
  scope: ArtifactScope; messageId: string; locale: string; onClose: () => void;
  /** Lot 9 4/5: a document the agent produced, put in the editor to be saved as a version. */
  initialDocument?: { title: string; content: string } | null;
  /** Lot 9 4/5: an action draft the agent prepared, put in the action form to be checked and approved. */
  initialAction?: { toolCode: string; arguments: Record<string, unknown> } | null;
}) {
  const t = useCallback((key: string) => translate(locale, "assistantArtifact." + key), [locale]);
  const [snapshot, setSnapshot] = useState<ArtifactSnapshot | null>(null);
  const [title, setTitle] = useState("");
  const [draft, setDraft] = useState(()=>resetDraftHistory(""));
  const content = draft.present;
  const setContent = useCallback((change: string | ((current:string)=>string))=>setDraft(current=>changeDraftHistory(current,change)),[]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [editorMode,setEditorMode]=useState<"rich"|"source"|"blocks">("rich");
  const visualMode=editorMode!=="source";
  const [previewOpen,setPreviewOpen]=useState(false);
  const editorRef=useRef<HTMLTextAreaElement>(null);
  const studioRef = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const requestRef = useRef<AbortController | null>(null);
  const initialDocumentRef = useRef(initialDocument || null);
  const dirty = snapshot !== null && (title !== (snapshot.selected?.title ?? t("defaultTitle")) || content !== (snapshot.selected?.content ?? snapshot.original));
  const latest = !!snapshot && (snapshot.selected?.revision ?? 0) === snapshot.latestRevision;
  const canSave = !!snapshot?.canEdit && latest && snapshot.latestRevision < ARTIFACT_VERSION_LIMIT && !!title.trim() && !!content.trim() && (dirty || !snapshot.selected);

  const load = useCallback(async (revision?: number, restoreFrom?: NonNullable<ArtifactSnapshot["selected"]>) => {
    if (busyRef.current) return;
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true); setError("");
    try {
      const query = new URLSearchParams({ scope, messageId });
      if (revision) query.set("revision", String(revision));
      const response = await fetch(ASSISTANT_ARTIFACT_ENDPOINT + "&" + query, { cache: "no-store", signal: controller.signal });
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) { setError(t(body?.error === "CONTENT_TOO_LARGE" ? "large" : "loadError")); return; }
      const data = body as ArtifactSnapshot;
      setSnapshot(data);
      if (restoreFrom && data.canEdit && data.latestRevision < ARTIFACT_VERSION_LIMIT) {
        setTitle(restoreFrom.title);
        setDraft(resetDraftHistory(restoreFrom.content));
        toastSuccess(t("restoreDraftApplied"));
      } else if (initialDocumentRef.current && data.canEdit && (data.selected?.revision ?? 0) === data.latestRevision && data.latestRevision < ARTIFACT_VERSION_LIMIT) {
        // The agent's document fills the editor once; saving it makes a new version of the answer.
        const initial = initialDocumentRef.current;
        initialDocumentRef.current = null;
        setTitle(initial.title.slice(0, 160));
        setDraft(resetDraftHistory(initial.content.slice(0, ARTIFACT_CONTENT_LIMIT)));
      } else {
        setTitle(data.selected?.title ?? t("defaultTitle"));
        setDraft(resetDraftHistory(data.selected?.content ?? data.original));
        if (restoreFrom) toastError(t("restoreDraftUnavailable"));
      }
    } catch { if (!controller.signal.aborted) setError(t("loadError")); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [scope, messageId, t]);

  useEffect(() => {
    void load();
    return () => requestRef.current?.abort();
  }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!snapshot || !canSave || loading || busyRef.current) return;
    busyRef.current = true; setSaving(true); setError("");
    try {
      const response = await fetch(ASSISTANT_ARTIFACT_ENDPOINT, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scope, messageId, expectedRevision: snapshot.latestRevision, title, content }),
      });
      const body = await response.json();
      if (!response.ok || !body?.version) {
        const detail = t(body?.error === "REVISION_CONFLICT" ? "conflict" : "saveError");
        setError(detail); toastError(detail); return;
      }
      const version = body.version as NonNullable<ArtifactSnapshot["selected"]>;
      const { id, revision, title: savedTitle, createdAt } = version;
      setSnapshot({ ...snapshot, latestRevision: revision, baseFingerprint:body.baseFingerprint, selected: version, versions: [{ id, revision, title: savedTitle, createdAt }, ...snapshot.versions] });
      setTitle(savedTitle); setDraft(resetDraftHistory(version.content)); toastSuccess(t("saved"));
    } catch { setError(t("saveError")); toastError(t("saveError")); }
    finally { busyRef.current = false; setSaving(false); }
  }
  async function mayDiscard() { return !dirty || (await confirmSensitiveAction({ title: t("unsaved"), description: t("closeWarning"), confirmLabel: t("close"), tone: "warning" })).confirmed; }
  async function close() { if (!saving && await mayDiscard()) onClose(); }
  const exportTables = useMemo(() => snapshot?.selected ? splitAssistantResponse(snapshot.selected.content).flatMap(part => part.kind === "widget" && part.widget.kind === "table" ? [part.widget] : []) : [], [snapshot?.selected]);
  const exportGraphics=useMemo(()=>snapshot?.selected?splitAssistantResponse(snapshot.selected.content).flatMap(part=>part.kind==="widget"&&(part.widget.kind==="bar"||part.widget.kind==="flow")?[part.widget]:[]):[],[snapshot?.selected]);
  function formatSelection(before:string,after:string){
    const node=editorRef.current;
    if(!node||!snapshot?.canEdit||!latest||loading||saving)return;
    const next = formatArtifactSelection(content, node.selectionStart, node.selectionEnd, before, after, ARTIFACT_CONTENT_LIMIT);
    if (!next) return;
    // Commit before restoring the caret. A deferred animation frame can overwrite a newer selection or edit.
    flushSync(()=>setContent(next.content));
    if(editorRef.current===node&&node.isConnected){node.focus();node.setSelectionRange(next.selectionStart,next.selectionEnd);}
  }
  async function exportPdf(){
    const saved=snapshot?.selected;if(!saved)return;
    try{
      const {renderArtifactPdfBytes}=await import("@/lib/reporting/professional-pdf-v2");
      const bytes=renderArtifactPdfBytes(saved);
      const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
      const url=URL.createObjectURL(new Blob([buffer],{type:"application/pdf"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download=artifactExport(saved,"txt").filename.replace(/\.txt$/,".pdf");anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{toastError(t("exportPdfError"));}
  }
  async function exportPresentationPdf() {
    const saved = snapshot?.selected;
    const presentation = saved ? readArtifactDeck(saved.content) : null;
    if (!saved || !presentation) return;
    try {
      const { renderArtifactPresentationPdfBytes } = await import("@/lib/reporting/professional-pdf-v2");
      const theme = ARTIFACT_PRESENTATION_THEMES[presentation.deck.theme ?? "classic"];
      const bytes = renderArtifactPresentationPdfBytes(presentation.deck.slides, saved.revision, theme);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/pdf" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = artifactExport(saved, "txt").filename.replace(/\.txt$/, "-slides.pdf");
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toastError(t("exportPdfError"));
    }
  }

  async function exportPresentation(){
    const saved=snapshot?.selected;if(!saved)return;
    try{
      const {zipStore}=await import("@/lib/reporting/professional-export");
      const bytes=zipStore(artifactPptxEntries(saved));
      const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength) as ArrayBuffer;
      const url=URL.createObjectURL(new Blob([buffer],{type:"application/vnd.openxmlformats-officedocument.presentationml.presentation"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download=artifactExport(saved,"txt").filename.replace(/\.txt$/,".pptx");anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{toastError(t("exportError"));}
  }
  async function exportWord() {
    if (!snapshot?.selected) return;
    try {
      const { zipStore } = await import("@/lib/reporting/professional-export");
      const saved = snapshot.selected;
      const bytes = zipStore(artifactDocxEntries(saved));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([buffer], { type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document" }));
      const anchor=document.createElement("a");anchor.href=url;anchor.download=artifactExport(saved,"txt").filename.replace(/\.txt$/, ".docx");anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch { toastError(t("exportError")); }
  }
  async function exportWorkbook() {
    const saved = snapshot?.selected;
    if (!saved) return;
    try {
      const { zipStore } = await import("@/lib/reporting/professional-export");
      const bytes = zipStore(artifactXlsxEntries(saved));
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = artifactExport(saved, "txt").filename.replace(/\.txt$/, ".xlsx");
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toastError(t("exportError"));
    }
  }
  function exportWorkbookCsv(index: number) {
    const saved = snapshot?.selected;
    const sheet = saved && readArtifactWorkbook(saved.content)?.workbook.sheets[index];
    if (!saved || !sheet) return;
    const csv = exportArtifactWorkbookCsv(sheet);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = artifactExport(saved, "txt").filename.replace(/\.txt$/, "-sheet-" + (index + 1) + ".csv");
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportTable(index:number) {
    const saved=snapshot?.selected,table=exportTables[index];if(!saved||!table)return;
    try {
      const { downloadProfessionalXlsx } = await import("@/lib/reporting/professional-export");
      for(const value of [saved.title,table.title,table.context,...table.headers,...table.rows.flat()])assertArtifactXmlText(value);
      downloadProfessionalXlsx({title:table.title,subtitle:table.context,filenameBase:artifactExport(saved,"txt").filename.replace(/\.txt$/, "")+"-table-"+(index+1),generatedLabel:saved.createdAt,kpis:[],chart:[],columns:table.headers.map((label,i)=>({key:"c"+i,label})),rows:table.rows.map(row=>Object.fromEntries(row.map((value,i)=>["c"+i,value]))),insights:[]});
    } catch { toastError(t("exportError")); }
  }
  function exportCsv(index:number) {
    const saved=snapshot?.selected,table=exportTables[index];if(!saved||!table)return;
    try{
      const csv=artifactTableCsv(table.headers,table.rows);
      const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
      const anchor=document.createElement("a");anchor.href=url;anchor.download=artifactExport(saved,"txt").filename.replace(/\.txt$/,"")+"-table-"+(index+1)+".csv";anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{toastError(t("exportCsvError"));}
  }
  async function exportGraphic(widget:ArtifactGraphic,index:number,format:"svg"|"png"){
    const saved=snapshot?.selected;if(!saved)return;
    let sourceUrl="";
    try{
      const graphic=artifactGraphicSvg(saved,widget);
      const svg=new Blob([graphic.text],{type:"image/svg+xml;charset=utf-8"});
      let blob:Blob=svg;
      if(format==="png"){
        sourceUrl=URL.createObjectURL(svg);
        const image=new Image();image.src=sourceUrl;await image.decode();
        const canvas=document.createElement("canvas");canvas.width=graphic.width;canvas.height=graphic.height;
        const ctx=canvas.getContext("2d");if(!ctx)throw Error("CANVAS_UNAVAILABLE");
        ctx.drawImage(image,0,0);
        blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error("PNG_UNAVAILABLE")),"image/png"));
      }
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");anchor.href=url;anchor.download=artifactExport(saved,"txt").filename.replace(/\.txt$/,"")+"-graphic-"+(index+1)+"."+format;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch{toastError(t("exportError"));}finally{if(sourceUrl)URL.revokeObjectURL(sourceUrl);}
  }
  function exportSaved(format: "md" | "txt" | "json" | "html" | "forms") {
    if (!snapshot?.selected) return;
    let file: ReturnType<typeof artifactExport>;
    try {
      if (format === "forms") {
        const json = artifactExport(snapshot.selected, "json");
        file = { ...json, filename: json.filename.replace(/\.json$/, "-forms.json"), text: exportArtifactFormAnswers(snapshot.selected) };
      } else {
        file = artifactExport(snapshot.selected, format);
      }
    } catch { toastError(t("exportError")); return; }
    const url = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = file.filename; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hasSavedForms = useMemo(() => Boolean(snapshot?.selected && locateArtifactForms(snapshot.selected.content).length), [snapshot?.selected]);
  const hasTables = useMemo(() => splitAssistantResponse(content).some(part => part.kind === "widget" && part.widget.kind === "table"), [content]);
  const showWorkbook = useMemo(() => Boolean(snapshot?.canEdit && latest || readArtifactWorkbook(content)), [content, latest, snapshot?.canEdit]);
  const savedWorkbook = useMemo(() => snapshot?.selected ? readArtifactWorkbook(snapshot.selected.content)?.workbook : undefined, [snapshot?.selected]);
  const sections: {id:StudioSectionKind;label:string;visible:boolean}[] = [
    { id: "document", label: "studioDocument", visible: true },
    { id: "versions", label: "versions", visible: true },
    { id: "presentation", label: "studioPresentation", visible: true },
    { id: "tables", label: "studioTables", visible: hasTables },
    { id: "workbook", label: "studioWorkbook", visible: showWorkbook },
    { id: "widgets", label: "studioVisuals", visible: true },
    { id: "forms", label: "studioForms", visible: true },
    { id: "research", label: "researchTitle", visible: Boolean(snapshot?.canEdit && latest) },
    { id: "evidence", label: "evidenceTitle", visible: true },
    { id: "exports", label: "export", visible: Boolean(snapshot?.selected) },
  ];
  function goToSection(id: string) {
    const target = studioRef.current?.querySelector<HTMLElement>(`[data-studio-section="${id}"]`);
    if (!target) return;
    target.scrollIntoView({ block: "start", behavior: "auto" });
    target.focus({ preventScroll: true });
  }
  // Lot 9 4/5: a draft prepared by the agent opens where the person checks and approves it.
  const draftShownRef = useRef(false);
  useEffect(() => {
    if (!initialAction || draftShownRef.current || !snapshot?.canEdit || !latest) return;
    draftShownRef.current = true;
    requestAnimationFrame(() => goToSection("research"));
  });

  return <Dialog open title={t("studioTitle")} description={t("description")} onClose={() => void close()} presentation="panel" mobileFullscreen className="max-w-5xl">
    <div ref={studioRef} data-assistant-artifact-studio className="min-w-0 max-w-full space-y-3 px-3 pb-4 text-sm sm:px-5">
      {snapshot ? <nav aria-label={t("studioNavigation")} data-horizontal-rail data-no-group-swipe className="sticky top-0 z-20 -mx-3 flex max-w-[calc(100%+1.5rem)] gap-1 overflow-x-auto border-b border-dtsc-border bg-dtsc-surface px-3 py-2 sm:-mx-5 sm:max-w-[calc(100%+2.5rem)] sm:px-5">
        {sections.filter(section => section.visible).map(({ id, label }) => <Button key={id} type="button" variant="ghost" size="sm" data-studio-nav={id} className="min-h-10 shrink-0 gap-1.5 whitespace-nowrap" onClick={() => goToSection(id)}><StudioSectionLabel kind={id} compact>{t(label)}</StudioSectionLabel></Button>)}
      </nav> : null}
      <p className="min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page px-2 py-1.5 text-xs text-dtsc-muted"><StudioSectionLabel kind="evidence" compact>{t("private")} {t("format")}</StudioSectionLabel></p>
      {loading ? <p role="status">{t("loading")}</p> : null}
      {error ? <div role="alert" className="rounded-lg border border-dtsc-border p-3 text-dtsc-ink">{error}<Button type="button" variant="outline" size="sm" className="mt-2 min-h-10" disabled={loading || saving} onClick={() => { void mayDiscard().then(ok => { if (ok) void load(); }); }}>{t("retry")}</Button></div> : null}
      {snapshot ? <form onSubmit={save} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <div data-studio-section="versions" tabIndex={-1} data-responsive-actions className="flex min-w-0 scroll-mt-16 flex-wrap items-end gap-2">
          <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">{t("versions")}
            <select aria-label={t("versions")} value={snapshot.selected?.revision ?? 0} disabled={loading || saving} onChange={event => { const revision = Number(event.target.value) || undefined; void mayDiscard().then(ok => { if (ok) void load(revision); }); }} className="min-h-11 min-w-0 max-w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2">
              {!snapshot.versions.length ? <option value={0}>{t("source")}</option> : snapshot.versions.map(v => <option key={v.id} value={v.revision}>{t("version")} {v.revision}{v.revision === snapshot.latestRevision ? " · " + t("latest") : ""}</option>)}
            </select>
          </label>
          <Button type="button" variant="outline" size="sm" disabled={loading || saving} onClick={() => { void mayDiscard().then(ok => { if (ok) void load(); }); }}>{t("reload")}</Button>
          {!latest && snapshot.canEdit && snapshot.selected && snapshot.latestRevision < ARTIFACT_VERSION_LIMIT ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading || saving}
              onClick={() => { if (snapshot.selected) void load(undefined, snapshot.selected); }}
            >
              {t("restoreDraft")}
            </Button>
          ) : null}
        </div>
        {!latest ? <p className="text-xs text-dtsc-muted">{t("viewOlder")}</p> : !snapshot.canEdit ? <p className="text-xs text-dtsc-muted">{t("readOnly")}</p> : null}
        <div data-studio-section="document" tabIndex={-1} className="grid min-w-0 scroll-mt-16 grid-cols-[minmax(0,1fr)] gap-2">
        <label className="grid min-w-0 gap-1 font-semibold">{t("documentTitle")}<Input data-artifact-title value={title} onChange={event => setTitle(event.target.value)} required maxLength={160} readOnly={!snapshot.canEdit || !latest || saving || loading} /></label>
        <AssistantArtifactRecovery key={scope+":"+messageId+":"+snapshot.latestRevision+":"+String(latest)} scope={scope} messageId={messageId} baseRevision={snapshot.latestRevision} baseFingerprint={snapshot.baseFingerprint} title={title} content={content} dirty={dirty} disabled={!snapshot.canEdit||!latest||saving||loading} locale={locale} onRestore={value=>{setTitle(value.title);setDraft(resetDraftHistory(value.content));}}/>
        <div data-artifact-editor-mode className="flex flex-wrap gap-1" role="group" aria-label={translate(locale,"aiHarness.editorMode")}>{(["rich","source","blocks"] as const).map(mode=><Button key={mode} type="button" variant={editorMode===mode?"default":"outline"} size="sm" aria-pressed={editorMode===mode} onClick={()=>setEditorMode(mode)}>{translate(locale,"aiHarness."+({rich:"editorRich",source:"editorSource",blocks:"editorBlocks"} as const)[mode])}</Button>)}</div>
        {editorMode==="source"?<div data-artifact-format-toolbar data-no-group-swipe className="flex min-w-0 flex-wrap items-center gap-1 rounded-lg border border-dtsc-border bg-dtsc-surface p-1" role="group" aria-label={t("formatToolbar")}>
          {(["undo","redo"] as const).map(direction=>{const Icon=direction==="undo"?Undo2:Redo2;const label=locale==="en"?(direction==="undo"?"Undo":"Redo"):(direction==="undo"?"Annuler":"Rétablir");return <Button key={direction} type="button" size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label={label} title={label} disabled={!snapshot.canEdit||!latest||saving||loading||!(direction==="undo"?draft.past.length:draft.future.length)} onClick={()=>setDraft(current=>moveDraftHistory(current,direction))}><Icon className="h-4 w-4" aria-hidden="true"/></Button>;})}
          {([["formatBold","**","**",Bold],["formatItalic","*","*",Italic],["formatHeading","\n## ","\n",Heading2],["formatList","\n- ","",List],["formatCode","\n\x60\x60\x60\n","\n\x60\x60\x60\n",Code2]] as const).map(([key,before,after,Icon])=><Button key={key} type="button" size="icon" variant="ghost" className="h-11 w-11 min-h-11 min-w-11 shrink-0" aria-label={t(key)} title={t(key)} disabled={visualMode||!snapshot.canEdit||!latest||saving||loading} onMouseDown={event=>event.preventDefault()} onClick={()=>formatSelection(before,after)}><Icon className={"h-4 w-4 "+({formatCode:"text-dtsc-muted",formatBold:"text-blue-700 dark:text-blue-300",formatItalic:"text-violet-700 dark:text-violet-300",formatHeading:"text-orange-700 dark:text-orange-300",formatList:"text-teal-700 dark:text-teal-300"}[key])} aria-hidden="true"/></Button>)}
          <Button type="button" size="sm" variant="outline" className="min-h-11 max-w-full gap-1.5" aria-pressed={previewOpen} onClick={()=>setPreviewOpen(value=>!value)}><Eye className="h-4 w-4 text-dtsc-blue" aria-hidden="true"/>{t("preview")}</Button>
        </div>:null}
        {editorMode==="blocks"?<AssistantVisualDocument content={content} onChange={setContent} readOnly={!snapshot.canEdit||!latest||saving||loading} locale={locale}/>:null}
        {editorMode==="rich"?<AssistantRichDocument key={scope+":"+messageId+":"+(snapshot.selected?.revision??0)} content={content} onChange={setContent} readOnly={!snapshot.canEdit||!latest||saving||loading} locale={locale} limit={ARTIFACT_CONTENT_LIMIT}/>:null}
        <label className={visualMode?"hidden":"grid min-w-0 gap-1 font-semibold"}>{t("content")}<textarea ref={editorRef} data-artifact-content value={content} disabled={visualMode} onChange={event => setContent(event.target.value)} required maxLength={ARTIFACT_CONTENT_LIMIT} readOnly={!snapshot.canEdit || !latest || saving || loading} rows={14} className="min-h-52 w-full min-w-0 resize-y rounded-xl border border-dtsc-border bg-dtsc-page p-3 text-sm font-normal text-dtsc-ink focus-visible:outline focus-visible:outline-2" /></label>
        {previewOpen&&editorMode==="source"?<section data-artifact-preview className="min-w-0 max-h-[36dvh] overflow-y-auto rounded-xl border border-dtsc-border bg-dtsc-surface p-3 [overflow-wrap:anywhere]"><h3 className="mb-2 font-semibold">{t("preview")}</h3><CollaborationFormattedText content={content}/></section>:null}
        </div>
        <div data-studio-section="presentation" tabIndex={-1} className="min-w-0 scroll-mt-16"><AssistantArtifactPresentation content={content} title={title} locale={locale} readOnly={!snapshot.canEdit||!latest||loading||saving} onChange={setContent}/></div>
        <div data-studio-section="tables" tabIndex={-1} className="min-w-0 scroll-mt-16"><AssistantArtifactTables content={content} locale={locale} readOnly={!snapshot.canEdit||!latest||loading||saving} onChange={setContent}/></div>
        {showWorkbook ? (
          <div data-studio-section="workbook" tabIndex={-1} className="min-w-0 scroll-mt-16">
            <AssistantArtifactWorkbook
              key={snapshot.selected?.id ?? messageId}
              content={content}
              locale={locale}
              readOnly={!snapshot.canEdit || !latest || loading || saving}
              onChange={setContent}
            />
          </div>
        ) : null}
        <div data-studio-section="widgets" tabIndex={-1} className="min-w-0 scroll-mt-16"><AssistantArtifactWidgets content={content} locale={locale} readOnly={!snapshot.canEdit||!latest||loading||saving} onChange={setContent}/></div>
        <div data-studio-section="forms" tabIndex={-1} className="min-w-0 scroll-mt-16"><AssistantArtifactForms content={content} locale={locale} readOnly={!snapshot.canEdit||!latest||loading||saving} onChange={setContent}/></div>
        <div data-responsive-actions className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <span role="status" className="text-xs text-dtsc-muted">{content.length.toLocaleString(locale === "en" ? "en" : "fr")} / {ARTIFACT_CONTENT_LIMIT.toLocaleString(locale === "en" ? "en" : "fr")}{dirty ? " · " + t("unsaved") : ""}</span>
          <Button type="submit" disabled={!canSave || loading || saving}>{t(saving ? "saving" : "save")}</Button>
        </div>
        {snapshot.latestRevision >= ARTIFACT_VERSION_LIMIT ? <p className="text-xs text-dtsc-muted">{t("versionLimit")}</p> : null}
        {snapshot.selected ? <div data-studio-section="exports" tabIndex={-1} className="min-w-0 scroll-mt-16 space-y-2 border-t border-dtsc-border pt-3">
          <p className="font-semibold"><StudioSectionLabel kind="exports">{t("export")} · {t("version")} {snapshot.selected.revision}</StudioSectionLabel></p>
          <div data-no-group-swipe className="flex min-w-0 flex-wrap gap-1.5">{(["md", "txt", "json", "html"] as const).map((format, index) => <Button key={format} type="button" variant="outline" size="sm" disabled={loading || saving} onClick={() => exportSaved(format)}>{t(["exportMarkdown", "exportText", "exportJson", "exportHtml"][index])}</Button>)}<Button type="button" variant="outline" size="sm" disabled={loading || saving} onClick={()=>void exportWord()}>{t("exportWord")}</Button><Button type="button" variant="outline" size="sm" disabled={loading||saving} onClick={()=>void exportPdf()}>{t("exportPdf")}</Button>{readArtifactDeck(snapshot.selected.content)?<><Button type="button" variant="outline" size="sm" disabled={loading||saving} onClick={()=>void exportPresentation()}>{t("exportPptx")}</Button><Button type="button" variant="outline" size="sm" disabled={loading||saving} onClick={()=>void exportPresentationPdf()}>{t("exportSlidesPdf")}</Button></>:null}</div>
          {hasSavedForms ? <Button type="button" variant="outline" size="sm" disabled={loading || saving} onClick={() => exportSaved("forms")}>{t("exportFormAnswers")}</Button> : null}
          {savedWorkbook ? (
            <div data-responsive-actions className="flex min-w-0 flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" disabled={loading || saving} onClick={() => void exportWorkbook()}>{t("exportWorkbook")}</Button>
              {savedWorkbook.sheets.map((sheet, index) => (
                <Button key={sheet.name} type="button" variant="outline" size="sm" className="h-auto min-h-9 whitespace-normal break-words" disabled={loading || saving} onClick={() => exportWorkbookCsv(index)}>{t("workbookExportCsv")} · {sheet.name}</Button>
              ))}
            </div>
          ) : null}
          <p className="text-xs text-dtsc-muted">{t("exportWordHelp")}</p>
          {exportGraphics.length?<div className="grid min-w-0 gap-2"><p className="text-xs font-semibold">{t("exportGraphics")}</p>{exportGraphics.map((graphic,index)=><div key={index} className="flex min-w-0 flex-wrap gap-2">{(["svg","png"] as const).map(format=><Button key={format} type="button" variant="outline" className="h-auto min-h-10 whitespace-normal break-words" disabled={loading||saving} onClick={()=>void exportGraphic(graphic,index,format)}>{format.toUpperCase()} (.{format}) · {index+1}. {graphic.title}</Button>)}</div>)}</div>:null}
          {exportTables.length ? <div className="grid min-w-0 gap-2"><p className="text-xs font-semibold">{t("exportTables")}</p><p className="text-xs text-dtsc-muted">{t("exportCsvHelp")}</p>{exportTables.map((table,index)=><div key={index} className="flex min-w-0 flex-wrap gap-2"><Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal break-words" disabled={loading||saving} onClick={()=>void exportTable(index)}>{t("exportExcel")} · {index+1}. {table.title}</Button><Button type="button" variant="outline" className="h-auto min-h-10 whitespace-normal break-words" disabled={loading||saving} onClick={()=>exportCsv(index)}>{t("exportCsv")} · {index+1}. {table.title}</Button></div>)}</div>:null}
        </div> : <p className="text-xs text-dtsc-muted">{t("empty")}</p>}
      </form> : null}
      {snapshot?.selected&&snapshot.canEdit?<AssistantArtifactSharePanel key={snapshot.selected.id} scope={scope} messageId={messageId} version={snapshot.selected} locale={locale} disabled={loading||saving}/>:null}
      {snapshot && snapshot.canEdit && latest ? <div data-studio-section="research" tabIndex={-1} className="min-w-0 scroll-mt-16 space-y-2">{scope==="enterprise"?<><AssistantPrivateResearchPanel key={messageId} messageId={messageId} locale={locale} disabled={loading||saving}/><AssistantActionPreview key={"action:"+messageId} messageId={messageId} locale={locale} disabled={loading||saving} initial={initialAction || null}/><AssistantEnterpriseRadar key={"radar:"+messageId} locale={locale} disabled={loading||saving}/></>:null}<AssistantResearchPanel scope={scope} messageId={messageId} locale={locale} disabled={loading || saving} onAppend={report => { setContent(current => current.length + report.length + 2 <= ARTIFACT_CONTENT_LIMIT ? current + "\n\n" + report : current); }} remaining={Math.max(0, ARTIFACT_CONTENT_LIMIT - content.length - 2)} /></div> : null}
      {snapshot ? <details data-studio-section="evidence" tabIndex={-1} data-artifact-evidence className="min-w-0 scroll-mt-16 rounded-lg border border-dtsc-border p-3">
        <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold"><StudioSectionLabel kind="evidence">{t("evidenceTitle")}</StudioSectionLabel></summary>
        <p className="mt-2 text-xs text-dtsc-muted">{t("evidenceHelp")}</p>
        <p className="mt-2 text-xs text-dtsc-muted">{t("evidenceChecked")} {new Date(snapshot.evidence.checkedAt).toLocaleString(locale === "en" ? "en" : "fr")}</p>
        {!snapshot.evidence.sources.length ? <p className="mt-2 text-sm">{t("evidenceEmpty")}</p> : <ul className="mt-2 space-y-2">{snapshot.evidence.sources.map((item,index) => <li key={index} className="min-w-0 rounded-lg bg-dtsc-page p-2 text-sm [overflow-wrap:anywhere]"><p className="font-semibold">{item.title}</p><p className="text-xs text-dtsc-muted">{t("version")} {item.sourceVersion}{item.pageNumber !== null ? " · " + t("evidencePage") + " " + item.pageNumber : ""}{item.section ? " · " + item.section : ""}</p><p className="text-xs">{t(item.status === "current" ? "evidenceCurrent" : "evidenceChanged")}</p>{item.indexedAt ? <p className="text-xs text-dtsc-muted">{t("evidenceIndexed")} {new Date(item.indexedAt).toLocaleString(locale === "en" ? "en" : "fr")}</p> : null}</li>)}</ul>}
        {snapshot.evidence.unavailableCount > 0 ? <p role="status" className="mt-2 text-xs text-dtsc-muted">{t("evidenceUnavailable")} ({snapshot.evidence.unavailableCount})</p> : null}
      </details> : null}
    </div>
  </Dialog>;
}
