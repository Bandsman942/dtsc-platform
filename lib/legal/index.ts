import { cookiesEn } from "@/lib/legal/cookies-en";
import { cookiesFr } from "@/lib/legal/cookies-fr";
import { privacyEn } from "@/lib/legal/privacy-en";
import { privacyFr } from "@/lib/legal/privacy-fr";
import { termsEn } from "@/lib/legal/terms-en";
import { termsFr } from "@/lib/legal/terms-fr";
import type { LegalDocument, LegalPageKey } from "@/lib/legal/types";
import type { PublicLocale } from "@/lib/public-locale";

/** The French text applies. Change it first, then the English one, in the same pull request. */
export const legalDocuments: Record<LegalPageKey, Record<PublicLocale, LegalDocument>> = {
  terms: { fr: termsFr, en: termsEn },
  privacy: { fr: privacyFr, en: privacyEn },
  cookies: { fr: cookiesFr, en: cookiesEn },
};
