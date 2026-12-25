import { z } from "zod";

/** Rules of the messages sent from the public site (#1393). No database and no network here. */
export const contactMessageViews = ["new", "handled", "unsent", "all"] as const;
export type ContactMessageView = (typeof contactMessageViews)[number];
export const contactMessageView = (value?: string | null): ContactMessageView => contactMessageViews.find((view) => view === value) ?? "new";

export const CONTACT_NOTE_MAX = 500;
/** An email still "in progress" after this delay never left: the server stopped before the answer. */
export const EMAIL_STALE_MS = 5 * 60 * 1000;

export const contactMessageActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("HANDLE"), id: z.string().min(1).max(60), note: z.string().trim().max(CONTACT_NOTE_MAX).optional() }),
  z.object({ action: z.literal("REOPEN"), id: z.string().min(1).max(60) }),
  z.object({ action: z.literal("RESEND"), id: z.string().min(1).max(60) }),
  z.object({ action: z.literal("HANDLE_ALL"), before: z.iso.datetime(), search: z.string().max(120).optional() }),
]);

export type EmailState = { emailStatus: string | null; emailTriedAt: Date | null };
export type EmailError = "NOT_CONFIGURED" | "REFUSED" | "UNREACHABLE";

export const emailUnsent = ({ emailStatus, emailTriedAt }: EmailState, now = Date.now()) =>
  emailStatus === "FAILED" || (emailStatus === "PENDING" && (!emailTriedAt || now - emailTriedAt.getTime() > EMAIL_STALE_MS));

/** The technical reason stays in the server logs. The Console only needs to know who can act. */
export function emailErrorOf(reason: string | undefined): EmailError {
  if (/not configured|incomplete|missing/i.test(reason ?? "")) return "NOT_CONFIGURED";
  return /status \d{3}/i.test(reason ?? "") ? "REFUSED" : "UNREACHABLE";
}

/** International digits of a number typed by a visitor. A number without a country code is read as Congolese. */
export function visitorPhone(value: string | null) {
  const typed = (value ?? "").trim();
  if (!typed) return null;
  const digits = typed.replace(/\D/g, "");
  const international = /^\(?\s*\+/.test(typed) ? digits : digits.startsWith("00") ? digits.slice(2) : null;
  if (international) return international.length >= 8 && international.length <= 15 ? international : null;
  if (/^243\d{9}$/.test(digits)) return digits;
  return /^0?[89]\d{8}$/.test(digits) ? `243${digits.slice(-9)}` : null;
}

export type ReplyWay = { kind: "phone" | "whatsapp" | "email"; href: string; value: string };

/** Every way to answer this visitor. The first words are ready, the rest is written by the person who answers. */
export function replyWays({ name, email, phone, subject, source }: { name: string; email: string | null; phone: string | null; subject: string; source: string }): ReplyWay[] {
  const english = source.endsWith("-en");
  const greeting = english ? `Hello ${name}, this is DTSC. You wrote to us: “${subject}”.` : `Bonjour ${name}, ici DTSC. Vous nous avez écrit : « ${subject} ».`;
  const number = visitorPhone(phone);
  const dial = number ? `+${number}` : (phone ?? "").replace(/\D/g, "");
  const ways: ReplyWay[] = [];
  if (phone && dial.length >= 6) ways.push({ kind: "phone", href: `tel:${dial}`, value: phone });
  if (phone && number) ways.push({ kind: "whatsapp", href: `https://wa.me/${number}?text=${encodeURIComponent(greeting)}`, value: phone });
  if (email) ways.push({ kind: "email", href: `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent(english ? `Your message to DTSC: ${subject}` : `Votre message à DTSC : ${subject}`)}&body=${encodeURIComponent(`${greeting}\n\n`)}`, value: email });
  return ways;
}
