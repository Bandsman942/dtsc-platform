"use client";
import {ArrowUp,ArrowDown,Copy} from "lucide-react";
import {translate} from "@/lib/i18n";
import {useMemo,useState} from "react";
import {Button} from "@/components/ui/button";
import {parseVisualDocument,serializeVisualDocument,editVisualBlock,type VisualBlockStyle} from "@/lib/ai/assistant-visual-document";
const styles:Record<VisualBlockStyle,[string,string,string]>={
 paragraph:["Paragraphe","Paragraph","text-sm"],heading1:["Titre 1","Heading 1","text-2xl font-bold"],heading2:["Titre 2","Heading 2","text-xl font-bold"],heading3:["Titre 3","Heading 3","text-lg font-semibold"],bullet:["Liste à puces","Bullet","text-sm"],bold:["Gras","Bold","text-sm font-bold"],italic:["Italique","Italic","text-sm italic"],
};
export function AssistantVisualDocument({content,onChange,readOnly,locale}:{content:string;onChange:(value:string)=>void;readOnly:boolean;locale:string}){
 const en=locale==="en";
 const t=(key:string)=>translate(locale,"assistantArtifact."+key);
 const blocks=useMemo(()=>parseVisualDocument(content),[content]);
 const [error,setError]=useState("");
 const apply=(next:NonNullable<typeof blocks>|null)=>{
   if(readOnly)return;
   const source=next?serializeVisualDocument(next):null;
   if(source===null){setError(en?"Unsupported markup or document limit. Use source mode.":"Syntaxe non prise en charge ou limite du document. Utilisez le mode source.");return;}
   setError("");onChange(source);
 };
 if(!blocks)return <p role="status" className="rounded-lg border border-dtsc-border p-3 text-sm text-dtsc-muted">{en?"This document contains advanced markup. Source mode preserves tables, code and native artifacts without alteration.":"Ce document contient des éléments avancés. Le mode source préserve les tableaux, le code et les artefacts natifs sans modification."}</p>;
 return <section data-artifact-visual-document className="min-w-0 space-y-2 rounded-xl border border-dtsc-border bg-dtsc-page p-3">
   <p className="text-xs text-dtsc-muted">{en?"Visual block editing for simple documents; advanced formatting remains in source mode.":"Édition visuelle par blocs pour documents simples ; la mise en forme avancée reste en mode source."}</p>
   {blocks.map((block,index)=><div key={index} className="min-w-0 rounded-lg border border-dtsc-border p-2">
    <div className="flex flex-wrap items-center gap-2"><label className="flex min-w-0 items-center gap-1 text-xs"><span>{index+1}.</span><select aria-label={(en?"Block style ":"Style du bloc ")+(index+1)} className="min-h-11 max-w-full rounded border border-dtsc-border bg-dtsc-page px-2" value={block.style} disabled={readOnly} onChange={e=>apply(blocks.map((b,i)=>i===index?{...b,style:e.target.value as VisualBlockStyle}:b))}>{Object.entries(styles).map(([key,label])=><option key={key} value={key}>{label[en?1:0]}</option>)}</select></label><Button type="button" variant="ghost" size="icon" aria-label={t("visualMoveUp")+" "+(index+1)} disabled={readOnly||index===0} onClick={()=>apply(editVisualBlock(blocks,index,"up"))}><ArrowUp aria-hidden="true" className="h-4 w-4 text-blue-700 dark:text-blue-300"/></Button><Button type="button" variant="ghost" size="icon" aria-label={t("visualMoveDown")+" "+(index+1)} disabled={readOnly||index===blocks.length-1} onClick={()=>apply(editVisualBlock(blocks,index,"down"))}><ArrowDown aria-hidden="true" className="h-4 w-4 text-blue-700 dark:text-blue-300"/></Button><Button type="button" variant="ghost" size="icon" aria-label={t("visualDuplicate")+" "+(index+1)} disabled={readOnly||blocks.length>=200} onClick={()=>apply(editVisualBlock(blocks,index,"duplicate"))}><Copy aria-hidden="true" className="h-4 w-4 text-violet-700 dark:text-violet-300"/></Button><Button type="button" variant="ghost" size="sm" disabled={readOnly||blocks.length===1} onClick={()=>apply(blocks.filter((_,i)=>i!==index))}>{en?"Remove":"Retirer"}</Button></div>
    <div className="flex min-w-0 items-start gap-1">{block.style==="bullet"?<span aria-hidden="true" className="mt-2">•</span>:null}<textarea aria-label={(en?"Block text ":"Texte du bloc ")+(index+1)} rows={Math.min(6,Math.max(1,Math.ceil(block.text.length/65)))} value={block.text} readOnly={readOnly} maxLength={4000} onChange={e=>apply(blocks.map((b,i)=>i===index?{...b,text:e.target.value}:b))} className={"min-h-11 w-full min-w-0 resize-y rounded bg-dtsc-page p-2 text-dtsc-ink focus-visible:outline focus-visible:outline-2 "+styles[block.style][2]}/></div>
   </div>)}
   <Button type="button" variant="outline" disabled={readOnly||blocks.length>=200} onClick={()=>apply([...blocks,{style:"paragraph",text:""}])}>{en?"Add paragraph":"Ajouter un paragraphe"}</Button>
   {error?<p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>:null}
 </section>;
}
