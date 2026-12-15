import { classifyLegacyPublicationImage } from "@/lib/announcement-legacy-media";
import { downloadPublicPublicationImageFromSupabase } from "@/lib/supabase-storage";

type Params = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Params) {
  const { path } = await params;
  const storagePath = path.join("/");
  const hasVersionQuery = new URL(req.url).searchParams.has("v");

  if (!/^publications\/[A-Za-z0-9_-]{1,120}\/[a-f0-9-]{36}\.(?:png|jpg|webp)$/.test(storagePath)) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  try {
    const access = await classifyLegacyPublicationImage(storagePath);
    if (access === "denied") return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
    const image = await downloadPublicPublicationImageFromSupabase(storagePath);
    return new Response(image, {
      headers: {
        "Cache-Control": access === "private" ? "private, no-store" : "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-DTSC-Asset-Versioned": hasVersionQuery ? "1" : "0",
        "Content-Type": image.type || "image/webp",
      },
    });
  } catch (error) {
    console.error("Public publication image download failed", error);
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }
}
