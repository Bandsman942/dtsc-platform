import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { getDtscIdentity } from "@/lib/identity/get-dtsc-identity";
import { prisma } from "@/lib/prisma";
import { publicContactSchema } from "@/lib/validators";
import { sendZohoMailWebhook } from "@/lib/zoho-mail";
import { getRateLimitKey, rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Contacts for the offline page of the installed app. Everything here is already on the public site. */
export async function GET() {
  const { fullName, sloganFr, email, whatsapp, website } = await getDtscIdentity();
  return NextResponse.json({ fullName, slogan: sloganFr, email, whatsapp, website }, { headers: { "Cache-Control": "public, max-age=300" } });
}

export async function POST(req: Request) {
  const limiter = await rateLimit(getRateLimitKey(req, "public:contact"), 6, 60 * 60 * 1000);
  if (!limiter.ok) {
    return NextResponse.json(
      { error: "Too many contact requests", resetAt: new Date(limiter.resetAt).toISOString() },
      { status: 429 }
    );
  }

  const body = publicContactSchema.safeParse(await req.json());
  if (!body.success) {
    return NextResponse.json({ error: "Invalid contact request" }, { status: 400 });
  }

  const contactMessage = await prisma.contactMessage.create({
    data: {
      name: body.data.name,
      email: body.data.email || null,
      phone: body.data.phone || null,
      companyName: body.data.companyName || null,
      subject: body.data.subject,
      message: body.data.message,
      source: body.data.source || "landing",
    },
  });

  const zoho = await sendZohoMailWebhook({
    subject: body.data.subject,
    to: [env.DTSC_CONTACT_EMAIL],
    fromName: body.data.name,
    fromEmail: body.data.email || undefined,
    replyTo: body.data.email || undefined,
    source: body.data.source || "landing-contact",
    message: [
      body.data.message,
      "",
      "Coordonnées visiteur:",
      `Nom: ${body.data.name}`,
      `Email: ${body.data.email || "Non renseigné"}`,
      `Téléphone: ${body.data.phone || "Non renseigné"}`,
      `Entreprise: ${body.data.companyName || "Non renseignée"}`,
      `ID message: ${contactMessage.id}`,
    ].join("\n"),
  }).catch((error) => ({ sent: false, reason: error instanceof Error ? error.message : "Zoho webhook failed" }));

  return NextResponse.json({ ok: true, zoho });
}
