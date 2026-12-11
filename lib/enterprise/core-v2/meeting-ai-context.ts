import type { Prisma } from "@prisma/client";
import { enterpriseMeetingVisibilityWhere } from "@/lib/enterprise/core-v2/access";
import { meetingIdFromCoordinationLink, workCoordinationDeepLink } from "@/lib/standard-work-coordination/deep-links";
import { loadVisibleMeetingDocuments } from "@/lib/standard-work-coordination/meeting-coordination";

type Scope = { organizationId: string; userId: string; canSeeAll: boolean; search?: string; meetingLink?: string; includeWrittenExchanges: boolean; includeLinkedDocuments?: boolean; documentAccess?: { canRead: boolean; canManage: boolean }; limit: number };
// Explicit, literal title lookup. All joins start from meetings in the caller's
// canonical tenant/visibility scope. Never use group-wide chat or private notes.
export async function readMeetingContext(db: Prisma.TransactionClient, scope: Scope) {
  const search = scope.search?.trim() || "";
  const exactId = scope.meetingLink === undefined ? null : meetingIdFromCoordinationLink(scope.meetingLink);
  if (scope.meetingLink !== undefined ? (!exactId || scope.search !== undefined) : (search.length < 3 || search.length > 160)) throw new Error("MEETING_SEARCH_INVALID");
  const limit = Math.max(1, Math.min(5, scope.limit));
  // Escape PostgreSQL LIKE metacharacters so the query remains literal.
  const literal = search.replace(/[\\%_]/g, character => "\\" + character);
  const visibility = enterpriseMeetingVisibilityWhere(scope);
  const rows = await db.enterpriseMeeting.findMany({
    where: { ...visibility, ...(exactId ? { id: exactId } : { title: { contains: literal, mode: "insensitive" as const } }) },
    orderBy: [{ startAt: "desc" }, { id: "desc" }], take: limit + 1,
    select: { id: true, title: true, agenda: true, startAt: true, endAt: true, status: true, locationMode: true },
  });
  const matches = rows.slice(0, limit);
  // Ambiguous lookup only returns the matching register; do not collect all
  // conversations. Ask the human for the exact title or date to narrow it.
  if (rows.length !== 1) return { ambiguous: rows.length > 1, truncated: rows.length > limit, matches: matches.map(({ id, ...meeting }) => ({ ...meeting, sourceLink: workCoordinationDeepLink("MEETING", id) })), detail: null, meetingIds: matches.map(row => row.id) };
  const meeting = matches[0];
  const where = { organizationId: scope.organizationId, meetingId: meeting.id };
  const [agenda, minutes, decisions, comments, documents] = await Promise.all([
    db.enterpriseMeetingAgendaItem.findMany({ where, orderBy: [{ position: "asc" }, { id: "asc" }], take: 13, select: { title: true, description: true, status: true, durationMinutes: true } }),
    db.enterpriseMeetingMinutesVersion.findFirst({ where: { ...where, status: "PUBLISHED", publishedAt: { not: null } }, orderBy: { versionNumber: "desc" }, select: { versionNumber: true, content: true, publishedAt: true } }),
    db.enterpriseMeetingDecision.findMany({ where, orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 9, select: { title: true, description: true, decidedAt: true } }),
    scope.includeWrittenExchanges ? db.enterpriseOperationalComment.findMany({ where: { organizationId: scope.organizationId, entityType: "EnterpriseMeeting", entityId: meeting.id, visibility: "INTERNAL", deletedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 9, select: { content: true, createdAt: true } }) : Promise.resolve([]),
    scope.includeLinkedDocuments && scope.documentAccess?.canRead ? loadVisibleMeetingDocuments(db, { organizationId: scope.organizationId, meetingId: meeting.id, userId: scope.userId, access: scope.documentAccess }) : Promise.resolve(null),
  ]);
  const { id, ...record } = meeting;
  return { ambiguous: false, truncated: false, matches: [{ ...record, sourceLink: workCoordinationDeepLink("MEETING", id) }], meetingIds: [id], detail: {
    sourceLink: workCoordinationDeepLink("MEETING", id),
    agenda: agenda.slice(0, 12), agendaTruncated: agenda.length > 12,
    publishedMinutes: minutes, decisions: decisions.slice(0, 8), decisionsTruncated: decisions.length > 8,
    writtenExchanges: scope.includeWrittenExchanges ? comments.slice(0, 8) : null,
    writtenExchangesTruncated: comments.length > 8,
    writtenExchangesSource: scope.includeWrittenExchanges ? "MEETING_OPERATIONAL_COMMENTS_ONLY" : null,
    linkedDocuments: documents ? documents.rows.slice(0, 8).map(document => ({ title: document.title, currentVersion: document.currentVersion, updatedAt: document.updatedAt, sourceLink: workCoordinationDeepLink("DOCUMENT", document.id) })) : null,
    linkedDocumentsNonExhaustive: documents !== null,
    linkedDocumentsTruncated: Boolean(documents && (documents.truncated || documents.rows.length > 8)),
    // The assistant can suggest text only; human approval and normal ERP
    // actions are still necessary. Comments are not proof of adopted decisions.
    draftSuggestionsOnly: true,
  } };
}
