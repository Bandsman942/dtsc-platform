import type { Prisma } from "@prisma/client";

/**
 * Versions of assistant conversation messages (design 3.0, lot 8 1/4, #1479).
 *
 * A message that is regenerated (an answer) or edited (a question) keeps its
 * row. The new version points to the first version through `versionOfId`.
 * Only one version of a slot is displayed at a time: every message of the
 * versions that are not displayed carries `supersededAt`, and
 * `supersededBranchOfId` names the version whose branch it belongs to.
 *
 * - Setting a version aside hides it and every displayed message after it.
 * - Showing a version again restores exactly the messages that were hidden
 *   with it, so what followed it comes back as it was.
 * - Rows without these columns (all history before this release) are simply
 *   displayed, in creation order, as before.
 *
 * The model only ever receives displayed messages (`supersededAt: null`).
 */

export type MessageVersionTable = "Message" | "EnterpriseAiMessage";
export type MessageVersionRow = { id: string; versionOfId: string | null; createdAt: Date };
export type MessageVersion = { index: number; total: number; previousId: string | null; nextId: string | null };

type Tx = Prisma.TransactionClient;

export const displayedMessage = { supersededAt: null } as const;

export function versionGroupId(row: Pick<MessageVersionRow, "id" | "versionOfId">) {
  return row.versionOfId ?? row.id;
}

/** Version navigation (« ‹ 2/3 › ») for each displayed message that has several versions. */
export function describeMessageVersions(displayed: MessageVersionRow[], members: MessageVersionRow[]) {
  const groups = new Map<string, MessageVersionRow[]>();
  for (const member of members) {
    const key = versionGroupId(member);
    const list = groups.get(key) || [];
    if (!list.some((item) => item.id === member.id)) list.push(member);
    groups.set(key, list);
  }
  const result = new Map<string, MessageVersion>();
  for (const message of displayed) {
    const group = [...(groups.get(versionGroupId(message)) || [])];
    if (!group.some((item) => item.id === message.id)) group.push(message);
    if (group.length < 2) continue;
    group.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
    const position = group.findIndex((item) => item.id === message.id);
    result.set(message.id, {
      index: position + 1,
      total: group.length,
      previousId: group[position - 1]?.id ?? null,
      nextId: group[position + 1]?.id ?? null,
    });
  }
  return result;
}

/** All versions of the groups of these displayed messages, for {@link describeMessageVersions}. */
export function versionMembersWhere(conversationId: string, displayed: Array<Pick<MessageVersionRow, "id" | "versionOfId">>) {
  const groupIds = Array.from(new Set(displayed.filter((row) => row.versionOfId).map(versionGroupId)));
  if (!groupIds.length) return null;
  return { conversationId, OR: [{ id: { in: groupIds } }, { versionOfId: { in: groupIds } }] };
}

function setAside(tx: Tx, table: MessageVersionTable, input: { conversationId: string; from: { id: string; createdAt: Date }; now: Date }) {
  const where = { conversationId: input.conversationId, supersededAt: null, createdAt: { gte: input.from.createdAt } };
  const data = { supersededAt: input.now, supersededBranchOfId: input.from.id };
  return table === "Message" ? tx.message.updateMany({ where, data }) : tx.enterpriseAiMessage.updateMany({ where, data });
}

function restore(tx: Tx, table: MessageVersionTable, input: { conversationId: string; versionId: string }) {
  const where = { conversationId: input.conversationId, supersededBranchOfId: input.versionId };
  const data = { supersededAt: null, supersededBranchOfId: null };
  return table === "Message" ? tx.message.updateMany({ where, data }) : tx.enterpriseAiMessage.updateMany({ where, data });
}

/** Hide a displayed message and what follows it, before its new version is written in the same transaction. */
export async function setMessageVersionAside(tx: Tx, table: MessageVersionTable, input: { conversationId: string; message: { id: string; createdAt: Date }; now?: Date }) {
  await setAside(tx, table, { conversationId: input.conversationId, from: input.message, now: input.now ?? new Date() });
}

export type SelectVersionResult = { status: "ok" } | { status: "missing" } | { status: "displayed" } | { status: "conflict" };

/** Show another version of a slot: the displayed version and its followers go aside, the chosen one comes back with its own. */
export async function selectMessageVersion(tx: Tx, table: MessageVersionTable, input: { conversationId: string; messageId: string }): Promise<SelectVersionResult> {
  const select = { id: true, versionOfId: true, createdAt: true, supersededAt: true, supersededBranchOfId: true } as const;
  const target = table === "Message"
    ? await tx.message.findFirst({ where: { id: input.messageId, conversationId: input.conversationId }, select })
    : await tx.enterpriseAiMessage.findFirst({ where: { id: input.messageId, conversationId: input.conversationId, deletedAt: null }, select });
  if (!target) return { status: "missing" };
  if (!target.supersededAt) return { status: "displayed" };
  if (target.supersededBranchOfId !== target.id) return { status: "conflict" };
  const groupId = versionGroupId(target);
  const activeWhere = { conversationId: input.conversationId, supersededAt: null, OR: [{ id: groupId }, { versionOfId: groupId }] };
  const active = table === "Message"
    ? await tx.message.findFirst({ where: activeWhere, select, orderBy: { createdAt: "desc" } })
    : await tx.enterpriseAiMessage.findFirst({ where: { ...activeWhere, deletedAt: null }, select, orderBy: { createdAt: "desc" } });
  if (!active) return { status: "conflict" };
  await setAside(tx, table, { conversationId: input.conversationId, from: active, now: new Date() });
  await restore(tx, table, { conversationId: input.conversationId, versionId: target.id });
  return { status: "ok" };
}
