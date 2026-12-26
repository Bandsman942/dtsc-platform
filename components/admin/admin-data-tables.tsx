"use client";

import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { useState } from "react";
import type { UserRole, UserStatus } from "@prisma/client";
import { AdminUsersMobileList } from "@/components/admin/admin-users-mobile-list";
import { UserLimitsForm } from "@/components/admin/user-limits-form";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserStatusSelect } from "@/components/admin/user-status-select";

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  companyName: string | null;
  role: UserRole;
  status: UserStatus;
  dailyMessageLimit: number;
  dailyTokenLimit: number;
  createdAt: string;
  _count: { conversations: number };
};

const userTableColumns = [
  { key: "name", label: "Nom", width: 220, minWidth: 160 },
  { key: "email", label: "Email", width: 300, minWidth: 220 },
  { key: "role", label: "Rôle", width: 190, minWidth: 160 },
  { key: "status", label: "Statut", width: 180, minWidth: 150 },
  { key: "limits", label: "Limites / jour", width: 360, minWidth: 280 },
  { key: "conversations", label: "Conversations", width: 150, minWidth: 130 },
  { key: "createdAt", label: "Créé le", width: 170, minWidth: 140 },
] as const;
type UserTableColumnKey = (typeof userTableColumns)[number]["key"];
const MAX_COLUMN_WIDTH = 720;
const defaultUserColumnWidths = Object.fromEntries(userTableColumns.map((column) => [column.key, column.width])) as Record<UserTableColumnKey, number>;

/** Accounts: a list on a phone, a table from 768 px. */
export function AdminDataTables({ users, canManageUsers = true, canManageAdmins = false }: {
  users: ManagedUser[];
  canManageUsers?: boolean;
  /** Only an administrator gives, changes or suspends an administrator account. */
  canManageAdmins?: boolean;
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const formatDate = (value: string) => new Date(value).toLocaleDateString(dateLocale, { day: "2-digit", month: "short", year: "numeric" });
  const [userColumnWidths, setUserColumnWidths] = useState<Record<UserTableColumnKey, number>>(defaultUserColumnWidths);
  const userTableWidth = userTableColumns.reduce((sum, column) => sum + userColumnWidths[column.key], 0);

  function beginUserColumnResize(columnKey: UserTableColumnKey, startX: number) {
    const column = userTableColumns.find((item) => item.key === columnKey);
    if (!column) {
      return;
    }
    const startWidth = userColumnWidths[columnKey];
    const move = (moveEvent: MouseEvent | TouchEvent) => {
      const nextX = "touches" in moveEvent ? moveEvent.touches[0]?.clientX : moveEvent.clientX;
      if (typeof nextX !== "number") {
        return;
      }
      const nextWidth = Math.min(MAX_COLUMN_WIDTH, Math.max(column.minWidth, startWidth + nextX - startX));
      setUserColumnWidths((current) => ({ ...current, [columnKey]: nextWidth }));
    };
    const stop = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", stop);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", stop);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", stop);
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", stop);
  }

  return (
    <>
      <AdminUsersMobileList users={users} canManage={canManageUsers} canManageAdmins={canManageAdmins} formatDate={formatDate} />
      {/* `relative`: the hidden labels of the selects stay inside the scroll area. */}
      <div className="relative hidden max-w-full overflow-x-auto overscroll-x-contain rounded-group border border-dtsc-border bg-dtsc-surface md:block">
        <table className="text-left text-sm" style={{ minWidth: userTableWidth, width: userTableWidth, tableLayout: "fixed" }}>
          <colgroup>
            {userTableColumns.map((column) => (
              <col key={column.key} style={{ width: userColumnWidths[column.key] }} />
            ))}
          </colgroup>
          <thead className="text-dtsc-muted">
            <tr>
              {userTableColumns.map((column) => (
                <th key={column.key} className="relative select-none border-b border-dtsc-border bg-dtsc-page px-3 py-3 align-middle">
                  <span className="block truncate pr-3">{tr(column.label)}</span>
                  <span
                    role="separator"
                    aria-valuemin={column.minWidth}
                    aria-valuemax={MAX_COLUMN_WIDTH}
                    aria-valuenow={userColumnWidths[column.key]}
                    aria-orientation="vertical"
                    aria-label={tr("Redimensionner {0}", [tr(column.label)])}
                    tabIndex={0}
                    onMouseDown={(mouseEvent) => {
                      mouseEvent.preventDefault();
                      beginUserColumnResize(column.key, mouseEvent.clientX);
                    }}
                    onTouchStart={(touchEvent) => {
                      const firstTouch = touchEvent.touches[0];
                      if (firstTouch) {
                        beginUserColumnResize(column.key, firstTouch.clientX);
                      }
                    }}
                    onKeyDown={(keyboardEvent) => {
                      if (keyboardEvent.key !== "ArrowLeft" && keyboardEvent.key !== "ArrowRight") {
                        return;
                      }
                      keyboardEvent.preventDefault();
                      setUserColumnWidths((current) => ({
                        ...current,
                        [column.key]: Math.min(MAX_COLUMN_WIDTH, Math.max(column.minWidth, current[column.key] + (keyboardEvent.key === "ArrowRight" ? 24 : -24))),
                      }));
                    }}
                    className="absolute right-0 top-0 h-full w-3 cursor-col-resize touch-none border-r border-transparent hover:border-dtsc-blue focus-visible:border-dtsc-focus"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-dtsc-border text-dtsc-muted">
            {users.map((managedUser) => (
              <tr key={managedUser.id}>
                <td className="truncate px-3 py-3 font-semibold text-dtsc-ink" title={managedUser.name}>{managedUser.name}</td>
                <td className="truncate px-3 py-3" title={managedUser.email}>{managedUser.email}</td>
                <td className="px-3 py-3">{canManageUsers && (canManageAdmins || managedUser.role !== "ADMIN") ? <UserRoleSelect userId={managedUser.id} role={managedUser.role} canAssignAdmin={canManageAdmins} /> : trStatus(managedUser.role)}</td>
                <td className="px-3 py-3">{canManageUsers && (canManageAdmins || managedUser.role !== "ADMIN") ? <UserStatusSelect userId={managedUser.id} status={managedUser.status} /> : trStatus(managedUser.status)}</td>
                <td className="px-3 py-3">
                  {canManageUsers ? (
                    <UserLimitsForm
                      userId={managedUser.id}
                      dailyMessageLimit={managedUser.dailyMessageLimit}
                      dailyTokenLimit={managedUser.dailyTokenLimit}
                    />
                  ) : (
                    <span className="whitespace-nowrap">{tr("{0} messages · {1} tokens", [managedUser.dailyMessageLimit, managedUser.dailyTokenLimit])}</span>
                  )}
                </td>
                <td className="px-3 py-3">{managedUser._count.conversations}</td>
                <td className="whitespace-nowrap px-3 py-3">{formatDate(managedUser.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!users.length && <EmptyState compact title={tr("Aucun utilisateur ne correspond à votre recherche.")} />}
    </>
  );
}
