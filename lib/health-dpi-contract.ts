/** Clinical scope is separate from module read, and record classification is
 * enforced even for a clinician. Unknown classifications fail closed. */
export type DpiAccess = {
  canViewSensitive: boolean;
  canManageConfidentialNotes: boolean;
  canViewDirectorNotes: boolean;
};
export function dpiLevels(access: DpiAccess): string[] {
  if (!access.canViewSensitive) return [];
  return ["MEDICAL_STANDARD", ...(access.canManageConfidentialNotes ? ["MEDICAL_RESTRICTED"] : []),
    ...(access.canManageConfidentialNotes && access.canViewDirectorNotes ? ["HIGHLY_CONFIDENTIAL"] : [])];
}
export function dpiNoteVisibility(access: DpiAccess): string[] {
  return access.canViewSensitive && access.canManageConfidentialNotes
    ? ["MEDICAL_TEAM", ...(access.canViewDirectorNotes ? ["MEDICAL_DIRECTOR_ONLY"] : [])] : [];
}
export const DPI_PAGE_SIZE = 15;
export const DPI_SOURCES = ["stay", "consultation", "laboratory", "pharmacy", "document", "history", "allergy", "treatment", "alert", "note", "event"] as const;
export type DpiSource = typeof DPI_SOURCES[number];
export type DpiCursor = { date: string; kind: DpiSource; id: string };
export type DpiEntry = DpiCursor & { reference?: string; title?: string; description?: string | null; status?: string; detail?: string | null };
export function decodeDpiCursor(value: string | null): DpiCursor | null {
  if (value === null) return null;
  if (value.length > 800) throw new Error("INVALID_CURSOR");
  const data: unknown = JSON.parse(value);
  if (!data || typeof data !== "object") throw new Error("INVALID_CURSOR");
  const { date, kind, id } = data as DpiCursor;
  if (typeof date !== "string" || typeof kind !== "string" || typeof id !== "string" || !id || id.length > 128 ||
    !DPI_SOURCES.includes(kind) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString() !== date) throw new Error("INVALID_CURSOR");
  return { date, kind, id };
}
export function compareDpiEntries(a: DpiCursor, b: DpiCursor) {
  if (a.date !== b.date) return a.date > b.date ? -1 : 1;
  const rank = DPI_SOURCES.indexOf(a.kind) - DPI_SOURCES.indexOf(b.kind);
  return rank || (a.id === b.id ? 0 : a.id > b.id ? -1 : 1);
}
