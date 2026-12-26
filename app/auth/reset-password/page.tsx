import { AccountProductShell } from "@/components/auth/account-product-shell";
import { ResetPasswordForm } from "@/components/auth/account-recovery-form";
import { accountCopy } from "@/lib/public-i18n/account";
import { getPreferredPublicLocale } from "@/lib/public-locale";

type PageProps = { searchParams: Promise<{ token?: string }> };

export default async function ResetPasswordPage({ searchParams }: PageProps) {
  const [{ token = "" }, locale] = await Promise.all([searchParams, getPreferredPublicLocale()]);
  const { eyebrow, title, description } = accountCopy[locale].reset;
  return (
    <AccountProductShell locale={locale} eyebrow={eyebrow} title={title} description={description}>
      <ResetPasswordForm token={token} locale={locale} />
    </AccountProductShell>
  );
}
