"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type InvalidEvent } from "react";
import { UserPlus } from "lucide-react";
import { adminCreateUserT, type AdminCreateUserCopyKey } from "@/components/admin/create-user-i18n";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import type { ToastTone } from "@/lib/client-toast";

type UserField =
  | "name"
  | "email"
  | "password"
  | "role"
  | "companyName"
  | "phone"
  | "dailyMessageLimit"
  | "dailyTokenLimit";

type FieldErrors = Partial<Record<UserField, string>>;
type AdminCreateUserResponse = {
  ok?: boolean;
  reasonCode?: string;
  fieldErrors?: Partial<Record<UserField, string>>;
};

const fieldErrorCopy: Record<UserField, AdminCreateUserCopyKey> = {
  name: "nameError",
  email: "emailError",
  password: "passwordError",
  role: "roleError",
  companyName: "companyError",
  phone: "phoneError",
  dailyMessageLimit: "messageLimitError",
  dailyTokenLimit: "tokenLimitError",
};

/** `canAssignAdmin`: only an administrator is offered the administrator role; the server checks it again. */
export function CreateUserForm({ canAssignAdmin }: { canAssignAdmin: boolean }) {
  const router = useRouter();
  const locale = useAppLocale();
  const t = (key: AdminCreateUserCopyKey) => adminCreateUserT(locale, key);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<ToastTone>("info");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("CLIENT");
  const [identityPassword, setIdentityPassword] = useState("");
  const [identityCode, setIdentityCode] = useState("");
  const [identityError, setIdentityError] = useState("");
  const needsIdentityCheck = role === "ADMIN";
  useToastMessage(message, messageTone);

  function closeDialog() {
    if (busy) return;
    setOpen(false);
    setFieldErrors({});
    setMessage("");
    resetIdentity();
  }

  function resetIdentity() {
    setRole("CLIENT");
    setIdentityPassword("");
    setIdentityCode("");
    setIdentityError("");
  }

  async function confirmIdentity() {
    const response = await fetch("/api/auth/step-up", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: identityPassword, ...(identityCode.trim() ? { code: identityCode.trim() } : {}) }),
    });
    if (response.ok) return true;
    setIdentityError(t(response.status === 429 ? "identityTooManyAttempts" : "identityError"));
    return false;
  }

  function clearFieldError(field: UserField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function validationErrorsFromResponse(body: AdminCreateUserResponse | null) {
    const next: FieldErrors = {};
    if (!body?.fieldErrors) return next;
    for (const field of Object.keys(body.fieldErrors) as UserField[]) {
      if (field in fieldErrorCopy) next[field] = t(fieldErrorCopy[field]);
    }
    return next;
  }

  function handleInvalid(event: InvalidEvent<HTMLFormElement>) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    const field = target.name as UserField;
    if (!Object.prototype.hasOwnProperty.call(fieldErrorCopy, field)) return;
    setFieldErrors((current) => ({ ...current, [field]: t(fieldErrorCopy[field]) }));
    setMessageTone("error");
    setMessage(t("validationError"));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setMessage("");
    setFieldErrors({});
    setIdentityError("");
    setBusy(true);

    try {
      if (needsIdentityCheck && !(await confirmIdentity())) return;
      const payload = Object.fromEntries(new FormData(form).entries());
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as AdminCreateUserResponse | null;

      if (!response.ok) {
        const nextFieldErrors = validationErrorsFromResponse(body);
        if (body?.reasonCode === "EMAIL_ALREADY_EXISTS") nextFieldErrors.email = t("emailExists");
        setFieldErrors(nextFieldErrors);
        setMessageTone("error");

        if (body?.reasonCode === "VALIDATION_ERROR") setMessage(t("validationError"));
        else if (body?.reasonCode === "EMAIL_ALREADY_EXISTS") setMessage(t("emailExists"));
        else if (body?.reasonCode === "ADMIN_ROLE_RESERVED") setMessage(t("adminRoleReserved"));
        else if (body?.reasonCode === "STEP_UP_REQUIRED") setMessage(t("identityError"));
        else if (body?.reasonCode === "RATE_LIMITED") setMessage(t("rateLimited"));
        else if (response.status === 401 || response.status === 403) setMessage(t("accessDenied"));
        else if (body?.reasonCode === "PROVISIONING_UNAVAILABLE") setMessage(t("provisioningUnavailable"));
        else setMessage(t("unexpectedError"));
        return;
      }

      setMessageTone("success");
      setMessage(t("success"));
      form.reset();
      resetIdentity();
      setOpen(false);
      router.refresh();
    } catch {
      setMessageTone("error");
      setMessage(t("networkError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-dtsc-border bg-dtsc-page p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm font-semibold text-dtsc-muted">{t("description")}</p>
        <Button type="button" onClick={() => setOpen(true)} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">
          <UserPlus className="h-4 w-4" />
          {t("openButton")}
        </Button>
      </div>
      <Dialog
        open={open}
        title={t("dialogTitle")}
        description={t("dialogDescription")}
        onClose={closeDialog}
        className="h-[92dvh] max-w-4xl"
      >
        <form onSubmit={submit} onInvalid={handleInvalid} className="grid gap-4 md:grid-cols-2">
          <FormField label={t("nameLabel")} hint={t("nameHint")} error={fieldErrors.name} required>
            <Input name="name" placeholder={t("namePlaceholder")} minLength={2} maxLength={120} required onInput={() => clearFieldError("name")} />
          </FormField>
          <FormField label={t("emailLabel")} hint={t("emailHint")} error={fieldErrors.email} required>
            <Input name="email" type="email" placeholder={t("emailPlaceholder")} maxLength={180} required onInput={() => clearFieldError("email")} />
          </FormField>
          <FormField label={t("passwordLabel")} hint={t("passwordHint")} error={fieldErrors.password} required>
            <PasswordInput
              name="password"
              placeholder={t("passwordPlaceholder")}
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              required
              showPasswordLabel={t("showPassword")}
              hidePasswordLabel={t("hidePassword")}
              onInput={() => clearFieldError("password")}
            />
          </FormField>
          <FormField label={t("roleLabel")} hint={t("roleHint")} error={fieldErrors.role} required>
            <select
              name="role"
              required
              value={role}
              onChange={(event) => { setRole(event.target.value); setIdentityError(""); clearFieldError("role"); }}
              className="h-11 rounded-xl border border-dtsc-border bg-dtsc-surface px-3 text-sm text-dtsc-ink"
            >
              <option value="CLIENT">{t("roleClient")}</option>
              <option value="SUPPORT">{t("roleSupport")}</option>
              <option value="MANAGER">{t("roleManager")}</option>
              {canAssignAdmin ? <option value="ADMIN">{t("roleAdmin")}</option> : null}
            </select>
          </FormField>
          <FormField label={t("companyLabel")} hint={t("companyHint")} error={fieldErrors.companyName}>
            <Input name="companyName" placeholder={t("companyPlaceholder")} maxLength={160} onInput={() => clearFieldError("companyName")} />
          </FormField>
          <FormField label={t("phoneLabel")} hint={t("phoneHint")} error={fieldErrors.phone}>
            <Input name="phone" placeholder={t("phonePlaceholder")} maxLength={40} onInput={() => clearFieldError("phone")} />
          </FormField>
          <FormField label={t("messageLimitLabel")} hint={t("messageLimitHint")} error={fieldErrors.dailyMessageLimit} required>
            <Input name="dailyMessageLimit" type="number" defaultValue={30} min={1} max={1000} step={1} required onInput={() => clearFieldError("dailyMessageLimit")} />
          </FormField>
          <FormField label={t("tokenLimitLabel")} hint={t("tokenLimitHint")} error={fieldErrors.dailyTokenLimit} required>
            <Input name="dailyTokenLimit" type="number" defaultValue={100000} min={1000} max={2000000} step={1} required onInput={() => clearFieldError("dailyTokenLimit")} />
          </FormField>
          {needsIdentityCheck ? (
            <fieldset data-create-admin-identity className="grid min-w-0 gap-4 border-t border-dtsc-border pt-4 md:col-span-2 md:grid-cols-2">
              <legend className="sr-only">{t("identityTitle")}</legend>
              <div className="md:col-span-2">
                <p aria-hidden="true" className="text-sm font-bold text-dtsc-ink">{t("identityTitle")}</p>
                <p className="text-sm text-dtsc-muted">{t("identityHint")}</p>
              </div>
              <FormField label={t("identityPasswordLabel")} error={identityError} required>
                <PasswordInput
                  value={identityPassword}
                  onChange={(event) => setIdentityPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                  showPasswordLabel={t("showPassword")}
                  hidePasswordLabel={t("hidePassword")}
                />
              </FormField>
              <FormField label={t("identityCodeLabel")} hint={t("identityCodeHint")}>
                <Input value={identityCode} onChange={(event) => setIdentityCode(event.target.value.slice(0, 30))} autoComplete="one-time-code" />
              </FormField>
            </fieldset>
          ) : null}
          <div className="md:col-span-2">
            <Button type="submit" disabled={busy} aria-busy={busy} className="rounded-xl bg-dtsc-action text-dtsc-action-text hover:bg-dtsc-action-hover">
              <UserPlus className="h-4 w-4" />
              {busy ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
