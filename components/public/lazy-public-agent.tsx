"use client";

import dynamic from "next/dynamic";
import type { PublicLocale } from "@/lib/public-locale";

const DtscAgentWidget = dynamic(() => import("@/components/public/dtsc-agent-widget").then((entry) => entry.DtscAgentWidget), { ssr: false });

export function LazyPublicAgent({ locale }: { locale: PublicLocale }) { return <DtscAgentWidget locale={locale} />; }
