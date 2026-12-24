import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { defaultRegisters } from "@/lib/public-content/default-registers";
import { lastKnown } from "@/lib/public-content/last-known";
import { publicSiteContent, readSiteItems, siteSections, type SiteContent, type SiteItems, type SiteSection } from "@/lib/public-content/site-content";
import type { PublicLocale } from "@/lib/public-locale";

export const SITE_CONTENT_SETTING = "DTSC_PUBLIC_SITE_CONTENT";
export const siteSettingCode = (section: SiteSection) => `${SITE_CONTENT_SETTING}:${section}`;

/** What a section holds before its first publication: the sample registers, and nothing anywhere else. */
export const originalSiteItems = <S extends SiteSection>(section: S) => readSiteItems(section, section === "registers" ? defaultRegisters : []);

/** Stored records, for the Console: a failure must be visible there. */
export async function getSiteRecords() {
  const records = await prisma.dtscPublicSiteContent.findMany();
  return Object.fromEntries(siteSections.map((section) => {
    const record = records.find((item) => item.section === section);
    return [section, {
      items: record ? readSiteItems(section, record.itemsJson) : originalSiteItems(section),
      revision: record?.revision ?? 0, updatedAt: record?.updatedAt ?? null, updatedById: record?.updatedById ?? null,
    }];
  })) as { [S in SiteSection]: { items: SiteItems[S]; revision: number; updatedAt: Date | null; updatedById: string | null } };
}

const getSiteItems = cache(lastKnown<SiteItems>("site-content", async () => {
  const records = await getSiteRecords();
  return { registers: records.registers.items, logos: records.logos.items, testimonials: records.testimonials.items, questions: records.questions.items, services: records.services.items };
}, () => ({ registers: defaultRegisters, logos: [], testimonials: [], questions: [], services: [] })));

/** The sections edited in the Console, ready for a page. An empty list means that its section is not shown. */
export async function getSiteContent(locale: PublicLocale): Promise<SiteContent> {
  const items = await getSiteItems();
  const content = publicSiteContent(items, locale);
  // Damaged or expired registers: the home page keeps its samples rather than an empty notebook.
  return content.registers.length ? content : { ...content, registers: publicSiteContent({ ...items, registers: defaultRegisters }, locale).registers };
}
