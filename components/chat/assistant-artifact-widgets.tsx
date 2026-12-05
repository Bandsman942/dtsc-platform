"use client";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {translate} from "@/lib/i18n";
import {toastSuccess} from "@/lib/client-toast";
import {locateAssistantWidgets,parseAssistantWidget,editArtifactWidget,appendArtifactWidget,type AssistantWidget} from "@/lib/ai/assistant-rich-response";
import {readArtifactDeck,writeArtifactDeck} from "@/lib/ai/assistant-artifact-contract";
type Located=ReturnType<typeof locateAssistantWidgets>[number];
type EditableKind="bar"|"flow"|"kpi"|"timeline"|"alert"|"calendar"|"comparison"|"formula"|"preview"|"table";
const kinds:EditableKind[]=["bar","flow","kpi","timeline","alert","calendar","comparison","formula","preview","table"];
function template(kind:EditableKind):AssistantWidget{
  const common={title:"",context:""};
  switch(kind){
    case "bar":return {...common,kind,unit:"",items:[{label:"",value:""}]};
    case "flow":return {...common,kind,steps:[{label:""},{label:""}]};
    case "kpi":return {...common,kind,items:[{label:"",unit:"",value:""}]};
    case "timeline":return {...common,kind,items:[{when:"",label:"",detail:""}]};
    case "alert":return {...common,kind,tone:"info",detail:""};
    case "calendar":return {...common,kind,month:"",events:[]};
    case "comparison":return {...common,kind,options:[{label:""},{label:""}],criteria:[{label:"",values:["",""]}]};
    case "formula":return {...common,kind,expression:""};
    case "preview":return {...common,kind,label:"",text:""};
    case "table":return {...common,kind,headers:[""],rows:[[""]]};
  }
}
export function AssistantArtifactWidgets({content,locale,readOnly,onChange}:{content:string;locale:string;readOnly:boolean;onChange:(value:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const items=useMemo(()=>locateAssistantWidgets(content),[content]);
  const [kind,setKind]=useState<EditableKind>("bar");
  const [editing,setEditing]=useState<{original:Located|null;source:string;raw:string;kind:EditableKind}|null>(null);
  const [error,setError]=useState("");
  const parsed=editing?parseAssistantWidget(editing.raw):null;
  let draft:AssistantWidget|null=null;
  try{if(editing){const value=JSON.parse(editing.raw);if(value&&value.kind===editing.kind)draft=value as AssistantWidget;}}catch{/* invalid JSON remains editable */}
  const graphic=draft&&(draft.kind==="bar"||draft.kind==="flow"||draft.kind==="kpi")?draft:null;
  // The JSON source is always the canonical draft; visual fields are offered
  // only for valid array-shaped inputs to avoid trusting arbitrary JSON shapes.
  const visual=graphic&&typeof graphic.title==="string"&&typeof graphic.context==="string"&&(
    graphic.kind==="flow"?Array.isArray(graphic.steps)&&graphic.steps.every(v=>v&&typeof v.label==="string"&&(v.detail===undefined||typeof v.detail==="string")):
    Array.isArray(graphic.items)&&graphic.items.every(v=>v&&typeof v.label==="string"&&typeof v.value==="string")&&
    (graphic.kind==="bar"?typeof graphic.unit==="string":graphic.items.every(v=>typeof v.unit==="string"))
  )?graphic:null;
  function start(original:Located|null){
    if(readOnly)return;
    const value=original?.widget??template(kind);
    setEditing({source:content,original,raw:JSON.stringify(value,null,2),kind:value.kind});setError("");
  }
  function update(raw:string){setEditing(value=>value?{...value,raw}:null);setError("");}
  function change(value:AssistantWidget){update(JSON.stringify(value,null,2));}
  function apply(){
    if(readOnly||!editing||!parsed||parsed.kind!==editing.kind)return;
    if(content!==editing.source){setError(t("tableChanged"));return;}
    let result:string|null;
    if(editing.original)result=editArtifactWidget(content,editing.original,editing.raw);
    else{
      const deck=readArtifactDeck(content);
      if(deck){const prefix=appendArtifactWidget(deck.prefix,editing.raw);result=prefix===null?null:writeArtifactDeck(prefix,deck.deck);}
      else result=appendArtifactWidget(content,editing.raw);
    }
    if(result===null){setError(t("widgetInvalid"));return;}
    onChange(result);setEditing(null);setError("");toastSuccess(t("tableApplied"));
  }
  return <details data-artifact-widget-editor className="min-w-0 space-y-2 rounded-xl border border-dtsc-border p-3">
    <summary className="cursor-pointer font-semibold">{t("widgetEditor")}</summary>
    <p className="text-xs text-dtsc-muted">{t("widgetHelp")}</p>
    {!editing?<><div className="flex min-w-0 flex-wrap items-end gap-2"><label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">{t("widgetType")}<select value={kind} disabled={readOnly} onChange={e=>setKind(e.target.value as EditableKind)} className="min-h-10 rounded-lg border border-dtsc-border bg-dtsc-page px-2">{kinds.map(value=><option key={value} value={value}>{t("widgetKind_"+value)}</option>)}</select></label><Button type="button" variant="outline" size="sm" disabled={readOnly||items.length>=8} onClick={()=>start(null)}>{t("widgetCreate")}</Button></div>{items.map(item=><div key={item.startLine} className="flex min-w-0 flex-wrap items-center gap-2"><p className="min-w-0 flex-1 break-words">{item.widget.title} · {t("widgetKind_"+item.widget.kind)}</p><Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={()=>start(item)}>{t("widgetEdit")}</Button></div>)}</>:null}
    {editing?<div className="space-y-2">
      {visual?<div className="grid min-w-0 gap-2">
        <label className="grid gap-1 text-xs">{t("documentTitle")}<Input value={visual.title} maxLength={120} disabled={readOnly} onChange={e=>change({...visual,title:e.target.value})}/></label>
        <label className="grid gap-1 text-xs">{t("widgetContext")}<Input value={visual.context} maxLength={500} disabled={readOnly} onChange={e=>change({...visual,context:e.target.value})}/></label>
        {visual.kind==="bar"?<label className="grid gap-1 text-xs">{t("widgetUnit")}<Input value={visual.unit} maxLength={120} disabled={readOnly} onChange={e=>change({...visual,unit:e.target.value})}/></label>:null}
        {visual.kind==="flow"?<>{visual.steps.map((step,i)=><div key={i} className="grid gap-1 rounded-lg border border-dtsc-border p-2">
          <label className="grid gap-1 text-xs">{t("widgetLabel")} {i+1}<Input value={step.label} maxLength={120} disabled={readOnly} onChange={e=>change({...visual,steps:visual.steps.map((s,j)=>j===i?{...s,label:e.target.value}:s)})}/></label>
          <label className="grid gap-1 text-xs">{t("widgetDetail")}<Input value={step.detail??""} maxLength={500} disabled={readOnly} onChange={e=>change({...visual,steps:visual.steps.map((s,j)=>j===i?{label:s.label,...(e.target.value?{detail:e.target.value}:{})}:s)})}/></label>
          <Button type="button" variant="outline" size="sm" disabled={readOnly||visual.steps.length<=2} onClick={()=>change({...visual,steps:visual.steps.filter((_,j)=>j!==i)})}>{t("widgetRemove")}</Button>
        </div>)}<Button type="button" variant="outline" size="sm" disabled={readOnly||visual.steps.length>=12} onClick={()=>change({...visual,steps:[...visual.steps,{label:""}]})}>{t("widgetAdd")}</Button></>:null}
        {visual.kind==="bar"?<>{visual.items.map((item,i)=><div key={i} className="grid gap-1 rounded-lg border border-dtsc-border p-2">
          <label className="grid gap-1 text-xs">{t("widgetLabel")} {i+1}<Input value={item.label} maxLength={120} disabled={readOnly} onChange={e=>change({...visual,items:visual.items.map((v,j)=>j===i?{...v,label:e.target.value}:v)})}/></label>
          <label className="grid gap-1 text-xs">{t("widgetValue")}<Input data-artifact-widget-value={i} value={item.value} maxLength={24} disabled={readOnly} onChange={e=>change({...visual,items:visual.items.map((v,j)=>j===i?{...v,value:e.target.value}:v)})}/></label>
          <Button type="button" size="sm" variant="outline" disabled={readOnly||visual.items.length<=1} onClick={()=>change({...visual,items:visual.items.filter((_,j)=>j!==i)})}>{t("widgetRemove")}</Button>
        </div>)}<Button type="button" variant="outline" size="sm" disabled={readOnly||visual.items.length>=20} onClick={()=>change({...visual,items:[...visual.items,{label:"",value:""}]})}>{t("widgetAdd")}</Button></>:null}
        {visual.kind==="kpi"?<>{visual.items.map((item,i)=><div key={i} className="grid gap-1 rounded-lg border border-dtsc-border p-2">
          {(["label","value","unit"] as const).map(field=><label key={field} className="grid gap-1 text-xs">{t(field==="label"?"widgetLabel":field==="value"?"widgetValue":"widgetUnit")} {i+1}<Input value={item[field]} maxLength={field==="value"?100:120} disabled={readOnly} onChange={e=>change({...visual,items:visual.items.map((v,j)=>j===i?{...v,[field]:e.target.value}:v)})}/></label>)}
          <Button type="button" size="sm" variant="outline" disabled={readOnly||visual.items.length<=1} onClick={()=>change({...visual,items:visual.items.filter((_,j)=>j!==i)})}>{t("widgetRemove")}</Button>
        </div>)}<Button type="button" variant="outline" size="sm" disabled={readOnly||visual.items.length>=8} onClick={()=>change({...visual,items:[...visual.items,{label:"",value:"",unit:""}]})}>{t("widgetAdd")}</Button></>:null}
      </div>:null}
      <label className="grid gap-1 text-xs font-semibold">{t("widgetSource")}<textarea data-artifact-widget-source value={editing.raw} maxLength={24000} rows={8} disabled={readOnly} onChange={e=>update(e.target.value)} className="w-full min-w-0 rounded-lg border border-dtsc-border bg-dtsc-page p-2 font-mono text-xs"/></label>
      <p role="status" className="text-xs text-dtsc-muted">{t(parsed&&parsed.kind===editing.kind?"widgetValid":"widgetInvalid")}</p>
      {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={()=>{setEditing(null);setError("");}}>{t("tableCancel")}</Button><Button type="button" size="sm" disabled={readOnly||!parsed||parsed.kind!==editing.kind} onClick={apply}>{t("tableApply")}</Button></div>
    </div>:null}
  </details>;
}
