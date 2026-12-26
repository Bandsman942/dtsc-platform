import type { Prisma } from "@prisma/client";
import { ACCOUNT_CONSENT_TYPE, ACCOUNT_LEGAL_DOCUMENT_VERSION, accountConsentStatement, digestAccountConsentStatement, type AccountConsentLocale } from "@/lib/account-consent";
import { getPublicUrl } from "@/lib/domains";
import { legalChanges } from "@/lib/legal/changes";
import { prisma } from "@/lib/prisma";

/** What the sign-up page and the notice show: the sentence, with the address of each text. */
export function consentForScreen(locale: AccountConsentLocale) {
  const { text, parts } = accountConsentStatement(locale);
  return { text, parts: parts.map((part) => ({ text: part.text, href: part.path && getPublicUrl(part.path) })) };
}

/** Single place that writes a proof. A proof is added, never changed. */
export function consentProof(userId: string, locale: AccountConsentLocale, source: "ACCOUNT_SIGN_UP" | "ACCOUNT_LEGAL_UPDATE") {
  const consent = accountConsentStatement(locale);
  return {
    userId, consentType: ACCOUNT_CONSENT_TYPE, documentVersion: consent.version, locale, source,
    statementDigest: digestAccountConsentStatement(consent.text),
    metadataJson: { statement: consent.text, termsPath: consent.termsPath, privacyPath: consent.privacyPath },
  } satisfies Prisma.AccountConsentRecordUncheckedCreateInput;
}

/** The last agreement of the account, and what changed since. An account created by an administrator has none. */
export async function accountLegalState(userId: string, locale: AccountConsentLocale) {
  const last = await prisma.accountConsentRecord.findFirst({
    where: { userId, consentType: ACCOUNT_CONSENT_TYPE },
    orderBy: { documentVersion: "desc" },
    select: { documentVersion: true, acceptedAt: true },
  });
  const upToDate = last?.documentVersion === ACCOUNT_LEGAL_DOCUMENT_VERSION;
  return {
    version: ACCOUNT_LEGAL_DOCUMENT_VERSION,
    accepted: last ? { version: last.documentVersion, at: last.acceptedAt.toISOString() } : null,
    upToDate,
    // Nothing "changed" for someone who never agreed: the notice asks for a first agreement.
    changes: upToDate || !last ? [] : legalChanges.filter(({ version }) => version > last.documentVersion).map((change) => ({ version: change.version, points: change[locale] })),
  };
}
export type AccountLegalState = Awaited<ReturnType<typeof accountLegalState>>;
