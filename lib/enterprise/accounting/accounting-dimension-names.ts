import type { Prisma } from "@prisma/client";

const DIMENSIONS = ["businessPartyId", "projectId", "departmentId", "siteId", "assetId", "inventoryItemId"] as const;
type Dimension = (typeof DIMENSIONS)[number];
type Line = { [key in Dimension]?: string | null };
export type DimensionNames = Partial<Record<Dimension, { fr: string; en: string }>>;

/** What a line is attached to, by name: a record never shows an id, and a correction opens with what was chosen (#1392). */
export async function accountingDimensionNames(db: Prisma.TransactionClient, organizationId: string, lines: Line[]): Promise<DimensionNames[]> {
  const ids = (key: Dimension) => [...new Set(lines.map((line) => line[key]).filter((id): id is string => Boolean(id)))];
  const read = <T>(key: Dimension, query: (where: { organizationId: string; id: { in: string[] } }) => Promise<T[]>) => {
    const wanted = ids(key);
    return wanted.length ? query({ organizationId, id: { in: wanted } }) : Promise.resolve([] as T[]);
  };
  const [parties, projects, departments, sites, assets, items] = await Promise.all([
    read("businessPartyId", (where) => db.enterpriseBusinessParty.findMany({ where, select: { id: true, code: true, legalName: true, displayName: true } })),
    read("projectId", (where) => db.enterpriseProject.findMany({ where, select: { id: true, reference: true, name: true } })),
    read("departmentId", (where) => db.enterpriseDepartment.findMany({ where, select: { id: true, departmentCode: true, labelFr: true, labelEn: true } })),
    read("siteId", (where) => db.enterpriseSite.findMany({ where, select: { id: true, code: true, name: true } })),
    read("assetId", (where) => db.enterpriseAsset.findMany({ where, select: { id: true, code: true, name: true } })),
    read("inventoryItemId", (where) => db.enterpriseInventoryItem.findMany({ where, select: { id: true, catalogItem: { select: { code: true, name: true } } } })),
  ]);
  const same = (name: string) => ({ fr: name, en: name });
  const names = new Map<string, { fr: string; en: string }>([
    ...parties.map((row) => [row.id, same(`${row.code} · ${row.displayName || row.legalName}`)] as const),
    ...projects.map((row) => [row.id, same(`${row.reference} · ${row.name}`)] as const),
    ...departments.map((row) => [row.id, { fr: `${row.departmentCode} · ${row.labelFr}`, en: `${row.departmentCode} · ${row.labelEn}` }] as const),
    ...sites.map((row) => [row.id, same(`${row.code} · ${row.name}`)] as const),
    ...assets.map((row) => [row.id, same(`${row.code} · ${row.name}`)] as const),
    ...items.map((row) => [row.id, same(`${row.catalogItem.code} · ${row.catalogItem.name}`)] as const),
  ]);
  return lines.map((line) => Object.fromEntries(DIMENSIONS.flatMap((key) => { const name = names.get(line[key] || ""); return name ? [[key, name]] : []; })));
}
