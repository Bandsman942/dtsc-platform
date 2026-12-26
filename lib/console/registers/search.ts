import { UserRole } from "@prisma/client";
import { parseAdminRoleAccess } from "@/lib/admin-access";
import { getSession } from "@/lib/auth";
import { buildConsoleNavigation, getConsoleSectionAccess } from "@/lib/console/console-navigation";
import { consoleOrganizationWhere } from "@/lib/console/console-organizations";
import { normalizeConsoleSearch } from "@/lib/console/console-pagination";
import { getConsoleSectionHref, type ConsoleSectionId } from "@/lib/console/console-routes";
import { consoleUserWhere } from "@/lib/console/console-users";
import { isDtscInternalSession } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";
import { getAppSettings } from "@/lib/settings";

export type ConsoleSearchResult = { id: string; title: string; meta: string; status?: string; href: string };
export type ConsoleSearchGroup = { section: ConsoleSectionId; label: string; results: ConsoleSearchResult[]; more: string | null };

const LIMIT = 5;
const fold = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Each source belongs to one section: a person who cannot open the section gets no result from it, and no query runs. */
const sources: Partial<Record<ConsoleSectionId, (search: string) => Promise<ConsoleSearchResult[]>>> = {
  organizations: async (search) => (await prisma.organization.findMany({
    where: consoleOrganizationWhere({ search }), orderBy: [{ name: "asc" }, { id: "asc" }], take: LIMIT + 1,
    select: { id: true, name: true, status: true, city: true, country: true },
  })).map((item) => ({ id: item.id, title: item.name, meta: [item.city, item.country].filter(Boolean).join(" · "), status: item.status, href: getConsoleSectionHref("organizations", { search: item.name }) })),
  users: async (search) => (await prisma.user.findMany({
    where: consoleUserWhere({ search }), orderBy: [{ name: "asc" }, { id: "asc" }], take: LIMIT + 1,
    select: { id: true, name: true, email: true, status: true },
  })).map((item) => ({ id: item.id, title: item.name, meta: item.email, status: item.status, href: getConsoleSectionHref("users", { search: item.email }) })),
  support: async (search) => {
    const term = { contains: search, mode: "insensitive" as const };
    return (await prisma.supportTicket.findMany({
      where: { OR: [{ id: search }, { subject: term }, { user: { OR: [{ name: term }, { email: term }] } }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMIT + 1,
      select: { id: true, subject: true, status: true, user: { select: { name: true } } },
    })).map((item) => ({ id: item.id, title: item.subject, meta: item.user.name, status: item.status, href: getConsoleSectionHref("support", { ticketId: item.id }) }));
  },
  "site-messages": async (search) => {
    const term = { contains: search, mode: "insensitive" as const };
    return (await prisma.contactMessage.findMany({
      where: { OR: [{ name: term }, { companyName: term }, { email: term }, { subject: term }] },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMIT + 1,
      select: { id: true, name: true, companyName: true, subject: true },
    })).map((item) => ({ id: item.id, title: item.companyName || item.name, meta: item.subject, href: getConsoleSectionHref("site-messages", { message: item.id }) }));
  },
  content: async (search) => (await prisma.publicPublication.findMany({
    where: { archivedAt: null, title: { contains: search, mode: "insensitive" } }, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: LIMIT + 1,
    select: { id: true, title: true, published: true },
  })).map((item) => ({ id: item.id, title: item.title, meta: "", status: item.published ? "PUBLISHED" : "DRAFT", href: getConsoleSectionHref("content", { search: item.title }) })),
};

/** One search for the whole Console. The caller of the registers route already limits the number of requests. */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session || !isDtscInternalSession(session)) return Response.json({ error: "NOT_DTSC_INTERNAL" }, { status: session ? 403 : 401 });
  const user = { id: session.userId, role: session.role as UserRole };
  const allowedMap = await getConsoleSectionAccess(user, parseAdminRoleAccess((await getAppSettings()).adminRoleAccess));
  const params = new URL(req.url).searchParams;
  const { sections } = buildConsoleNavigation(allowedMap, "overview", params.get("locale"));
  if (!sections.length) return Response.json({ error: "SECTION_FORBIDDEN" }, { status: 403 });
  const search = normalizeConsoleSearch(params.get("search"));
  if (!search || search.length < 2) return Response.json({ sections: [], groups: [] });
  const groups: ConsoleSearchGroup[] = (await Promise.all(sections.flatMap(({ id, label }) => {
    const source = sources[id];
    return source ? [source(search).then((results) => ({
      section: id, label, results: results.slice(0, LIMIT),
      more: results.length > LIMIT ? getConsoleSectionHref(id, { search }) : null,
    }))] : [];
  }))).filter((group) => group.results.length);
  const term = fold(search).replace(/[^a-z0-9]+/g, " ").trim();
  // A section answers to the start of a word: « ma » finds « Maturité », not « Demandes ».
  return Response.json({ sections: sections.filter((section) => term && fold(` ${section.label} ${section.description}`).replace(/[^a-z0-9]+/g, " ").includes(` ${term}`)), groups });
}
