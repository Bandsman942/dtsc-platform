"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ArrowRight, Building2, CheckCircle2, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { FieldError } from "@/components/auth/field-error";
import { LegalConsentField, type LegalConsent } from "@/components/auth/legal-consent-field";
import { MandatoryMfaEnrollment } from "@/components/auth/mandatory-mfa-enrollment";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { toastError, toastInfo } from "@/lib/client-toast";
import { buildUrlForHostType, getDashboardUrl } from "@/lib/domains";
import { passwordPolicyError } from "@/lib/password-policy";
import { resolveTrustedInternalRedirect } from "@/lib/post-login-redirect";
import { accountCopy, accountError, fillAccountCopy } from "@/lib/public-i18n/account";

const UNSELECTED_WORKSPACE = "__UNSELECTED_WORKSPACE__";

function normalizeRedirectTarget(target: unknown) {
  if (typeof target !== "string" || !target.trim()) return getDashboardUrl();
  return resolveTrustedInternalRedirect(target) || getDashboardUrl();
}

const MFA_UI = {
  fr: {
    title: "Vérification à deux facteurs",
    help: "Saisissez le code temporaire de votre application d'authentification. Aucun accès n'est accordé avant cette vérification.",
    code: "Code à six chiffres", recovery: "Code de récupération",
    loading: "Vérification…", submit: "Vérifier et me connecter",
    useRecovery: "Utiliser un code de récupération", useTotp: "Utiliser mon application d'authentification",
    back: "Revenir à la connexion",
    prompt: "Vérifiez le code de votre application d'authentification.",
    titleToast: "Vérification de sécurité",
    networkError: "Vérification impossible. Vérifiez votre connexion puis réessayez.",
    genericError: "Impossible de vérifier le code. Recommencez.",
  },
  en: {
    title: "Two-factor verification",
    help: "Enter the temporary code from your authenticator app. No account access is granted until verification.",
    code: "Six-digit code", recovery: "Recovery code",
    loading: "Verifying…", submit: "Verify and sign in",
    useRecovery: "Use a recovery code", useTotp: "Use my authenticator app",
    back: "Back to sign in",
    prompt: "Enter the code from your authenticator app.",
    titleToast: "Security verification",
    networkError: "Verification failed. Check your connection and try again.",
    genericError: "Could not verify the code. Please try again.",
  },
} as const;

type SignUpField = keyof typeof accountCopy.fr.signUp.fields;
const signUpFields: SignUpField[] = ["name", "email", "password", "confirmPassword", "legalConsent"];

/** Fields to correct before anything is sent. The server checks them again. */
function invalidSignUpFields(formData: FormData) {
  const value = (name: string) => String(formData.get(name) || "").trim();
  const invalid: Record<SignUpField, boolean> = {
    name: value("name").length < 2,
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value("email")),
    password: Boolean(passwordPolicyError(String(formData.get("password") || ""))),
    confirmPassword: !formData.get("confirmPassword") || formData.get("password") !== formData.get("confirmPassword"),
    legalConsent: !formData.get("legalConsent"),
  };
  return signUpFields.filter((field) => invalid[field]);
}

