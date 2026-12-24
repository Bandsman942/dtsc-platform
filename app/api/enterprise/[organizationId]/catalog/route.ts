import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { writeApiLog, writeAuditLog } from "@/lib/audit";
import { getEnterpriseCommonDomainAccess } from "@/lib/enterprise/common/access";
import { financeBusinessDateRange } from "@/lib/enterprise/accounting/http";
import { catalogItemCreateSchema, catalogItemUpdateSchema } from "@/lib/enterprise/master-data/schemas";
import { createEnterpriseCatalogItem, updateEnterpriseCatalogItem } from "@/lib/enterprise/master-data/service";
import { prisma } from "@/lib/prisma";
import { retailSitesForCapability } from "@/lib/enterprise/retail/site-access";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/request-security";
import { enterpriseDomainErrorResponse, enterpriseValidationErrorResponse } from "@/lib/enterprise/common/http";

type Params = { params: Promise<{ organizationId: string }> };

async function catalogTaxCodeExists(organizationId: string, taxCode: string | null | undefined) {
  if (!taxCode) return true;
  const found = await prisma.enterpriseTaxCode.findFirst({
    where: { organizationId, code: taxCode, isActive: true },
    select: { id: true },
  });
  return Boolean(found);
}

export async function GET(req: Request, { params }: Params) {
  const startedAt = Date.now();
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CATALOG", action: "read" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const pageSize = Math.min(50, Math.max(5, Number(url.searchParams.get("pageSize") || 20) || 20));
  const search = url.searchParams.get("search")?.trim() || "";
  const dates = financeBusinessDateRange(req);
  if (!dates.ok) return dates.response;
  if (search.length > 120) return NextResponse.json({ error: "SEARCH_TOO_LONG", message: "Limitez la recherche à 120 caractères." }, { status: 400 });
  const itemType = url.searchParams.get("itemType")?.trim().toUpperCase() || "";
  const categoryId = url.searchParams.get("categoryId")?.trim() || "";
  const status = url.searchParams.get("status")?.trim().toUpperCase() || "";
  // Every filter except the view: the total of a view is the total of the list it opens.
  const searched: Prisma.EnterpriseCatalogItemWhereInput = {
    ...((dates.from || dates.to) ? { createdAt: { ...(dates.from ? { gte: dates.from } : {}), ...(dates.to ? { lte: dates.to } : {}) } } : {}),
    organizationId,
    archivedAt: null,
    ...(search ? { OR: [{ name: { contains: search, mode: "insensitive" } }, { code: { contains: search, mode: "insensitive" } }, { sku: { contains: search, mode: "insensitive" } }] } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(status ? { status } : {}),
  };
  const where: Prisma.EnterpriseCatalogItemWhereInput = { ...searched, ...(itemType ? { itemType } : {}) };
  const [items, total, products, services, tracked, units, categories, typeGroups] = await Promise.all([
    prisma.enterpriseCatalogItem.findMany({ where, orderBy: [{ name: "asc" }, { createdAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize, include: { category: { select: { id: true, code: true, name: true } }, unitOfMeasure: { select: { id: true, code: true, name: true, symbol: true, decimalScale: true } }, inventoryItems: { select: { id: true, minimumQuantity: true, reorderQuantity: true, lotTracking: true, expiryTracking: true } }, prices: { where: { archivedAt: null }, orderBy: { effectiveFrom: "desc" }, take: 8 } } }),
    prisma.enterpriseCatalogItem.count({ where }),
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, itemType: "PRODUCT", status: "ACTIVE" } }),
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, itemType: "SERVICE", status: "ACTIVE" } }),
    prisma.enterpriseCatalogItem.count({ where: { organizationId, archivedAt: null, trackInventory: true, status: "ACTIVE" } }),
    prisma.enterpriseUnitOfMeasure.findMany({ where: { organizationId, archivedAt: null, status: "ACTIVE" }, orderBy: { code: "asc" }, take: 100 }),
    prisma.enterpriseCatalogCategory.findMany({ where: { organizationId, archivedAt: null, status: "ACTIVE" }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 200 }),
    prisma.enterpriseCatalogItem.groupBy({ by: ["itemType"], where: searched, _count: { _all: true } }),
  ]);
  const viewTotals: Record<string, number> = Object.fromEntries([
    ["ALL", typeGroups.reduce((sum, group) => sum + group._count._all, 0)],
    ...typeGroups.map((group) => [group.itemType, group._count._all]),
  ]);
  const lotScope = await retailSitesForCapability(organizationId, session.userId, "MANAGE_STOCK").catch(() => null);
  const warehouses = lotScope ? await prisma.enterpriseWarehouse.findMany({
    where: { organizationId, archivedAt: null, status: "ACTIVE", ...(lotScope.isOwner ? {} : { siteId: { in: lotScope.siteIds } }) },
    orderBy: { name: "asc" }, take: 100, select: { id: true, name: true, code: true, site: { select: { name: true } } },
  }) : [];
  await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, domain: "catalog", page } });
  return NextResponse.json({ items, units, categories, warehouses, pagination: { page, pageSize, total, pageCount: Math.max(1, Math.ceil(total / pageSize)) }, metrics: { products, services, tracked }, viewTotals, canManage: access.canManage, canWrite: access.canWrite });
}

