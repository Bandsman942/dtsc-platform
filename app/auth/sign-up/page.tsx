import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountProductShell } from "@/components/auth/account-product-shell";
import { AuthForm } from "@/components/auth/auth-form";
import { accountConsentStatement } from "@/lib/account-consent";
import { getSession } from "@/lib/auth";
import { resolveValidatedAccountLandingRedirect } from "@/lib/auth/account-landing-redirect";
import { getCurrentHostType, getPublicUrl } from "@/lib/domains";
import { isDtscInternalSession } from "@/lib/organizations";
import { accountCopy } from "@/lib/public-i18n/account";
import { getPreferredPublicLocale } from "@/lib/public-locale";

export default async function SignUpPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [session, requestHeaders, params] = await Promise.all([getSession(), headers(), searchParams]);
  const destination = resolveValidatedAccountLandingRedirect(session, params);
  if (destination) redirect(destination);
  const currentHostType = getCurrentHostType(requestHeaders.get("host"));
  const uiLocale = await getPreferredPublicLocale();
  const { eyebrow, title, description } = accountCopy[uiLocale].signUp;
  const statement = accountConsentStatement(uiLocale);
  const consent = { text: statement.text, parts: statement.parts.map(({ text, path }) => ({ text, href: path && getPublicUrl(path) })) };
  return (
    <AccountProductShell
      locale={uiLocale}
      eyebrow={eyebrow}
      title={title}
      description={description}
      currentHostType={currentHostType}
      session={session}
      isDtscInternal={isDtscInternalSession(session)}
    >
      <Suspense><AuthForm mode="sign-up" uiLocale={uiLocale} consent={consent} /></Suspense>
    </AccountProductShell>
  );
}
