import type { InternalRegisterSection } from "@/lib/console/internal-register-page";
import { DEPARTMENT_VIEWS } from "@/lib/console/registers/catalog";
import { prisma } from "@/lib/prisma";

export type RecordEvent = {
  id: string; at: string; by: string | null;
  kind: "created" | "updated" | "archived" | "restored" | "canceled" | "exited" | "status" | "deleted";
  /** Names of the fields, never their values. */
  fields: string[]; from: string | null; to: string | null; reason: string | null;
};

const LIMIT = 30;
const text = (value: unknown) => typeof value === "string" && value ? value : null;
const KINDS: Array<[RegExp, RecordEvent["kind"]]> = [[/_CREATED$/, "created"], [/_ARCHIVED$/, "archived"], [/_RESTORED$/, "restored"], [/_CANCELED$/, "canceled"], [/_EXITED$/, "exited"], [/_DELETED$/, "deleted"], [/_UPDATED$/, "updated"]];

/** Who changed a record, when, and which fields: from the audit log, and from the moves made in « Activités ». */
export async function recordHistory(section: InternalRegisterSection, register: string, id: string): Promise<RecordEvent[]> {
  const objectType = DEPARTMENT_VIEWS[section].find((view) => view.id === register)?.register?.checklist;
  const [logs, moves] = await Promise.all([
    prisma.auditLog.findMany({
      where: { entity: register, entityId: id, result: "SUCCESS" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMIT,
      select: { id: true, action: true, createdAt: true, metadata: true, user: { select: { name: true } } },
    }),
    objectType ? prisma.operationalStatusTransition.findMany({
      where: { objectType, objectId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: LIMIT,
      select: { id: true, createdAt: true, fromStatus: true, toStatus: true, reason: true, actorUserId: true },
    }) : [],
  ]);
  const authors = new Map((moves.length ? await prisma.user.findMany({ where: { id: { in: [...new Set(moves.map(({ actorUserId }) => actorUserId).filter((value): value is string => Boolean(value)))] } }, select: { id: true, name: true } }) : []).map((user) => [user.id, user.name]));
  const events: RecordEvent[] = [
    ...logs.flatMap((log): RecordEvent[] => {
      const kind = KINDS.find(([pattern]) => pattern.test(log.action))?.[1];
      if (!kind) return [];
      const data = log.metadata && typeof log.metadata === "object" && !Array.isArray(log.metadata) ? log.metadata as Record<string, unknown> : {};
      return [{
        id: log.id, at: log.createdAt.toISOString(), by: log.user?.name ?? null, kind,
        // Lines written before #1512 held the form: its names are kept, its values are not read.
        fields: Array.isArray(data.fields) ? data.fields.filter((field): field is string => typeof field === "string") : [],
        from: text(data.fromStatus), to: text(data.toStatus), reason: text(data.reason),
      }];
    }),
    ...moves.map((move): RecordEvent => ({ id: move.id, at: move.createdAt.toISOString(), by: move.actorUserId ? authors.get(move.actorUserId) ?? null : null, kind: "status", fields: [], from: move.fromStatus, to: move.toStatus, reason: move.reason })),
  ];
  return events.sort((a, b) => b.at.localeCompare(a.at)).slice(0, LIMIT);
}
