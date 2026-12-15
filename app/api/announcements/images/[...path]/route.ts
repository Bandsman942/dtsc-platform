import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { announcementOwnWhere, announcementVisibilityWhere } from "@/lib/announcement-access";
import { parseAnnouncementImagePath, downloadAnnouncementImage } from "@/lib/announcement-images";
import { getActiveOrganizationId } from "@/lib/organizations";
import { prisma } from "@/lib/prisma";

export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const image = parseAnnouncementImagePath((await params).path);
  if (!image) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const ownContext = image.uploaderId === session.userId && (image.context === "global" || image.context === "org-" + getActiveOrganizationId(session));
  if (!ownContext) {
    const linked = await prisma.announcementMedia.findFirst({ where: { storagePath: image.storagePath, OR: [{ status: "ACTIVE", deletedAt: null, announcement: announcementVisibilityWhere(session) }, { announcement: announcementOwnWhere(session) }] }, select: { id: true } });
    if (!linked) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  try {
    const blob = await downloadAnnouncementImage(image.storagePath);
    return new NextResponse(blob, { headers: { "Content-Type": blob.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" } });
  } catch {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
}
