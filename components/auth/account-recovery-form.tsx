"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { getSignInUrl } from "@/lib/domains";
import { passwordPolicyError } from "@/lib/password-policy";
import { accountCopy, accountError, type AccountLocale } from "@/lib/public-i18n/account";

export function ForgotPasswordForm({ locale }: { locale: AccountLocale }) {
  const copy = accountCopy[locale].forgot;
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const response = await fetch("/api/auth/forgot-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: formData.get("email"), locale }),
    }).catch(() => null);
    setPending(false);
    if (!response?.ok) {
      setError(copy.failed);
      return;
    }
    setAccepted(true);
  }

  if (accepted) {
    return (
      <div className="space-y-5">
        <div className="rounded-control border border-emerald-500/30 bg-emerald-500/10 p-5">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          <h2 className="mt-3 font-semibold text-dtsc-ink">{copy.sentTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-dtsc-muted">{copy.sent}</p>
        </div>
        <Link href={getSignInUrl()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue hover:underline">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {copy.back}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
        {copy.email}
        <Input name="email" type="email" autoComplete="email" required aria-describedby="forgot-email-help" />
      </label>
      <p id="forgot-email-help" className="text-xs leading-5 text-dtsc-muted">{copy.emailHelp}</p>
      {error ? <p role="alert" className="rounded-control border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-200">{error}</p> : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? copy.submitting : copy.submit}<ArrowRight className="h-4 w-4" />
      </Button>
      <Link href={getSignInUrl()} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue hover:underline">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {copy.back}
      </Link>
    </form>
  );
}

export function ResetPasswordForm({ token, locale }: { token: string; locale: AccountLocale }) {
  const { reset: copy, signUp, signIn } = accountCopy[locale];
  const [pending, setPending] = useState(false);
  const toggle = locale === "en" ? { showPasswordLabel: "Show password", hidePasswordLabel: "Hide password" } : {};
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") || "");
    const confirmation = String(formData.get("confirmation") || "");
    if (passwordPolicyError(password) || password !== confirmation) {
      setPending(false);
      setError(passwordPolicyError(password) ? accountError(locale, "PASSWORD_POLICY_FAILED") : signUp.fields.confirmPassword);
      return;
    }
    const response = await fetch("/api/auth/reset-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setPending(false);
    if (!response?.ok) {
      setError(accountError(locale, body?.reason));
      return;
    }
    setCompleted(true);
  }

  if (!token) {
    return (
      <div className="grid gap-5">
        <p role="alert" className="rounded-control border border-amber-500/30 bg-amber-500/10 p-5 text-sm leading-6 text-amber-800 dark:text-amber-200">{copy.noToken}</p>
        <Link href="/auth/forgot-password" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dtsc-blue hover:underline">{copy.askAgain} <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
    );
  }

  if (completed) {
    return (
      <div className="space-y-5">
        <div className="rounded-control border border-emerald-500/30 bg-emerald-500/10 p-5">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
          <h2 className="mt-3 font-semibold text-dtsc-ink">{copy.doneTitle}</h2>
          <p className="mt-2 text-sm leading-6 text-dtsc-muted">{copy.done}</p>
        </div>
        <Link href={getSignInUrl()} className="inline-flex min-h-11 items-center gap-2 font-semibold text-dtsc-blue hover:underline">{signIn.submit} <ArrowRight className="h-4 w-4" /></Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
        {copy.password}
        <PasswordInput {...toggle} name="password" autoComplete="new-password" minLength={12} required />
      </label>
      <label className="grid gap-2 text-sm font-semibold text-dtsc-ink">
        {signUp.confirmPassword}
        <PasswordInput {...toggle} name="confirmation" autoComplete="new-password" minLength={12} required />
      </label>
      <p className="text-xs leading-5 text-dtsc-muted">{signUp.passwordRule}</p>
      {error ? <p role="alert" className="rounded-control border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-200">{error}</p> : null}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? copy.submitting : copy.submit}<ArrowRight className="h-4 w-4" />
      </Button>
    </form>
  );
}
