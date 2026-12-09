"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {translate} from "@/lib/i18n";
import {toastError,toastSuccess} from "@/lib/client-toast";
import {ARTIFACT_FORM_KINDS,artifactFormSchema,artifactFormComplete,locateArtifactForms,writeArtifactForm,type ArtifactForm,type ArtifactFormField} from "@/lib/ai/assistant-artifact-form";
type Located=ReturnType<typeof locateArtifactForms>[number];
type Edit={source:string;original:Located|null;form:ArtifactForm};
const emptyField=(id:string):ArtifactFormField=>({id,label:"",kind:"text",required:false,options:[],answer:""});
export function AssistantArtifactForms({content,locale,readOnly,onChange}:{content:string;locale:string;readOnly:boolean;onChange:(value:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const forms=useMemo(()=>locateArtifactForms(content),[content]);
  const [editing,setEditing]=useState<Edit|null>(null),[mode,setMode]=useState<"design"|"fill">("design"),[error,setError]=useState("");
  function start(original:Located|null){if(readOnly)return;setEditing({source:content,original,form:original?structuredClone(original.form):{title:"",description:"",fields:[emptyField("f1")]}});setMode(original?"fill":"design");setError("");}
  function update(form:ArtifactForm){setEditing(current=>current?{...current,form}:null);setError("");}
  const form=editing?.form;
  const valid=Boolean(form&&artifactFormSchema.safeParse(form).success);
  const designValid=Boolean(form&&artifactFormSchema.safeParse({...form,fields:form.fields.map(field=>({...field,answer:""}))}).success);
  function apply(){
    if(!editing||!form||readOnly||!valid)return;
    if(editing.source!==content){setError(t("tableChanged"));toastError(t("tableChanged"));return;}
    const result = writeArtifactForm(content, editing.original, form);
    if(result===null){setError(t("formInvalid"));toastError(t("formInvalid"));return;}
    onChange(result);setEditing(null);setError("");toastSuccess(t("tableApplied"));
  }
  function changeField(id:string,patch:Partial<ArtifactFormField>){if(form)update({...form,fields:form.fields.map(f=>f.id===id?{...f,...patch}:f)});}
  function addField(){if(!form||form.fields.length>=12)return;let id=1;while(form.fields.some(f=>f.id==="f"+id))id++;update({...form,fields:[...form.fields,emptyField("f"+id)]});}
  const selectClass="min-h-10 w-full rounded-lg border border-dtsc-border bg-dtsc-page px-2 text-sm";
  return <details data-artifact-form-editor className="min-w-0 space-y-2 rounded-xl border border-dtsc-border p-3">
    <summary className="min-h-11 cursor-pointer py-1 text-sm font-semibold focus-visible:outline focus-visible:outline-2"><StudioSectionLabel kind="forms">{t("formEditor")}</StudioSectionLabel></summary>
    <p className="text-xs text-dtsc-muted">{t("formHelp")}</p>
    {!editing?<div className="space-y-2"><Button type="button" size="sm" variant="outline" disabled={readOnly||forms.length>=4} onClick={()=>start(null)}>{t("formCreate")}</Button>{forms.map(item=><div key={item.startLine} className="flex min-w-0 flex-wrap items-center gap-2"><div className="min-w-0 flex-1 break-words"><p>{item.form.title}</p><p className="text-xs text-dtsc-muted">{t(artifactFormComplete(item.form)?"formComplete":"formIncomplete")}</p></div><Button type="button" size="sm" variant="outline" disabled={readOnly} onClick={()=>start(item)}>{t("formOpen")}</Button></div>)}</div>:null}
    {form?<div className="space-y-2">
      <div className="flex flex-wrap gap-2"><Button type="button" size="sm" variant={mode==="design"?"default":"outline"} aria-pressed={mode==="design"} onClick={()=>setMode("design")}>{t("formDesign")}</Button><Button type="button" size="sm" variant={mode==="fill"?"default":"outline"} disabled={!designValid} aria-pressed={mode==="fill"} onClick={()=>setMode("fill")}>{t("formFill")}</Button></div>
      {mode==="design"?<>
        <label className="grid gap-1 text-xs font-semibold">{t("formTitle")}<Input data-artifact-form-title value={form.title} maxLength={120} disabled={readOnly} onChange={e=>update({...form,title:e.target.value})}/></label>
        <label className="grid gap-1 text-xs font-semibold">{t("widgetContext")}<Input value={form.description} maxLength={500} disabled={readOnly} onChange={e=>update({...form,description:e.target.value})}/></label>
        {form.fields.map((field,i)=><div key={field.id} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2">
          <label className="grid gap-1 text-xs font-semibold">{t("widgetLabel")} {i+1}<Input data-artifact-form-label={i} value={field.label} maxLength={120} disabled={readOnly} onChange={e=>changeField(field.id,{label:e.target.value})}/></label>
          <label className="grid gap-1 text-xs font-semibold">{t("widgetType")}<select value={field.kind} disabled={readOnly} className={selectClass} onChange={e=>{const kind=e.target.value as ArtifactFormField["kind"];changeField(field.id,{kind,options:kind==="choice"?["",""]:[],answer:"",constraints:undefined});}}>{ARTIFACT_FORM_KINDS.map(kind=><option key={kind} value={kind}>{t("formKind_"+kind)}</option>)}</select></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={field.required} disabled={readOnly} onChange={e=>changeField(field.id,{required:e.target.checked})}/>{t("formRequired")}</label>
          {field.kind==="number"||field.kind==="date"?<div className="grid gap-2 sm:grid-cols-2">{(["minimum","maximum"] as const).map(key=><label key={key} className="grid min-w-0 gap-1 text-xs">{t(key==="minimum"?"formMinimum":"formMaximum")}<Input type={field.kind==="date"?"date":"text"} inputMode={field.kind==="number"?"decimal":undefined} maxLength={24} value={field.constraints?.[key]??""} disabled={readOnly} onChange={e=>changeField(field.id,{constraints:{...field.constraints,[key]:e.target.value.replace(",",".")||undefined}})}/></label>)}</div>:field.kind==="text"||field.kind==="paragraph"?<label className="grid gap-1 text-xs">{t("formMaxLength")}<Input type="number" min={1} max={field.kind==="text"?250:1000} value={field.constraints?.maxLength??""} disabled={readOnly} onChange={e=>changeField(field.id,{constraints:{...field.constraints,maxLength:e.target.value?Number(e.target.value):undefined}})}/></label>:null}
          {field.kind==="choice"?<div className="grid gap-1">{field.options.map((option,j)=><div key={j} className="flex gap-2"><Input aria-label={t("formOption")+" "+(j+1)} value={option} maxLength={100} disabled={readOnly} onChange={e=>changeField(field.id,{options:field.options.map((v,k)=>k===j?e.target.value:v),answer:""})}/><Button type="button" variant="outline" size="sm" disabled={readOnly||field.options.length<=2} onClick={()=>changeField(field.id,{options:field.options.filter((_,k)=>k!==j),answer:""})}>{t("widgetRemove")}</Button></div>)}<Button type="button" variant="outline" size="sm" disabled={readOnly||field.options.length>=8} onClick={()=>changeField(field.id,{options:[...field.options,""],answer:""})}>{t("formAddOption")}</Button></div>:null}
          <Button type="button" variant="outline" size="sm" disabled={readOnly||form.fields.length<=1} onClick={()=>update({...form,fields:form.fields.filter(f=>f.id!==field.id)})}>{t("widgetRemove")}</Button>
        </div>)}
        <Button type="button" size="sm" variant="outline" disabled={readOnly||form.fields.length>=12} onClick={addField}>{t("formAddField")}</Button>
      </>:<div className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-3"><p className="font-semibold break-words">{form.title}</p><p className="text-xs text-dtsc-muted break-words">{form.description}</p>{form.fields.map((field,i)=><label key={field.id} className="grid min-w-0 gap-1 text-xs font-semibold break-words">{field.label}{field.required?" *":""}{field.constraints?<span className="text-xs font-normal text-dtsc-muted">{[field.constraints.minimum!==undefined?t("formMinimum")+": "+field.constraints.minimum:null,field.constraints.maximum!==undefined?t("formMaximum")+": "+field.constraints.maximum:null,field.constraints.maxLength!==undefined?t("formMaxLength")+": "+field.constraints.maxLength:null].filter(Boolean).join(" · ")}</span>:null}
        {field.kind==="choice"||field.kind==="boolean"||field.kind==="rating"?<select data-artifact-form-answer={i} value={field.answer} disabled={readOnly} className={selectClass} onChange={e=>changeField(field.id,{answer:e.target.value})}><option value="">{t("formBlank")}</option>{field.kind==="choice"?field.options.map((option,j)=><option key={j} value={option}>{option}</option>):field.kind==="rating"?[1,2,3,4,5].map(value=><option key={value} value={value}>{value}</option>):<><option value="yes">{t("formYes")}</option><option value="no">{t("formNo")}</option></>}</select>:field.kind==="paragraph"?<textarea data-artifact-form-answer={i} rows={4} value={field.answer} maxLength={field.constraints?.maxLength??1000} disabled={readOnly} className="w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-2" onChange={e=>changeField(field.id,{answer:e.target.value})}/>:<Input data-artifact-form-answer={i} type={field.kind==="date"?"date":"text"} inputMode={field.kind==="number"?"decimal":undefined} value={field.answer} maxLength={field.kind==="number"?24:field.constraints?.maxLength??250} disabled={readOnly} onChange={e=>changeField(field.id,{answer:field.kind==="number"?e.target.value.replace(",","."):e.target.value})}/>}
      </label>)}<p role="status" className="text-xs text-dtsc-muted">{t(artifactFormComplete(form)?"formComplete":"formIncomplete")}</p></div>}
      {!valid?<p role="status" className="text-xs text-dtsc-muted">{t("formInvalid")}</p>:null}{error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={()=>{setEditing(null);setError("");}}>{t("tableCancel")}</Button><Button type="button" size="sm" disabled={readOnly||!valid} onClick={apply}>{t("tableApply")}</Button></div>
    </div>:null}
  </details>;
}
