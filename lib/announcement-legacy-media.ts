import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { announcementOwnWhere, announcementVisibilityWhere } from "@/lib/announcement-access";
import { legacyAnnouncementImagePaths } from "@/lib/rich-content";

/** Registry lookup is indexed. Only known historical announcement paths need authorization queries. */
export async function classifyLegacyPublicationImage(storagePath: string): Promise<"public" | "private" | "denied"> {
  const registered = await prisma.announcementLegacyAsset.findUnique({ where: { storagePath }, select: { sharedPublic: true } });
  if (!registered) return "public";
  const content = { contains: "/api/public/publication-images/" + storagePath };
  if (registered.sharedPublic) {
    const candidates = await prisma.publicPublication.findMany({ where: { published: true, content }, select: { content: true } });
    if (candidates.some((item) => legacyAnnouncementImagePaths(item.content).includes(storagePath))) return "public";
  }
  const session = await getSession();
  if (!session) return "denied";
  const [readable, ownRevision] = await Promise.all([
    prisma.announcement.findMany({ where: { AND: [{ content }, { OR: [announcementVisibilityWhere(session), announcementOwnWhere(session)] }] }, select: { content: true } }),
    prisma.announcementRevision.findMany({ where: { content, announcement: announcementOwnWhere(session) }, select: { content: true } }),
  ]);
  return [...readable, ...ownRevision].some((item) => legacyAnnouncementImagePaths(item.content).includes(storagePath)) ? "private" : "denied";
}
