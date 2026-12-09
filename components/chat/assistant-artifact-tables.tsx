"use client";
import {StudioSectionLabel} from "@/components/chat/assistant-studio-section-label";
import { useMemo,useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { translate } from "@/lib/i18n";
import { toastSuccess } from "@/lib/client-toast";
import { locateAssistantWidgets,replaceArtifactTable,type ArtifactTable } from "@/lib/ai/assistant-rich-response";

type Located=ReturnType<typeof locateAssistantWidgets>[number];
export function AssistantArtifactTables({content,locale,readOnly,onChange}:{content:string;locale:string;readOnly:boolean;onChange:(content:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const tables=useMemo(()=>locateAssistantWidgets(content).filter(item=>item.widget.kind==="table"),[content]);
  const [editing,setEditing]=useState<{original:Located;draft:ArtifactTable;source:string}|null>(null);
  const [error,setError]=useState("");
  function start(item:Located){if(item.widget.kind!=="table"||readOnly)return;setEditing({original:item,draft:structuredClone(item.widget),source:content});setError("");}
  function update(next:ArtifactTable){setEditing(current=>current?{...current,draft:next}:null);setError("");}
  function apply(){
    if(!editing||readOnly)return;
    if(content!==editing.source){setError(t("tableChanged"));return;}
    const result=replaceArtifactTable(content,editing.original,editing.draft);
    if(result===null){setError(t("tableInvalid"));return;}
    onChange(result);setEditing(null);setError("");toastSuccess(t("tableApplied"));
  }
  if(!tables.length&&!editing)return null;
  const draft=editing?.draft;
  return <section data-artifact-table-editor className="min-w-0 space-y-2 rounded-xl border border-dtsc-border p-3">
    <h3 className="font-semibold"><StudioSectionLabel kind="tables">{t("tableEditor")}</StudioSectionLabel></h3><p className="text-xs text-dtsc-muted">{t("tableEditorHelp")}</p>
    {!editing?tables.map((item,index)=><div key={item.startLine} className="flex min-w-0 flex-wrap items-center gap-2"><p className="min-w-0 flex-1 break-words text-sm">{index+1}. {item.widget.title}</p><Button type="button" variant="outline" size="sm" disabled={readOnly} onClick={()=>start(item)}>{t("tableEdit")}</Button></div>):null}
    {draft&&editing?<><p className="font-medium break-words">{draft.title}</p>
      <div tabIndex={0} role="region" aria-label={draft.title} className="min-w-0 max-w-full overflow-x-auto rounded-lg border border-dtsc-border focus-visible:outline focus-visible:outline-2">
        <table className="w-max min-w-full border-collapse text-xs"><thead><tr><th className="p-2">#</th>{draft.headers.map((header,i)=><th key={i} scope="col" className="min-w-36 p-1"><Input aria-label={t("tableHeader")+" "+(i+1)} value={header} maxLength={120} disabled={readOnly} onChange={event=>update({...draft,headers:draft.headers.map((v,j)=>i===j?event.target.value:v)})}/></th>)}<th className="p-2"/></tr></thead>
        <tbody>{draft.rows.map((row,i)=><tr key={i} className="border-t border-dtsc-border"><th scope="row" className="p-2">{i+1}</th>{row.map((cell,j)=><td key={j} className="min-w-36 p-1"><Input data-artifact-table-cell={i+":"+j} aria-label={t("tableCell")+" "+(i+1)+", "+(j+1)} value={cell} maxLength={100} disabled={readOnly} onChange={event=>update({...draft,rows:draft.rows.map((r,ri)=>ri===i?r.map((v,ci)=>ci===j?event.target.value:v):r)})}/></td>)}<td className="p-1"><Button type="button" variant="outline" size="sm" disabled={readOnly||draft.rows.length<=1} aria-label={t("tableRemoveRow")+" "+(i+1)} onClick={()=>update({...draft,rows:draft.rows.filter((_,j)=>j!==i)})}>{t("tableRemoveRow")}</Button></td></tr>)}</tbody></table>
      </div>
      {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
      <div data-responsive-actions className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={readOnly||draft.rows.length>=50} onClick={()=>update({...draft,rows:[...draft.rows,draft.headers.map(()=>"")]})}>{t("tableAddRow")}</Button><Button type="button" variant="outline" size="sm" onClick={()=>{setEditing(null);setError("");}}>{t("tableCancel")}</Button><Button type="button" size="sm" disabled={readOnly} onClick={apply}>{t("tableApply")}</Button></div>
    </>:null}
  </section>;
}
