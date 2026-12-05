"use client";
import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {translate} from "@/lib/i18n";
import {toastSuccess} from "@/lib/client-toast";
import {researchCoverage,researchReviewText,researchReportText,type ResearchReport,type ResearchReview} from "@/lib/ai/assistant-research-contract";
export function AssistantResearchReview({report,locale,disabled,remaining,onAppend}:{report:ResearchReport;locale:string;disabled:boolean;remaining:number;onAppend:(text:string)=>void}){
  const t=(key:string)=>translate(locale,"assistantArtifact."+key);
  const coverage=researchCoverage(report);
  const [review,setReview]=useState<ResearchReview>({sources:[],comparisons:[]});
  const [added,setAdded]=useState(false);
  function update(next:ResearchReview){setReview(next);setAdded(false);}
  function source(reference:number,status:"reviewed"|"insufficient"|"" ,note:string){
    const sources=review.sources.filter(item=>item.reference!==reference);
    if(status)sources.push({reference,status,note});
    const comparisons=status==="reviewed"?review.comparisons:review.comparisons.filter(item=>item.first!==reference&&item.second!==reference);
    update({sources,comparisons});
  }
  const reviewed=review.sources.filter(item=>item.status==="reviewed");
  const reviewText=researchReviewText(report,review,locale);
  const reportText=reviewText===null?null:researchReportText(report,locale)+reviewText;
  if(!coverage.length)return null;
  return <details data-research-review className="min-w-0 rounded-lg border border-dtsc-border p-2">
    <summary className="cursor-pointer font-semibold">{t("reviewTitle")}</summary>
    <p className="mt-2 text-xs text-dtsc-muted">{t("reviewHelp")}</p>
    <div className="mt-2 grid min-w-0 gap-2">{coverage.map(item=>{
      const current=review.sources.find(value=>value.reference===item.reference);
      return <div key={item.reference} className="min-w-0 space-y-2 rounded-lg border border-dtsc-border p-2 [overflow-wrap:anywhere]">
        <a href={item.hit.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="font-semibold underline">[S{item.reference}] {item.hit.title}</a>
        <label className="grid gap-1 text-xs">{t("reviewStatus")} S{item.reference}<select value={current?.status??""} disabled={disabled} onChange={e=>source(item.reference,e.target.value as "reviewed"|"insufficient"|"",current?.note??"")} className="min-h-10 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="">{t("reviewUnreviewed")}</option><option value="reviewed">{t("reviewReviewed")}</option><option value="insufficient">{t("reviewInsufficient")}</option></select></label>
        {current?<label className="grid gap-1 text-xs">{t("reviewNote")} S{item.reference}<Input value={current.note} maxLength={500} disabled={disabled} onChange={e=>source(item.reference,current.status,e.target.value)}/></label>:null}
      </div>;
    })}</div>
    <div className="mt-3 space-y-2">
      <p className="font-semibold">{t("reviewComparisons")}</p>
      {review.comparisons.map((item,index)=><div key={index} className="grid min-w-0 gap-2 rounded-lg border border-dtsc-border p-2">
        {(["first","second"] as const).map((field,i)=><label key={field} className="grid gap-1 text-xs">{t("reviewReference")} {i+1}<select value={item[field]} disabled={disabled} onChange={e=>update({...review,comparisons:review.comparisons.map((v,j)=>j===index?{...v,[field]:Number(e.target.value)}:v)})} className="min-h-10 rounded-lg border border-dtsc-border bg-dtsc-page px-2">{reviewed.map(value=><option key={value.reference} value={value.reference}>S{value.reference}</option>)}</select></label>)}
        <label className="grid gap-1 text-xs">{t("reviewStatus")}<select value={item.status} disabled={disabled} onChange={e=>update({...review,comparisons:review.comparisons.map((v,j)=>j===index?{...v,status:e.target.value as typeof item.status}:v)})} className="min-h-10 rounded-lg border border-dtsc-border bg-dtsc-page px-2"><option value="potential_conflict">{t("reviewConflict")}</option><option value="consistent">{t("reviewConsistent")}</option><option value="inconclusive">{t("reviewInconclusive")}</option></select></label>
        <label className="grid gap-1 text-xs">{t("reviewNote")}<Input value={item.note} maxLength={500} disabled={disabled} onChange={e=>update({...review,comparisons:review.comparisons.map((v,j)=>j===index?{...v,note:e.target.value}:v)})}/></label>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={()=>update({...review,comparisons:review.comparisons.filter((_,j)=>j!==index)})}>{t("widgetRemove")}</Button>
      </div>)}
      <Button type="button" variant="outline" size="sm" disabled={disabled||reviewed.length<2||review.comparisons.length>=10} onClick={()=>update({...review,comparisons:[...review.comparisons,{first:reviewed[0].reference,second:reviewed[1].reference,status:"inconclusive",note:""}]})}>{t("reviewAddComparison")}</Button>
    </div>
    <p className="mt-2 text-xs text-dtsc-muted">{t("reviewPersistence")}</p>
    {reviewText===null?<p role="status" className="text-xs text-dtsc-muted">{t("reviewInvalid")}</p>:null}
    <Button type="button" className="mt-2" variant="outline" disabled={disabled||added||!reviewText||!reportText||reportText.length>remaining} onClick={()=>{if(reportText){onAppend(reportText);setAdded(true);toastSuccess(t("researchAdded"));}}}>{t(added?"researchAdded":"reviewAppend")}</Button>
    {reportText&&reportText.length>remaining?<p className="text-xs text-dtsc-muted">{t("researchLimit")}</p>:null}
  </details>;
}