export async function POST(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-catalog-create:${session.userId}`), 120, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CATALOG", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = catalogItemCreateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "CATALOG_ITEM_INPUT_INVALID", req);
  if (!(await catalogTaxCodeExists(organizationId, parsed.data.taxCode))) {
    return NextResponse.json({ error: "CATALOG_TAX_CODE_INVALID", message: "Sélectionnez un code taxe actif de cette entreprise." }, { status: 400 });
  }
  try {
    const item = await createEnterpriseCatalogItem(organizationId, session.userId, parsed.data);
    await Promise.allSettled([
      writeAuditLog({ userId: session.userId, action: "ENTERPRISE_CATALOG_ITEM_CREATED", entity: "EnterpriseCatalogItem", entityId: item.id, request: req, metadata: { organizationId, itemType: item.itemType } }),
      writeApiLog({ request: req, statusCode: 201, userId: session.userId, startedAt, metadata: { organizationId, domain: "catalog" } }),
    ]);
    return NextResponse.json({ ok: true, item }, { status: 201 });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "CATALOG_ITEM_CREATE_FAILED", req);
  }
}

export async function PATCH(req: Request, { params }: Params) {
  const startedAt = Date.now();
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `enterprise-catalog-update:${session.userId}`), 180, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  const { organizationId } = await params;
  const access = await getEnterpriseCommonDomainAccess({ session, organizationId, moduleCode: "CATALOG", action: "write" });
  if (!access) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const raw = await req.json().catch(() => null) as (Record<string, unknown> & { itemId?: string }) | null;
  const entityId = typeof raw?.itemId === "string" ? raw.itemId : "";
  const parsed = catalogItemUpdateSchema.safeParse(raw);
  if (!entityId) return NextResponse.json({ error: "CATALOG_ITEM_REFERENCE_REQUIRED", message: "La référence de l’article est obligatoire." }, { status: 400 });
  if (!parsed.success) return enterpriseValidationErrorResponse(parsed.error, "CATALOG_ITEM_UPDATE_INPUT_INVALID", req);
  if (!(await catalogTaxCodeExists(organizationId, parsed.data.taxCode))) {
    return NextResponse.json({ error: "CATALOG_TAX_CODE_INVALID", message: "Sélectionnez un code taxe actif de cette entreprise." }, { status: 400 });
  }
  try {
    const entity = await updateEnterpriseCatalogItem(organizationId, entityId, session.userId, parsed.data);
    await writeAuditLog({ userId: session.userId, action: "ENTERPRISE_CATALOG_ITEM_UPDATED", entity: "EnterpriseCatalogItem", entityId, request: req, metadata: { organizationId } });
    await writeApiLog({ request: req, statusCode: 200, userId: session.userId, startedAt, metadata: { organizationId, action: "update" } });
    return NextResponse.json({ ok: true, entity });
  } catch (error) {
    return enterpriseDomainErrorResponse(error, "CATALOG_ITEM_UPDATE_FAILED", req);
  }
}
