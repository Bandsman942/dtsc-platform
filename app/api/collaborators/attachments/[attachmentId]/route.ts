import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { assertGroupMemberForSession } from "@/lib/collaboration";
import { createCollaborationMediaSignedUrl } from "@/lib/collaboration-media";
import { prisma } from "@/lib/prisma";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

type Params = { params: Promise<{ attachmentId: string }> };

export async function GET(req: Request, { params }: Params) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  const limited = await rateLimit(getRateLimitKey(req, `collaboration-attachment-read:${session.userId}`), 600, 60 * 60 * 1000);
  if (!limited.ok) return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  const { attachmentId } = await params;
  const attachment = await prisma.collaborationMessageAttachment.findFirst({ where: { id: attachmentId, status: "ACTIVE", deletedAt: null, message: { deletedAt: null, status: { notIn: ["DELETED", "ARCHIVED"] } } } });
  if (!attachment || !(await assertGroupMemberForSession(attachment.groupId, session))) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const url = await createCollaborationMediaSignedUrl(attachment.groupId, attachment.storageBucket, attachment.storagePath, 120);
  return NextResponse.json({ url, originalName: attachment.originalName, mimeType: attachment.mimeType, sizeBytes: attachment.sizeBytes }, { headers: { "Cache-Control": "private, no-store" } });
}
