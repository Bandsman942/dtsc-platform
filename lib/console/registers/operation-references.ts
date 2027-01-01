import { requireAdminBlockAccess } from "@/lib/admin-api";
import { normalizeConsoleSearch } from "@/lib/console/console-pagination";
import { prisma } from "@/lib/prisma";

type Reference = { id: string; title: string };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const field = params.get("field");
  const linked = field === "linkedEntityId";
  const destination = await requireAdminBlockAccess(linked ? "la" : "sco");
  if (destination.response) return destination.response;
  const query = normalizeConsoleSearch(params.get("search"));
  if (!query || query.length < 2) return Response.json({ options: [] });
  const term = { contains: query, mode: "insensitive" as const };
  const args = {
    where: { status: { not: "ARCHIVED" }, OR: [{ title: term }, { id: term }] },
    select: { id: true, title: true },
    orderBy: [{ updatedAt: "desc" as const }, { id: "asc" as const }],
    take: 25,
  };
  async function options(source: "mpo" | "cto" | "coo" | "sco" | "hrCfo", load: () => Promise<Reference[]>, prefix = "") {
    const permission = await requireAdminBlockAccess(source);
    if (permission.response) return [];
    return (await load()).map(({ id, title }) => ({
      value: prefix + id, label: prefix ? source.toUpperCase() + " · " + title : title,
    }));
  }
  const groups = await Promise.all([
    linked || field === "relatedProjectId" ? options("mpo", () => prisma.mpoProject.findMany(args), linked ? "MPO_PROJECT:" : "") : [],
    linked || field === "relatedTechnicalProjectId" ? options("cto", () => prisma.ctoTechnicalProject.findMany(args), linked ? "CTO_PROJECT:" : "") : [],
    linked ? options("sco", () => prisma.scoPurchaseRequest.findMany(args), "SCO_PURCHASE:") : [],
    field === "relatedTaskId" ? options("coo", () => prisma.cooTask.findMany(args)) : [],
    field === "relatedBudgetId" ? options("hrCfo", async () => {
      const rows = await prisma.hrcfoBudget.findMany({
        where: { status: { notIn: ["CLOSED", "ARCHIVED"] }, OR: [{ name: term }, { id: term }] },
        select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 25,
      });
      return rows.map(({ id, name }) => ({ id, title: name }));
    }) : [],
  ]);
  return Response.json({ options: groups.flat() }, { headers: { "Cache-Control": "private, no-store" } });
}
