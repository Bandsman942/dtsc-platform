"use client";

import { consoleStatusTone } from "@/components/admin/console-status-tone";
import { useState } from "react";
import { InternalFullScreenSurface } from "@/components/admin/internal-full-screen-surface";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { UserLimitsForm } from "@/components/admin/user-limits-form";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserStatusSelect } from "@/components/admin/user-status-select";
import type { ManagedUser } from "@/components/admin/admin-data-tables";
import { BusinessList, BusinessListItem } from "@/components/workspace/business-list";
import { StatusBadge } from "@/components/workspace/status-badge";

/** Below 768 px the accounts read as a list; the same actions as the table open in a full-screen detail. */
export function AdminUsersMobileList({ users, canManage, canManageAdmins, formatDate }: { users: ManagedUser[]; canManage: boolean; canManageAdmins: boolean; formatDate: (value: string) => string }) {
  const { tr, trStatus } = useConsoleCopy();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [close] = useState(() => () => setSelectedId(null));
  const selected = users.find((user) => user.id === selectedId);
  const block = "min-w-0 space-y-2 border-b border-dtsc-border pb-4";
  const heading = "text-xs font-bold uppercase text-dtsc-muted";
  return (
    <div data-console-users-mobile className="mt-4 md:hidden">
      <BusinessList ariaLabel={tr("Utilisateurs")}>
        {users.map((user) => (
          <BusinessListItem
            key={user.id}
            title={user.name}
            meta={`${user.email} · ${trStatus(user.role)}`}
            status={<StatusBadge tone={consoleStatusTone(user.status)}>{trStatus(user.status)}</StatusBadge>}
            onOpen={() => setSelectedId(user.id)}
            openLabel={tr("Ouvrir le compte {0}", [user.name])}
          />
        ))}
      </BusinessList>
      <InternalFullScreenSurface open={Boolean(selected)} title={selected?.name || tr("Utilisateur")} subtitle={selected?.email} onClose={close} level={2}>
        {selected ? (
          <div key={selected.id} data-console-user-detail className="min-w-0 space-y-4">
            <section className={block}><h3 className={heading}>{tr("Rôle")}</h3>{canManage && (canManageAdmins || selected.role !== "ADMIN") ? <UserRoleSelect userId={selected.id} role={selected.role} canAssignAdmin={canManageAdmins} /> : <p>{trStatus(selected.role)}</p>}</section>
            <section className={block}><h3 className={heading}>{tr("Statut")}</h3>{canManage && (canManageAdmins || selected.role !== "ADMIN") ? <UserStatusSelect userId={selected.id} status={selected.status} /> : <p>{trStatus(selected.status)}</p>}</section>
            <section className={block}>
              <h3 className={heading}>{tr("Limites quotidiennes")}</h3>
              {canManage
                ? <UserLimitsForm stacked userId={selected.id} dailyMessageLimit={selected.dailyMessageLimit} dailyTokenLimit={selected.dailyTokenLimit} />
                : <p>{tr("{0} messages · {1} tokens", [selected.dailyMessageLimit, selected.dailyTokenLimit])}</p>}
            </section>
            <dl className="grid grid-cols-2 gap-3">
              <div><dt className={heading}>{tr("Conversations")}</dt><dd className="font-black text-dtsc-ink">{selected._count.conversations}</dd></div>
              <div><dt className={heading}>{tr("Créé le")}</dt><dd className="font-black text-dtsc-ink">{formatDate(selected.createdAt)}</dd></div>
            </dl>
          </div>
        ) : null}
      </InternalFullScreenSurface>
    </div>
  );
}
