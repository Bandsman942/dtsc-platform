/** What a person may do with a document. The list, the record and the server read the same rules. */
export type DocumentRights = { /** Takes part in the module: whoever may create a document. */ submit: boolean; manage: boolean };
export type DocumentStanding = { createdByUserId: string; ownerUserId: string | null; visibility: string; departmentId: string | null; currentVersion: number; archivedAt: Date | string | null };
export type DocumentReader = { userId: string; departmentId: string | null; /** What was shared with this person on this document. */ grant: string | null };
export const DOCUMENT_ACTIONS = ["OPEN", "UPLOAD", "SHARE", "EDIT", "LINK", "ARCHIVE", "RESTORE"] as const;
export type DocumentAction = (typeof DOCUMENT_ACTIONS)[number];

/** Its author and the person in charge: they decide who sees it. */
export const holdsDocument = (document: Pick<DocumentStanding, "createdByUserId" | "ownerUserId">, userId: string) => document.createdByUserId === userId || document.ownerUserId === userId;
/** Changes what it says and adds a version. Who sees it stays with whoever holds it. */
export const mayEditDocument = (document: DocumentStanding, reader: DocumentReader, rights: DocumentRights) =>
  !document.archivedAt && (rights.manage || (rights.submit && (holdsDocument(document, reader.userId) || reader.grant === "EDIT")));
export const mayShareDocument = (document: DocumentStanding, reader: DocumentReader, rights: DocumentRights) =>
  !document.archivedAt && (rights.manage || (rights.submit && holdsDocument(document, reader.userId)));

function mayOpenFile(document: DocumentStanding, reader: DocumentReader, rights: DocumentRights) {
  if (document.archivedAt || document.currentVersion < 1) return false;
  return rights.manage || holdsDocument(document, reader.userId) || ["DOWNLOAD", "EDIT"].includes(reader.grant || "")
    || document.visibility === "ORGANIZATION" || (document.visibility === "DEPARTMENT" && Boolean(document.departmentId) && document.departmentId === reader.departmentId);
}
export function documentActions(document: DocumentStanding, reader: DocumentReader, rights: DocumentRights): DocumentAction[] {
  const edit = mayEditDocument(document, reader, rights), share = mayShareDocument(document, reader, rights);
  const may: Record<DocumentAction, boolean> = {
    OPEN: mayOpenFile(document, reader, rights), UPLOAD: edit, SHARE: share, EDIT: edit, LINK: share,
    ARCHIVE: rights.manage && !document.archivedAt, RESTORE: rights.manage && Boolean(document.archivedAt),
  };
  return DOCUMENT_ACTIONS.filter((action) => may[action]);
}

export const DOCUMENT_EXPIRY_DAYS = 30;
/** Where the last day of a document stands, for the day that the company lives. Both are written YYYY-MM-DD. */
export function documentExpiry(expiresDay: string | null, today: string) {
  if (!expiresDay) return null;
  const days = Math.round((Date.parse(`${expiresDay}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  return { days, state: days < 0 ? "EXPIRED" as const : days <= DOCUMENT_EXPIRY_DAYS ? "SOON" as const : "LATER" as const };
}
