import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { canReadUserAvatar } from "@/lib/avatar-access";
import { readSharedProfileMedia } from "@/lib/profile/media-read";
import { prisma } from "@/lib/prisma";
import { downloadProfileAvatarFromSupabase } from "@/lib/supabase-storage";

export const runtime = "nodejs";

// Denials also depend on identity and consent; never cache a previous refusal.
const privateHeaders = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };
const missing = (error = "Avatar not found") => NextResponse.json({ error }, { status: 404, headers: privateHeaders });

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const kind = new URL(req.url).searchParams.get("kind");
  if (kind === "cover" || kind === "shared-avatar") return readSharedProfileMedia(id, kind);
  if (kind !== null) return missing("NOT_FOUND");
  const session = await getSession();
  const user = await prisma.user.findUnique({
    where: { id },
    select: {
      avatarStoragePath: true,
      status: true,
      publicProfileConsent: true,
    },
  });

  if (!user?.avatarStoragePath || user.status !== "ACTIVE" || !user.avatarStoragePath.startsWith("avatars/" + id + "/")) {
    return missing();
  }

  const canRead = await canReadUserAvatar({
    viewerUserId: session?.userId,
    targetUserId: id,
    publicProfileConsent: user.publicProfileConsent,
  });
  if (!canRead) {
    return missing();
  }

  try {
    const avatar = await downloadProfileAvatarFromSupabase(user.avatarStoragePath);
    if (!["image/jpeg", "image/png", "image/webp"].includes(avatar.type) || avatar.size > 850 * 1024) return missing("Avatar unavailable");
    return new Response(avatar, {
      headers: {
        "Content-Type": avatar.type || "image/webp",
        ...privateHeaders,
      },
    });
  } catch {
    return missing("Avatar unavailable");
  }
}
