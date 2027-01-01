"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type InvalidEvent } from "react";
import { UserPlus } from "lucide-react";
import { adminCreateUserT, type AdminCreateUserCopyKey } from "@/components/admin/create-user-i18n";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ConsolePrimaryAction } from "@/components/admin/console-primary-action";
import { HeaderActionLabel } from "@/components/workspace/header-action-label";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { useToastMessage } from "@/components/ui/use-toast-message";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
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
  message?: string;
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

/** The main action of the accounts, in the header. `startOpen`: the address asked for the form. `canAssignAdmin`: only an administrator is offered the administrator role; the server checks it again. */
export function CreateUserForm({ canAssignAdmin, startOpen = false, limits }: { canAssignAdmin: boolean; startOpen?: boolean; /** The limits set in « Réglages ». */ limits: { messages: number; tokens: number } }) {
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
  // After hydration: the dialog lives outside the page the server sends.
  useEffect(() => { if (startOpen) setOpen(true); }, [startOpen]);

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
      const response = await consoleFetch("/api/admin/users", {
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
        else setMessage(body?.message || t("unexpectedError"));
        return;
      }

      setMessageTone("success");
      if (!awaitsApproval(response)) setMessage(t("success"));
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
    <>
      <ConsolePrimaryAction>
        <Button type="button" aria-label={t("openButton")} onClick={() => setOpen(true)}><UserPlus aria-hidden="true" /><HeaderActionLabel label={t("openButton")} /></Button>
      </ConsolePrimaryAction>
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
              className={`min-h-11 ${control}`}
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
          {role === "CLIENT" ? <>
            {/* A client follows the limits of the offer. */}
            <input type="hidden" name="dailyMessageLimit" value={limits.messages} />
            <input type="hidden" name="dailyTokenLimit" value={limits.tokens} />
          </> : <>
            <FormField label={t("messageLimitLabel")} hint={t("messageLimitHint")} error={fieldErrors.dailyMessageLimit} required>
              <Input name="dailyMessageLimit" type="number" defaultValue={limits.messages} min={1} max={1000} step={1} required onInput={() => clearFieldError("dailyMessageLimit")} />
            </FormField>
            <FormField label={t("tokenLimitLabel")} hint={t("tokenLimitHint")} error={fieldErrors.dailyTokenLimit} required>
              <Input name="dailyTokenLimit" type="number" defaultValue={limits.tokens} min={1000} max={2000000} step={1} required onInput={() => clearFieldError("dailyTokenLimit")} />
            </FormField>
          </>}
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
            <Button type="submit" disabled={busy} aria-busy={busy}>
              <UserPlus className="h-4 w-4" />
              {busy ? t("submitting") : t("submit")}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
