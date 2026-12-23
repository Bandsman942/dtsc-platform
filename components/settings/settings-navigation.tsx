"use client";
import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Bell, Bot, ChevronRight, Monitor, PhoneCall, Search, ShieldCheck, SlidersHorizontal, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { getExperienceCopy } from "@/lib/experience-i18n";
import { settingsSectionIds, type SettingsSection } from "@/lib/settings-navigation";

const icons = { general: SlidersHorizontal, appearance: Monitor, security: ShieldCheck, notifications: Bell, calls: PhoneCall, ai: Bot, account: UserRound };
const accents = { general:"text-dtsc-blue", appearance:"text-violet-600 dark:text-violet-300", security:"text-emerald-700 dark:text-emerald-300", notifications:"text-amber-700 dark:text-amber-300", calls:"text-cyan-700 dark:text-cyan-300", ai:"text-violet-600 dark:text-violet-300", account:"text-dtsc-muted" };
export function SettingsNavigation({section, explicit, locale}:{section:SettingsSection;explicit:boolean;locale:string}) {
  const copy=getExperienceCopy(locale).settings.navigation;
  const [query,setQuery]=useState("");
  const normalize=(s:string)=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase();
  const q=normalize(query.trim());
  const entries=settingsSectionIds.filter(id=>normalize(copy[id]+" "+copy[`${id}Hint`]).includes(q));
  return <nav data-settings-navigation aria-label={copy.back} className={(explicit?"hidden lg:block":"block")+" min-w-0 lg:border-r lg:border-dtsc-border lg:pr-4"}>
    <div className="relative mb-3 min-w-0">
      <Search className="absolute left-3 top-3 size-4 text-dtsc-muted" aria-hidden="true"/>
      <Input type="search" aria-label={copy.search} placeholder={copy.search} maxLength={120} className="min-h-11 pl-9" value={query} onChange={e=>setQuery(e.target.value)}/>
    </div>
    <div className="divide-y divide-dtsc-border lg:divide-y-0">
      {entries.map(id=>{const Icon=icons[id];return <Link key={id} prefetch={false} href={"/settings?section="+id} aria-current={section===id?"page":undefined} className={"flex min-h-14 min-w-0 items-center gap-3 rounded-md px-3 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dtsc-focus "+(section===id?"bg-dtsc-soft font-semibold text-dtsc-blue":"text-dtsc-ink hover:bg-dtsc-soft")}>
        <Icon aria-hidden="true" className={"size-5 shrink-0 "+accents[id]}/>
        <span className="min-w-0 flex-1"><span className="block break-words text-sm">{copy[id]}</span><span className="block break-words text-xs font-normal text-dtsc-muted lg:hidden">{copy[`${id}Hint`]}</span></span>
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-dtsc-muted lg:hidden"/>
      </Link>})}
    </div>
    {!entries.length?<p role="status" className="py-3 text-sm text-dtsc-muted">{copy.noResults}</p>:null}
  </nav>
}
export function SettingsBack({locale}:{locale:string}){const copy=getExperienceCopy(locale).settings.navigation;return <Link href="/settings" prefetch={false} className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue lg:hidden"><ArrowLeft className="size-4" aria-hidden="true"/>{copy.back}</Link>}