export function AuthForm({ mode, uiLocale = "fr", consent }: { mode: "sign-in" | "sign-up"; uiLocale?: "fr" | "en"; consent?: LegalConsent }) {
  const mfaCopy = MFA_UI[uiLocale];
  const { signUp: signUpCopy, signIn: signInCopy } = accountCopy[uiLocale];
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, setIsPending] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaEnrollmentRequired, setMfaEnrollmentRequired] = useState(false);
  const [mfaMode, setMfaMode] = useState<"totp" | "recovery">("totp");
  const [mfaCode, setMfaCode] = useState("");

  const [pendingRegistration, setPendingRegistration] = useState<Record<string, FormDataEntryValue> | null>(null);
  const [draft, setDraft] = useState<Record<string, FormDataEntryValue>>({});
  const [consentChecked, setConsentChecked] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<SignUpField, string>>>({});
  const [emailValue, setEmailValue] = useState("");
  const [passwordValue, setPasswordValue] = useState("");
  const [organizations, setOrganizations] = useState<Array<{ id: string; name: string; role: string }>>([]);
  const [pendingInvitations, setPendingInvitations] = useState<Array<{ id: string; organizationId: string; name: string; role: string }>>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState(UNSELECTED_WORKSPACE);
  const [organizationsLoaded, setOrganizationsLoaded] = useState(false);
  const [organizationLoading, setOrganizationLoading] = useState(false);
  const isSignUp = mode === "sign-up";
  const sessionExpired = !isSignUp && searchParams.get("reason") === "session-expired";
  const signInReady = organizationsLoaded && selectedOrganizationId !== UNSELECTED_WORKSPACE;

  function resetWorkspaceChoice() {
    setOrganizations([]);
    setPendingInvitations([]);
    setSelectedOrganizationId(UNSELECTED_WORKSPACE);
    setOrganizationsLoaded(false);
  }

  async function loadOrganizations() {
    const email = emailValue.trim().toLowerCase();
    resetWorkspaceChoice();
    if (isSignUp || !email.includes("@") || !passwordValue) return;
    setOrganizationLoading(true);
    try {
      const response = await fetch("/api/auth/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: passwordValue }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        toastError(signInCopy.workspacesFailed);
        return;
      }
      setOrganizations(body?.organizations || []);
      setPendingInvitations(body?.pendingInvitations || []);
      setOrganizationsLoaded(true);
    } catch {
      toastError(signInCopy.workspacesFailed);
    } finally {
      setOrganizationLoading(false);
    }
  }

  async function submitPayload(payload: Record<string, FormDataEntryValue>) {
    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return { ok: response.ok, body: await response.json().catch(() => null) };
    } catch {
      return { ok: false, body: null };
    }
  }

  function showFieldErrors(form: HTMLFormElement, fields: SignUpField[]) {
    setFieldErrors(Object.fromEntries(fields.map((field) => [field, signUpCopy.fields[field]])));
    form.querySelector<HTMLInputElement>(`[name="${fields[0]}"]`)?.focus();
  }

  function returnToSignUpFields() {
    setDraft(pendingRegistration || {});
    setPendingRegistration(null);
    setConsentChecked(false);
  }

  function showRefusal(reason: unknown) {
    if (isSignUp && reason === "LEGAL_TEXT_CHANGED") {
      // The page holds an older sentence: get the current one, and ask for a new agreement.
      returnToSignUpFields();
      setFieldErrors({ legalConsent: accountError(uiLocale, reason) });
      router.refresh();
      return;
    }
    toastError(accountError(uiLocale, reason));
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isSignUp && !signInReady) {
      toastInfo(accountError(uiLocale, "WORKSPACE_REQUIRED"), signInCopy.chooseTitle);
      return;
    }

    const formData = new FormData(event.currentTarget);
    if (isSignUp && !pendingRegistration) {
      const invalid = invalidSignUpFields(formData);
      if (invalid.length) {
        showFieldErrors(event.currentTarget, invalid);
        return;
      }
      setFieldErrors({});
    }

    setIsPending(true);
    const payload: Record<string, FormDataEntryValue> = pendingRegistration
      ? { ...pendingRegistration, otp: String(formData.get("otp") || "") }
      : { ...Object.fromEntries(formData.entries()), ...(isSignUp ? { locale: uiLocale, legalStatement: consent?.text || "" } : {}) };
    const nextTarget = !isSignUp ? searchParams.get("next") : null;
    const { ok, body } = await submitPayload(nextTarget ? { ...payload, next: nextTarget } : payload);
    setIsPending(false);
    if (!ok) {
      showRefusal(body?.reason);
      return;
    }
    if (!isSignUp && body?.mfaEnrollmentRequired) {
      setMfaEnrollmentRequired(true);
      setPasswordValue("");
      return;
    }
    if (!isSignUp && body?.mfaRequired) {
      setMfaRequired(true);
      setMfaMode("totp");
      setMfaCode("");
      setPasswordValue("");
      toastInfo(mfaCopy.prompt, mfaCopy.titleToast);
      return;
    }
    if (isSignUp && body?.otpRequired) {
      setPendingRegistration(payload);
      toastInfo(signUpCopy.codeSent, signUpCopy.codeSentTitle);
      return;
    }
    const target = normalizeRedirectTarget(body?.redirectTo);
    if (/^https?:\/\//i.test(target)) window.location.href = target;
    else {
      router.push(target);
      router.refresh();
    }
  }

  async function resendOtp() {
    if (!pendingRegistration) return;
    setIsPending(true);
    const { ok, body } = await submitPayload(pendingRegistration);
    setIsPending(false);
    if (!ok || !body?.otpRequired) {
      showRefusal(body?.reason);
      return;
    }
    toastInfo(signUpCopy.codeResent, signUpCopy.codeSentTitle);
  }

  async function submitMfa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mfaCode.trim()) return;
    setIsPending(true);
    try {
      const response = await fetch("/api/auth/mfa/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: mfaMode, code: mfaCode.trim() }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        toastError(body?.reason ? accountError(uiLocale, body.reason) : mfaCopy.genericError);
        return;
      }
      setMfaCode("");
      const target = normalizeRedirectTarget(body?.redirectTo);
      if (/^https?:\/\//i.test(target)) window.location.href = target;
      else { router.push(target); router.refresh(); }
    } catch {
      toastError(mfaCopy.networkError);
    } finally { setIsPending(false); }
  }

  if (!isSignUp && mfaEnrollmentRequired) {
    return (
      <MandatoryMfaEnrollment locale={uiLocale}
        onDone={(target) => {
          const resolved = normalizeRedirectTarget(target);
          if (/^https?:\/\//i.test(resolved)) window.location.href = resolved;
          else { router.push(resolved); router.refresh(); }
        }}
        onCancel={() => { setMfaEnrollmentRequired(false); resetWorkspaceChoice(); }}
      />
    );
  }
  if (!isSignUp && mfaRequired) {
    return (
      <form onSubmit={submitMfa} className="space-y-5" noValidate>
        <div className="rounded-2xl border border-cyan-400/30 bg-cyan-400/10 p-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-dtsc-blue" />
            <div className="min-w-0">
              <h2 className="font-semibold text-dtsc-ink">{mfaCopy.title}</h2>
              <p className="mt-1 text-sm leading-6 text-dtsc-muted">
                {mfaCopy.help}
              </p>
            </div>
          </div>
        </div>
        <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
          {mfaMode === "totp" ? mfaCopy.code : mfaCopy.recovery}
          <Input
            name="mfaCode" type="text" inputMode={mfaMode === "totp" ? "numeric" : "text"}
            autoComplete="one-time-code" required autoFocus maxLength={mfaMode === "totp" ? 6 : 30}
            pattern={mfaMode === "totp" ? "[0-9]{6}" : undefined}
            value={mfaCode}
            onChange={(event) => setMfaCode(mfaMode === "totp" ? event.target.value.replace(/\D/g, "").slice(0, 6) : event.target.value.slice(0, 30))}
          />
        </label>
        <Button type="submit" className="min-h-11 w-full rounded-xl bg-dtsc-action hover:bg-dtsc-action-hover text-dtsc-action-text" disabled={isPending || (mfaMode === "totp" ? mfaCode.length !== 6 : mfaCode.length < 20)}>
          {isPending ? mfaCopy.loading : mfaCopy.submit} <ArrowRight className="h-4 w-4" />
        </Button>
        <div className="grid gap-2 text-sm">
          <button type="button" disabled={isPending}
            onClick={() => { setMfaMode(mfaMode === "totp" ? "recovery" : "totp"); setMfaCode(""); }}
            className="min-h-11 rounded-xl text-dtsc-blue underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
            {mfaMode === "totp" ? mfaCopy.useRecovery : mfaCopy.useTotp}
          </button>
          <button type="button" disabled={isPending}
            onClick={() => { setMfaRequired(false); setMfaCode(""); resetWorkspaceChoice(); }}
            className="min-h-11 rounded-xl text-dtsc-muted underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2">
            {mfaCopy.back}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className={isSignUp ? "space-y-5" : "space-y-4"} noValidate>
      {!isSignUp && !pendingRegistration ? (
        <div className="grid grid-cols-3 gap-2 pb-2" aria-label={uiLocale === "en" ? "Sign in steps" : "Étapes de connexion"}>
          {[
            { number: "01", title: uiLocale === "en" ? "Credentials" : "Identifiants", active: true },
            { number: "02", title: uiLocale === "en" ? "Workspace" : "Espace", active: organizationsLoaded },
            { number: "03", title: uiLocale === "en" ? "Security" : "Sécurité", active: false },
          ].map((step) => (
            <div key={step.number} className={`flex min-w-0 items-center gap-2 rounded-lg border px-2.5 py-2 text-[11px] font-semibold ${step.active ? "border-cyan-400/35 bg-cyan-400/10 text-dtsc-blue" : "border-dtsc-border text-dtsc-muted"}`}>
              <span className="font-black">{step.number}</span><span className="truncate">{step.title}</span>
            </div>
          ))}
        </div>
      ) : null}
      {sessionExpired ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-800 dark:text-amber-200">
          {signInCopy.expired}
        </p>
      ) : null}

      {isSignUp && !pendingRegistration ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2 sm:col-span-2">
            <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
              {signUpCopy.name}
              <Input name="name" autoComplete="name" required defaultValue={String(draft.name || "")} aria-invalid={fieldErrors.name ? true : undefined} aria-describedby={fieldErrors.name ? "sign-up-name-error" : undefined} />
            </label>
            <FieldError id="sign-up-name-error" text={fieldErrors.name} />
          </div>
          <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
            {signUpCopy.company}
            <Input name="companyName" autoComplete="organization" defaultValue={String(draft.companyName || "")} />
          </label>
          <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
            {signUpCopy.phone}
            <Input name="phone" type="tel" autoComplete="tel" defaultValue={String(draft.phone || "")} />
          </label>
        </div>
      ) : null}

      {pendingRegistration ? (
        <>
          <div className="rounded-control border border-dtsc-border bg-dtsc-page p-4">
            <h2 className="flex items-center gap-2 font-semibold text-dtsc-ink"><Mail aria-hidden="true" className="h-5 w-5 shrink-0 text-dtsc-blue" />{signUpCopy.codeTitle}</h2>
            <p className="mt-1 break-words text-sm leading-6 text-dtsc-muted">{fillAccountCopy(signUpCopy.codeHelp, { email: String(pendingRegistration.email) })}</p>
          </div>
          <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
            {signUpCopy.code}
            <Input name="otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required autoFocus />
          </label>
        </>
      ) : (
        <>
          <div className="grid gap-2">
            <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
              <span className="inline-flex items-center gap-2">{isSignUp ? null : <Mail aria-hidden="true" className="h-4 w-4 text-dtsc-blue" />} {uiLocale === "en" ? "Work email" : "Email professionnel"}</span>
              <Input
                name="email"
                type="email"
                autoComplete="email"
                required
                className={isSignUp ? undefined : "min-h-12 rounded-xl border-dtsc-border bg-dtsc-page px-4 text-base focus-visible:border-dtsc-focus"}
                placeholder={uiLocale === "en" ? "name@company.com" : "nom@entreprise.com"}
                aria-label={uiLocale === "en" ? "Work email" : "Email professionnel"}
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={fieldErrors.email ? "sign-up-email-error" : undefined}
                value={emailValue}
                onChange={(event) => {
                  setEmailValue(event.target.value);
                  if (!isSignUp) resetWorkspaceChoice();
                }}
              />
            </label>
            <FieldError id="sign-up-email-error" text={fieldErrors.email} />
          </div>
          <div className="grid gap-2">
            <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
              <span className="inline-flex items-center gap-2">{isSignUp ? null : <LockKeyhole aria-hidden="true" className="h-4 w-4 text-dtsc-blue" />} {uiLocale === "en" ? "Password" : "Mot de passe"}</span>
              <PasswordInput
                name="password"
                autoComplete={isSignUp ? "new-password" : "current-password"}
                required
                minLength={isSignUp ? 12 : undefined}
                className={isSignUp ? undefined : "min-h-12 rounded-xl border-dtsc-border bg-dtsc-page px-4 text-base focus-visible:border-dtsc-focus"}
                showPasswordLabel={uiLocale === "en" ? "Show password" : "Afficher le mot de passe"}
                hidePasswordLabel={uiLocale === "en" ? "Hide password" : "Masquer le mot de passe"}
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={isSignUp ? (fieldErrors.password ? "sign-up-password-error sign-up-password-rule" : "sign-up-password-rule") : undefined}
                value={passwordValue}
                onChange={(event) => {
                  setPasswordValue(event.target.value);
                  if (!isSignUp) resetWorkspaceChoice();
                }}
              />
            </label>
            <FieldError id="sign-up-password-error" text={fieldErrors.password} />
            {isSignUp ? <p id="sign-up-password-rule" className="text-xs leading-5 text-dtsc-muted">{signUpCopy.passwordRule}</p> : null}
          </div>

          {isSignUp ? (
            <>
              <div className="grid gap-2">
                <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
                  {signUpCopy.confirmPassword}
                  <PasswordInput
                    name="confirmPassword"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    showPasswordLabel={uiLocale === "en" ? "Show password confirmation" : "Afficher la confirmation"}
                    hidePasswordLabel={uiLocale === "en" ? "Hide password confirmation" : "Masquer la confirmation"}
                    aria-invalid={fieldErrors.confirmPassword ? true : undefined}
                    aria-describedby={fieldErrors.confirmPassword ? "sign-up-confirm-error" : undefined}
                  />
                </label>
                <FieldError id="sign-up-confirm-error" text={fieldErrors.confirmPassword} />
              </div>
              {consent ? <LegalConsentField consent={consent} checked={consentChecked} onChange={setConsentChecked} hint={signUpCopy.legalHint} error={fieldErrors.legalConsent} /> : null}
            </>
          ) : (
            <div className="space-y-4 rounded-2xl border border-dtsc-border bg-dtsc-page p-4 sm:p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-semibold text-dtsc-ink">
                    <Building2 className="h-4 w-4 shrink-0 text-dtsc-blue" />
                    {uiLocale === "en" ? "Choose your workspace" : "Choisir mon espace"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-dtsc-muted">
                    {uiLocale === "en"
                      ? "Find the workspaces associated with your account, then choose where to continue."
                      : "Retrouvez les espaces de votre compte, puis choisissez où poursuivre votre travail."}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void loadOrganizations()}
                  disabled={organizationLoading || !emailValue.trim().includes("@") || !passwordValue}
                  className="w-full rounded-xl sm:w-auto sm:shrink-0"
                >
                  {organizationLoading ? (uiLocale === "en" ? "Searching…" : "Recherche…") : organizationsLoaded ? (uiLocale === "en" ? "Refresh" : "Actualiser") : (uiLocale === "en" ? "Find my spaces" : "Charger mes espaces")}
                </Button>
              </div>

              {organizationsLoaded ? (
                <div className="space-y-2">
                  <label className="grid gap-2 text-xs font-semibold text-dtsc-muted">
                    {uiLocale === "en" ? "Workspace" : "Espace de travail"}
                    <select
                      name="organizationId"
                      value={selectedOrganizationId}
                      onChange={(event) => setSelectedOrganizationId(event.target.value)}
                      className="min-h-12 w-full rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm font-semibold text-dtsc-ink outline-none focus:border-dtsc-focus"
                      required
                    >
                      <option value={UNSELECTED_WORKSPACE} disabled>
                        {uiLocale === "en" ? "Select your workspace" : "Choisissez votre espace"}
                      </option>
                      <option value="">{uiLocale === "en" ? "My personal workspace" : "Mon espace personnel"}</option>
                      {organizations.map((organization) => (
                        <option key={organization.id} value={organization.id}>
                          {organization.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {organizations.length === 0 ? (
                    <p className="inline-flex items-center gap-2 text-xs leading-5 text-dtsc-muted"><CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />{uiLocale === "en" ? "You can continue in your personal workspace." : "Vous pouvez continuer dans votre espace personnel."}</p>
                  ) : null}
                </div>
              ) : (
                <p className="rounded-xl border border-dashed border-dtsc-border px-3 py-2 text-xs leading-5 text-dtsc-muted">
                  {uiLocale === "en" ? "Your workspaces will appear here after clicking “Find my spaces”." : "Vos espaces s’afficheront ici après avoir choisi « Charger mes espaces »."}
                </p>
              )}

              {pendingInvitations.length ? (
                <div className="rounded-xl border border-dtsc-border bg-dtsc-surface px-3 py-2 text-xs leading-5 text-dtsc-blue">
                  <p>{uiLocale === "en" ? "You have a pending invitation for:" : "Vous avez une invitation en attente pour :"} {pendingInvitations.map((item) => item.name).join(", ")}.</p>
                  {uiLocale === "en"
                    ? <p>Sign in to your personal workspace to accept it. It holds your invitations and your access.</p>
                    : <p>Connectez-vous à votre espace standard pour l&apos;accepter. Votre espace personnel centralise vos invitations et vos accès.</p>}
                </div>
              ) : null}
            </div>
          )}
        </>
      )}

      <Button
        type="submit"
        className="min-h-12 w-full rounded-xl bg-dtsc-action text-dtsc-action-text shadow-[var(--dtsc-shadow-md)] transition hover:bg-dtsc-action-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dtsc-focus"
        disabled={isPending || (!isSignUp && !pendingRegistration && !signInReady)}
      >
        {pendingRegistration
          ? (isPending ? signUpCopy.codeSubmitting : signUpCopy.codeSubmit)
          : isSignUp
            ? (isPending ? signUpCopy.submitting : signUpCopy.submit)
            : (isPending ? signInCopy.submitting : signInCopy.submit)}
        <ArrowRight className="h-4 w-4" />
      </Button>

      {pendingRegistration ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" variant="outline" onClick={resendOtp} disabled={isPending}>{signUpCopy.resend}</Button>
          <Button type="button" variant="ghost" onClick={returnToSignUpFields} disabled={isPending}>{signUpCopy.edit}</Button>
        </div>
      ) : null}
      {!isSignUp && !pendingRegistration ? (
        <div className="text-center">
          <Link href={buildUrlForHostType("account", "/auth/forgot-password")} className="inline-flex min-h-11 items-center text-sm font-semibold text-dtsc-blue hover:underline">
            {signInCopy.forgot}
          </Link>
        </div>
      ) : null}
      <p className="text-center text-sm text-dtsc-muted">
        {isSignUp ? signUpCopy.haveAccount : signInCopy.noAccount}{" "}
        <Link href={buildUrlForHostType("account", isSignUp ? "/auth/sign-in" : "/auth/sign-up")} className="inline-flex min-h-11 items-center font-semibold text-dtsc-blue hover:underline">
          {isSignUp ? signUpCopy.signIn : signInCopy.signUp}
        </Link>
      </p>
    </form>
  );
}
