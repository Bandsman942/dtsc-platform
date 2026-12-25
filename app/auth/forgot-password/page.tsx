import { AccountProductShell } from "@/components/auth/account-product-shell";
import { ForgotPasswordForm } from "@/components/auth/account-recovery-form";
import { accountCopy } from "@/lib/public-i18n/account";
import { getPreferredPublicLocale } from "@/lib/public-locale";

export default async function ForgotPasswordPage() {
  const locale = await getPreferredPublicLocale();
  const { eyebrow, title, description } = accountCopy[locale].forgot;
  return (
    <AccountProductShell locale={locale} eyebrow={eyebrow} title={title} description={description}>
      <ForgotPasswordForm locale={locale} />
    </AccountProductShell>
  );
}
