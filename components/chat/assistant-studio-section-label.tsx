import { ChartNoAxesCombined, ClipboardList, Download, FilePenLine, History, Presentation, Search, ShieldCheck, Table2, Radar, Workflow, Share2, Globe2, ListFilter, ChartColumn, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
const palette = {
 document: [FilePenLine,"bg-blue-500/10 text-blue-700 dark:text-blue-300"],
 versions: [History,"bg-slate-500/10 text-slate-700 dark:text-slate-300"],
 presentation: [Presentation,"bg-orange-500/10 text-orange-700 dark:text-orange-300"],
 tables: [Table2,"bg-teal-500/10 text-teal-700 dark:text-teal-300"],
 workbook: [Table2,"bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"],
 widgets: [ChartNoAxesCombined,"bg-violet-500/10 text-violet-700 dark:text-violet-300"],
 forms: [ClipboardList,"bg-cyan-500/10 text-cyan-700 dark:text-cyan-300"],
 research: [Search,"bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"],
 evidence: [ShieldCheck,"bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"],
 exports: [Download,"bg-blue-500/10 text-blue-700 dark:text-blue-300"],
 action: [Workflow,"bg-rose-500/10 text-rose-700 dark:text-rose-300"],
 radar: [Radar,"bg-amber-500/10 text-amber-800 dark:text-amber-300"],
 share: [Share2,"bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"],
 publicResearch: [Globe2,"bg-sky-500/10 text-sky-700 dark:text-sky-300"],
 filter: [ListFilter,"bg-teal-500/10 text-teal-700 dark:text-teal-300"],
 chart: [ChartColumn,"bg-violet-500/10 text-violet-700 dark:text-violet-300"],
} satisfies Record<string, [LucideIcon,string]>;
export type StudioSectionKind=keyof typeof palette;
export function StudioSectionLabel({kind,children,compact=false}:{kind:StudioSectionKind;children:ReactNode;compact?:boolean}){
 const [Icon,tone]=palette[kind];
 return <span className="inline-flex min-w-0 max-w-full items-center gap-2 align-middle" data-studio-label={kind}>
   <span data-studio-accent={kind} className={"inline-flex shrink-0 items-center justify-center rounded-lg "+(compact?"h-6 w-6":"h-8 w-8")+" "+tone}><Icon aria-hidden="true" className={compact?"h-4 w-4":"h-[18px] w-[18px]"}/></span>
   <span className="min-w-0 break-words text-dtsc-ink">{children}</span>
 </span>;
}
