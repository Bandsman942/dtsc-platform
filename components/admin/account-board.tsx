"use client";

import { Gauge, UserCog } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AuditChanges } from "@/components/admin/audit-log";
import { ConsoleBoard } from "@/components/admin/console-board";
import { ConsolePanelForm } from "@/components/admin/console-panel-form";
import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { control } from "@/components/support/support-copy";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { BusinessDetail, BusinessDetailField, BusinessDetailGrid, BusinessDetailSection } from "@/components/workspace/business-detail";
import { EmptyState } from "@/components/workspace/empty-state";
import { LinkRow } from "@/components/workspace/link-row";
import { StatusBadge, type StatusBadgeTone } from "@/components/workspace/status-badge";
import { awaitsApproval, consoleFetch } from "@/lib/client-console-fetch";
import { toastError, toastSuccess } from "@/lib/client-toast";
import type { ConsoleAccount } from "@/lib/console/console-account";
import { formatUserDateTime, type UserDatePreferences } from "@/lib/user-format";

export type AccountRow = {
  id: string;
  name: string;
  email: string;
  companyName: string | null;
  role: string;
  status: string;
};
/** A section of the Console as the record names it, grouped by space. */
export type RightSpace = { label: string; sections: Array<{ id: string; label: string }> };

/** The accounts: a list, and a record that says what each person may do and where each right comes from. */
export function AccountBoard({ rows, account, missing, spaces, may, preferences, backHref, tools, pagination, filtered }: {
  rows: AccountRow[]; account: ConsoleAccount | null; missing: boolean; spaces: RightSpace[];
  may: { manage: boolean; admin: boolean; self: boolean; companies: boolean; log: boolean };
  preferences: UserDatePreferences; backHref: string; tools: ReactNode; pagination: ReactNode; filtered: boolean;
}) {
  const { tr, trStatus } = useConsoleCopy();
  return (
    <div data-account-board className="min-w-0 space-y-3 text-dtsc-ink">
      {missing ? <p role="alert" className="text-sm text-dtsc-danger">{tr("Ce compte est introuvable.")}</p> : null}
      <ConsoleBoard
        opened={account?.id ?? null} backHref={backHref} anchor="account-record" tools={tools}
        list={<>
          {rows.length ? (
            <div data-account-list className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border">
              {rows.map((row) => (
                <div key={row.id} className={account?.id === row.id ? "bg-dtsc-selected" : undefined}>
                  <LinkRow href={`${backHref}${backHref.includes("?") ? "&" : "?"}open=${encodeURIComponent(row.id)}#account-record`} title={row.name} meta={[row.email, row.companyName].filter(Boolean).join(" · ")} badges={<>
                    {row.role === "CLIENT" ? null : <StatusBadge tone="info">{trStatus(row.role)}</StatusBadge>}
                    {row.status === "ACTIVE" ? null : <StatusBadge tone={consoleStatusTone(row.status)}>{trStatus(row.status)}</StatusBadge>}
                  </>} />
                </div>
              ))}
            </div>
          ) : <EmptyState compact title={filtered ? tr("Aucun compte ne correspond à ces filtres.") : tr("Aucun compte pour le moment.")} />}
          {pagination}
        </>}
      >
        {account ? <AccountRecord key={account.id} account={account} spaces={spaces} may={may} preferences={preferences} /> : null}
      </ConsoleBoard>
    </div>
  );
}

const LEVEL_TONE: Record<string, StatusBadgeTone> = { manage: "success", read: "info", none: "neutral" };

