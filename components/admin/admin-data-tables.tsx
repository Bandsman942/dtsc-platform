"use client";

import { EmptyState } from "@/components/workspace/empty-state";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import Link from "next/link";
import { useState } from "react";
import type { TicketPriority, TicketStatus, UserRole, UserStatus } from "@prisma/client";
import { AdminUsersMobileList } from "@/components/admin/admin-users-mobile-list";
import { ListControls } from "@/components/ui/list-controls";
import { UserLimitsForm } from "@/components/admin/user-limits-form";
import { UserRoleSelect } from "@/components/admin/user-role-select";
import { UserStatusSelect } from "@/components/admin/user-status-select";
import { useSmartList } from "@/lib/hooks/use-smart-list";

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

type AdminConversation = {
  id: string;
  title: string;
  user: { email: string };
  _count: { messages: number };
};

type AdminTicket = {
  id: string;
  subject: string;
  status: TicketStatus;
  priority: TicketPriority;
  user: { email: string };
};

const userRoles: UserRole[] = ["ADMIN", "MANAGER", "CLIENT", "SUPPORT"];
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
const defaultUserColumnWidths = Object.fromEntries(userTableColumns.map((column) => [column.key, column.width])) as Record<UserTableColumnKey, number>;

export function AdminDataTables({
  users,
  conversations,
  tickets,
  showUsers = true,
  showActivity = true,
  canManageUsers = true,
  canManageAdmins = false,
}: {
  users: ManagedUser[];
  conversations: AdminConversation[];
  tickets: AdminTicket[];
  showUsers?: boolean;
  showActivity?: boolean;
  canManageUsers?: boolean;
  /** Only an administrator gives, changes or suspends an administrator account. */
  canManageAdmins?: boolean;
}) {
  const { tr, trStatus, dateLocale } = useConsoleCopy();
  const formatDate = (value: string) => new Date(value).toLocaleDateString(dateLocale, { day: "2-digit", month: "short", year: "numeric" });
  const conversationList = useSmartList({
    items: conversations,
    pageSize: 8,
    getSearchText: (conversation) => `${conversation.title} ${conversation.user.email} ${conversation._count.messages}`,
  });
  const ticketList = useSmartList({
    items: tickets,
    pageSize: 8,
    getSearchText: (ticket) => `${ticket.subject} ${ticket.user.email} ${ticket.status} ${ticket.priority}`,
  });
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
      const nextWidth = Math.max(column.minWidth, startWidth + nextX - startX);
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
      {showUsers && (
        <section className="dtsc-card min-w-0 overflow-hidden p-4 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-black text-dtsc-ink">{tr("Utilisateurs et droits d’accès")}</h2>
              <p className="text-sm text-dtsc-muted">{tr("Modifiez les rôles et suspendez les accès sans intervention technique.")}</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <Link href="/admin/users" className="inline-flex min-h-11 items-center rounded-full border border-dtsc-border px-3 py-1.5 font-bold text-dtsc-muted hover:bg-dtsc-soft">
                {tr("Tous")}
              </Link>
              {userRoles.map((userRole) => (
                <Link
                  key={userRole}
                  href={`/admin/users?role=${userRole}`}
                  className="inline-flex min-h-11 items-center rounded-full border border-dtsc-border px-3 py-1.5 font-bold text-dtsc-muted hover:bg-dtsc-soft"
                >
                  {trStatus(userRole)}
                </Link>
              ))}
            </div>
          </div>
          <AdminUsersMobileList users={users} canManage={canManageUsers} canManageAdmins={canManageAdmins} formatDate={formatDate} />
          <p className="mt-3 hidden text-xs font-semibold text-dtsc-muted md:block">{tr("Faites défiler horizontalement et tirez le bord droit d'un en-tête pour ajuster une colonne.")}</p>
          <div className="mt-4 hidden max-w-full overflow-x-auto overscroll-x-contain rounded-2xl border border-dtsc-border md:block">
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
                            [column.key]: Math.max(column.minWidth, current[column.key] + (keyboardEvent.key === "ArrowRight" ? 24 : -24)),
                          }));
                        }}
                        className="absolute right-0 top-0 h-full w-3 cursor-col-resize touch-none border-r border-transparent hover:border-cyan-400"
                      />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-dtsc-border text-dtsc-muted">
                {users.map((managedUser) => (
                  <tr key={managedUser.id}>
                    <td className="truncate px-3 py-3 font-bold text-dtsc-ink" title={managedUser.name}>{managedUser.name}</td>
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
        </section>
      )}

      {showActivity && (
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="dtsc-card p-6">
            <h2 className="font-black text-dtsc-ink">{tr("Conversations récentes")}</h2>
            <div className="mt-4">
              <ListControls
                query={conversationList.query}
                onQueryChange={conversationList.setQuery}
                page={conversationList.page}
                pageCount={conversationList.pageCount}
                totalCount={conversationList.totalCount}
                filteredCount={conversationList.filteredCount}
                placeholder={tr("Rechercher conversation ou email...")}
                onPageChange={conversationList.setPage}
              />
            </div>
            <div className="mt-4 divide-y divide-dtsc-border text-sm">
              {conversationList.paginatedItems.map((conversation) => (
                <div key={conversation.id} className="py-3">
                  <p className="font-bold text-dtsc-ink">{conversation.title}</p>
                  <p className="text-dtsc-muted">
                    {conversation.user.email} · {conversation._count.messages} {tr("messages")}
                  </p>
                </div>
              ))}
              {!conversationList.filteredCount && <EmptyState compact title={tr("Aucune conversation trouvée.")} />}
            </div>
          </div>
          <div className="dtsc-card p-6">
            <h2 className="font-black text-dtsc-ink">{tr("Tickets support")}</h2>
            <div className="mt-4">
              <ListControls
                query={ticketList.query}
                onQueryChange={ticketList.setQuery}
                page={ticketList.page}
                pageCount={ticketList.pageCount}
                totalCount={ticketList.totalCount}
                filteredCount={ticketList.filteredCount}
                placeholder={tr("Rechercher ticket, statut ou client...")}
                onPageChange={ticketList.setPage}
              />
            </div>
            <div className="mt-4 divide-y divide-dtsc-border text-sm">
              {ticketList.paginatedItems.map((ticket) => (
                <div key={ticket.id} className="py-3">
                  <p className="font-bold text-dtsc-ink">{ticket.subject}</p>
                  <p className="text-dtsc-muted">
                    {ticket.user.email} · {trStatus(ticket.status)} · {trStatus(ticket.priority)}
                  </p>
                </div>
              ))}
              {!ticketList.filteredCount && <EmptyState compact title={tr("Aucun ticket trouvé.")} />}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
