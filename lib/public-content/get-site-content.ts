import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { defaultIdeas, defaultProjects } from "@/lib/public-content/default-projects";
import { defaultRegisters } from "@/lib/public-content/default-registers";
import { lastKnown } from "@/lib/public-content/last-known";
import { publicSiteContent, readSiteItems, siteSections, type SiteContent, type SiteItems, type SiteSection } from "@/lib/public-content/site-content";
import type { PublicLocale } from "@/lib/public-locale";

export const SITE_CONTENT_SETTING = "DTSC_PUBLIC_SITE_CONTENT";
export const siteSettingCode = (section: SiteSection) => `${SITE_CONTENT_SETTING}:${section}`;

/** What a section holds before its first publication: samples, the work of DTSC itself, and nothing anywhere else. */
const originals: Partial<Record<SiteSection, unknown>> = { registers: defaultRegisters, projects: defaultProjects, ideas: defaultIdeas };
export const originalSiteItems = <S extends SiteSection>(section: S) => readSiteItems(section, originals[section] ?? []);
const everySection = (items: (section: SiteSection) => unknown) => Object.fromEntries(siteSections.map((section) => [section, items(section)])) as SiteItems;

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
  return everySection((section) => records[section].items);
}, () => everySection(originalSiteItems)));

/** The sections edited in the Console, ready for a page. An empty list means that its section is not shown. */
export async function getSiteContent(locale: PublicLocale): Promise<SiteContent> {
  const items = await getSiteItems();
  const content = publicSiteContent(items, locale);
  // Damaged or expired registers: the home page keeps its samples rather than an empty notebook.
  return content.registers.length ? content : { ...content, registers: publicSiteContent({ ...items, registers: defaultRegisters }, locale).registers };
}