function AccountRecord({ account, spaces, may, preferences }: { account: ConsoleAccount; spaces: RightSpace[]; may: Parameters<typeof AccountBoard>[0]["may"]; preferences: UserDatePreferences }) {
  const { tr, trStatus, locale } = useConsoleCopy();
  const [form, setForm] = useState<"access" | "limits" | null>(null);
  const when = (value: string) => formatUserDateTime(value, preferences);
  const day = (value: string) => formatUserDateTime(value, preferences, { hour: undefined, minute: undefined });
  const count = (value: number) => new Intl.NumberFormat(locale === "en" ? "en-US" : "fr-FR").format(value);
  // An administrator account is changed by an administrator, and nobody changes their own role.
  const mayChange = may.manage && !may.self && (may.admin || account.role !== "ADMIN");
  const level = { manage: tr("Gère"), read: tr("Consulte"), none: tr("Fermé") };
  const origin = (right: NonNullable<ConsoleAccount["rights"]>[number]) => ({
    ADMIN: tr("rôle Administrateur"), ROLE: tr("rôle {0}", [trStatus(account.role)]), POST: tr("poste occupé"), NONE: tr("non ouvert"), REFUSED: tr("refus individuel"),
    PERSONAL: right.until ? tr("permission individuelle, jusqu’au {0}", [day(right.until)]) : tr("permission individuelle"),
  })[right.origin];
  return (
    <BusinessDetail>
      <header className="min-w-0 space-y-3 border-b border-dtsc-border pb-4">
        <h2 className="break-words text-title text-dtsc-ink">{account.name}</h2>
        <p className="break-words text-sm text-dtsc-muted [overflow-wrap:anywhere]">{account.email}</p>
        <div className="flex min-w-0 flex-wrap gap-2"><StatusBadge tone={consoleStatusTone(account.status)}>{trStatus(account.status)}</StatusBadge><StatusBadge tone={account.role === "CLIENT" ? "neutral" : "info"}>{trStatus(account.role)}</StatusBadge></div>
        <div className="flex min-w-0 flex-wrap gap-2 empty:hidden">
          {mayChange ? <Button type="button" onClick={() => setForm("access")}><UserCog aria-hidden="true" />{tr("Rôle et état")}</Button> : null}
          {may.manage && account.limits.own ? <Button type="button" variant="outline" onClick={() => setForm("limits")}><Gauge aria-hidden="true" />{tr("Limites de l’assistant")}</Button> : null}
        </div>
        {may.self ? <p className="text-sm text-dtsc-muted">{tr("C’est votre compte : une autre personne change votre rôle ou votre état.")}</p> : null}
      </header>
      <BusinessDetailGrid>
        {account.post ? <BusinessDetailField label={tr("Poste à DTSC")} value={account.post} /> : null}
        {account.jobTitle && !account.post ? <BusinessDetailField label={tr("Fonction")} value={account.jobTitle} /> : null}
        {account.phone ? <BusinessDetailField label={tr("Téléphone")} value={account.phone} /> : null}
        <BusinessDetailField label={tr("Créé le")} value={day(account.createdAt)} />
        <BusinessDetailField
          label={tr("Assistant IA")}
          value={<>{tr("{0} messages et {1} tokens par jour", [count(account.limits.messages), count(account.limits.tokens)])}<span className="block text-sm font-normal text-dtsc-muted">{account.limits.own ? tr("Dans l’espace DTSC.") : tr("Limite de l’offre {0}.", [account.limits.offer ?? "—"])}</span></>}
        />
        {account.signIn ? <BusinessDetailField
          label={tr("Connexion")}
          value={<>{account.signIn.twoFactor ? tr("Double authentification activée") : tr("Mot de passe seul")}<span className="block text-sm font-normal text-dtsc-muted">{account.signIn.sessions ? tr("Connexions ouvertes : {0}. Dernière activité le {1}.", [account.signIn.sessions, when(account.signIn.lastSeenAt!)]) : tr("Aucune connexion ouverte.")}</span></>}
        /> : null}
      </BusinessDetailGrid>

      {account.companies.length ? (
        <BusinessDetailSection title={tr("Entreprises")}>
          <ul className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border text-sm">
            {account.companies.map((company) => (
              <li key={company.id} className="flex min-h-11 min-w-0 flex-wrap items-center justify-between gap-x-4 py-1">
                {may.companies ? <Link href={`/admin/organizations?organization=${encodeURIComponent(company.id)}`} className="inline-flex min-h-11 items-center break-words font-medium text-dtsc-blue underline underline-offset-4">{company.name}</Link> : <span className="break-words font-medium">{company.name}</span>}
                <span className="text-dtsc-muted">{trStatus(company.role)}</span>
              </li>
            ))}
          </ul>
        </BusinessDetailSection>
      ) : null}

      {account.rights ? (
        <BusinessDetailSection title={tr("Ce que cette personne peut ouvrir")} description={account.status === "ACTIVE" ? tr("Calculé avec les règles qui protègent les pages.") : tr("Ce compte n’est pas actif : rien n’est ouvert tant qu’il ne l’est pas.")}>
          <div data-account-rights className="min-w-0 space-y-4">
            {spaces.map((space) => (
              <div key={space.label} className="min-w-0">
                <h5 className="text-meta font-medium text-dtsc-muted">{space.label}</h5>
                <ul className="min-w-0 divide-y divide-dtsc-border text-sm">
                  {space.sections.map((section) => {
                    const right = account.rights!.find((item) => item.section === section.id);
                    return right ? (
                      <li key={section.id} data-right={section.id} data-right-level={right.level} data-right-origin={right.origin} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                        <span className="min-w-0 break-words text-dtsc-ink">{section.label}<span className="block text-meta text-dtsc-muted">{origin(right)}</span></span>
                        <StatusBadge tone={right.origin === "REFUSED" ? "danger" : LEVEL_TONE[right.level]}>{level[right.level]}</StatusBadge>
                      </li>
                    ) : null;
                  })}
                </ul>
              </div>
            ))}
          </div>
        </BusinessDetailSection>
      ) : null}

      {account.permissions.length ? (
        <BusinessDetailSection title={tr("Permissions individuelles")}>
          <ul className="min-w-0 divide-y divide-dtsc-border border-y border-dtsc-border text-sm">
            {account.permissions.map((permission) => (
              <li key={permission.id} className="min-w-0 py-2">
                <p className="break-words font-medium text-dtsc-ink">{tr(permission.label)}{permission.effect === "DENY" ? ` · ${tr("refusée")}` : ""}</p>
                <p className="break-words text-meta text-dtsc-muted">{[permission.until ? tr("jusqu’au {0}", [day(permission.until)]) : tr("sans date de fin"), permission.reason].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ul>
        </BusinessDetailSection>
      ) : null}

      <BusinessDetailSection title={tr("Historique du compte")} action={may.log && account.role !== "CLIENT" ? <Link href={`/admin/security-audit?focus=security-traces&userId=${encodeURIComponent(account.id)}`} className="inline-flex min-h-11 items-center text-sm font-medium text-dtsc-blue underline underline-offset-4">{tr("Ses gestes dans la Console")}</Link> : null}>
        {account.history.length ? (
          <ol className="min-w-0 space-y-3">
            {account.history.map((event) => (
              <li key={event.id} className="min-w-0 border-l-2 border-dtsc-border pl-3 text-sm">
                <p className="break-words font-medium text-dtsc-ink">{event.title}</p>
                <p className="text-meta text-dtsc-muted">{[event.by, when(event.at)].filter(Boolean).join(" · ")}</p>
                {event.changes.length ? <AuditChanges changes={event.changes} /> : null}
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-dtsc-muted">{tr("Aucun changement enregistré.")}</p>}
      </BusinessDetailSection>
      {form === "access" ? <AccessForm account={account} admin={may.admin} onClose={() => setForm(null)} /> : null}
      {form === "limits" ? <LimitsForm account={account} onClose={() => setForm(null)} /> : null}
    </BusinessDetail>
  );
}

function AccessForm({ account, admin, onClose }: { account: ConsoleAccount; admin: boolean; onClose: () => void }) {
  const { tr, trStatus } = useConsoleCopy();
  const router = useRouter();
  const refusal = (code?: string) => ({
    ADMIN_ROLE_RESERVED: tr("Seul un administrateur peut donner, modifier ou suspendre un accès administrateur."),
    SELF_ROLE_CHANGE_PROTECTED: tr("Vous ne pouvez pas modifier votre propre rôle. Demandez à un autre administrateur."),
    SELF_SUSPENSION_PROTECTED: tr("Vous ne pouvez pas suspendre votre propre compte."),
    LAST_ADMIN_PROTECTED: tr("Ce compte est le dernier administrateur actif. Nommez-en un autre avant ce changement."),
  } as Record<string, string>)[code ?? ""];
  return (
    <ConsolePanelForm title={tr("Rôle et état de {0}", [account.name])} submitLabel={tr("Enregistrer")} onClose={onClose} onSubmit={async (data) => {
      // A suspension comes first: when both change, access is cut before anything else.
      const steps = (["status", "role"] as const).filter((field) => String(data.get(field)) !== account[field]);
      for (const field of steps) {
        const response = await consoleFetch(`/api/admin/users/${account.id}/${field}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [field]: data.get(field) }) }).catch(() => null);
        if (!response?.ok) {
          const body = await response?.json().catch(() => null) as { reasonCode?: string; message?: string } | null;
          toastError(refusal(body?.reasonCode) ?? body?.message ?? (response ? tr("La modification a été refusée.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez.")));
          // The state may already be saved when the role is refused: the sheet shows what is true now.
          router.refresh();
          return false;
        }
        // The account keeps its value until the second person answers.
        if (!awaitsApproval(response)) toastSuccess(field === "role" ? tr("Rôle modifié.") : tr("État modifié."));
      }
      return true;
    }}>
      <FormField label={tr("Rôle")} hint={tr("Client : aucun accès à la Console. Manager et Support : les rubriques ouvertes dans « Accès ».")}>
        <select name="role" defaultValue={account.role} className={`min-h-11 ${control}`}>{["CLIENT", "SUPPORT", "MANAGER", "ADMIN"].filter((value) => admin || value !== "ADMIN").map((value) => <option key={value} value={value}>{trStatus(value)}</option>)}</select>
      </FormField>
      <FormField label={tr("État")} hint={tr("Suspendu : la personne est déconnectée et ne peut plus entrer. Ses données restent.")}>
        <select name="status" defaultValue={account.status} className={`min-h-11 ${control}`}>{["ACTIVE", "SUSPENDED", "PENDING"].map((value) => <option key={value} value={value}>{trStatus(value)}</option>)}</select>
      </FormField>
      <p className="text-sm text-dtsc-muted">{tr("Votre identité est demandée avant l’enregistrement.")}</p>
    </ConsolePanelForm>
  );
}

function LimitsForm({ account, onClose }: { account: ConsoleAccount; onClose: () => void }) {
  const { tr } = useConsoleCopy();
  return (
    <ConsolePanelForm title={tr("Limites de l’assistant")} submitLabel={tr("Enregistrer")} onClose={onClose} onSubmit={async (data) => {
      const response = await consoleFetch(`/api/admin/users/${account.id}/limits`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.fromEntries(data)) }).catch(() => null);
      if (response?.ok) toastSuccess(tr("Limites enregistrées."));
      else toastError(response ? tr("Les limites n’ont pas été enregistrées.") : tr("Connexion interrompue. Votre saisie est conservée : réessayez."));
      return Boolean(response?.ok);
    }}>
      <p className="text-sm text-dtsc-muted">{tr("Ces limites comptent quand {0} utilise l’assistant dans l’espace DTSC.", [account.name])}</p>
      <FormField label={tr("Messages par jour")} required><Input name="dailyMessageLimit" type="number" inputMode="numeric" min={1} max={1000} required defaultValue={account.limits.messages} className="sm:max-w-48" /></FormField>
      <FormField label={tr("Tokens par jour")} hint={tr("Un token vaut environ trois quarts de mot.")} required><Input name="dailyTokenLimit" type="number" inputMode="numeric" min={1000} max={2_000_000} required defaultValue={account.limits.tokens} className="sm:max-w-48" /></FormField>
    </ConsolePanelForm>
  );
}
