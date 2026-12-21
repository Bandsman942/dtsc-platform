"use client";

import { useState } from "react";
import { useAppLocale } from "@/components/i18n/locale-provider";
import { ListControls } from "@/components/ui/list-controls";
import { useConsoleResults } from "./use-console-results";

type Candidate = { id: string; name: string; email: string };

export function ConsoleUserPicker({ name, initialId = "", onChange, exclude, disabled }: {
  name: string; initialId?: string; onChange?: (user?: Candidate) => void; exclude?: Set<string>; disabled?: boolean;
}) {
  const en = useAppLocale() === "en";
  const [selected, setSelected] = useState<Candidate | undefined>(initialId ? { id: initialId, name: initialId, email: "" } : undefined);
  const list = useConsoleResults<{ users: Candidate[] }>(
    "/api/admin/client-organizations/candidates", name === "convertedUserId" ? "purpose=newsletter" : "", !disabled,
  );
  const options = (list.result?.users ?? []).filter(user => !exclude?.has(user.id));
  if (selected && !options.some(item => item.id === selected.id)) options.unshift(selected);
  return <div className="min-w-0">
    <ListControls query={list.query} onQueryChange={list.setQuery} page={list.page} pageCount={list.pageCount}
      totalCount={list.filteredCount} filteredCount={list.filteredCount} onPageChange={list.setPage} placeholder={en ? "Name or email" : "Nom ou adresse e-mail"} />
    {list.state === "error" && <button type="button" onClick={list.retry}>{en ? "Try again" : "Réessayer"}</button>}
    <select name={name} aria-label={en ? "User" : "Utilisateur"} value={selected?.id ?? ""} disabled={disabled}
      className="h-11 w-full min-w-0 truncate rounded-lg border border-dtsc-border bg-dtsc-page px-2 text-sm"
      onChange={event => {
        const user = options.find(item => item.id === event.target.value);
        setSelected(user);
        onChange?.(user);
      }}>
      <option value="">{en ? "Select a user" : "Choisir un utilisateur"}</option>
      {options.map(user => <option key={user.id} value={user.id}>{user.name} {user.email}</option>)}
    </select>
  </div>;
}
