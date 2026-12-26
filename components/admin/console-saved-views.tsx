"use client";

import { Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { useConsoleCopy } from "@/components/admin/use-console-copy";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export type SavedView = { name: string; query: string };
const MAX_VIEWS = 8;
const SAFE_KEYS = new Set(["search", "status", "role", "source", "priority", "published", "paymentStatus",
  "organizationId", "planId", "assignedTo", "overdue", "provider", "result", "userId", "requestId",
  "pageSize", "category", "sectorId", "focus", "sort", "date", "period", "from", "until"]);

/** Views of a list kept in this browser, per person and per page. */
export function useSavedViews(pathname: string, userId: string) {
  const storageKey = `dtsc:console-filters:v1:${userId}:${pathname}`;
  const [saved, setSaved] = useState<SavedView[]>([]);
  useEffect(() => {
    try {
      const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) || "[]");
      setSaved(Array.isArray(stored) ? stored.filter((row): row is SavedView => Boolean(row) && typeof row.name === "string" && typeof row.query === "string").slice(0, MAX_VIEWS) : []);
    } catch { setSaved([]); }
  }, [storageKey]);
  const store = (views: SavedView[]) => {
    setSaved(views);
    try { window.localStorage.setItem(storageKey, JSON.stringify(views)); } catch { /* Saved views stay optional when storage is closed. */ }
  };
  return {
    saved,
    save: (name: string, current: URLSearchParams) => {
      const query = new URLSearchParams([...current].filter(([key, value]) => SAFE_KEYS.has(key) && value && value.length <= 120)).toString();
      store([{ name, query }, ...saved.filter((view) => view.name !== name)].slice(0, MAX_VIEWS));
    },
    remove: (name: string) => store(saved.filter((view) => view.name !== name)),
  };
}

export function ConsoleSavedViewsDialog({ open, saved, onSave, onRemove, onClose }: { open: boolean; saved: SavedView[]; onSave: (name: string) => void; onRemove: (name: string) => void; onClose: () => void }) {
  const { tr } = useConsoleCopy();
  const [name, setName] = useState("");
  const inputId = useId();
  return (
    <Dialog open={open} title={tr("Vues enregistrées")} description={tr("Gardez la recherche et les filtres en cours sous un nom. Ils restent dans ce navigateur.")} onClose={onClose} className="sm:max-w-md">
      <div className="grid min-w-0 gap-4">
        <form className="grid min-w-0 gap-2" onSubmit={(event) => { event.preventDefault(); const label = name.trim(); if (!label) return; onSave(label); setName(""); onClose(); }}>
          <label htmlFor={inputId} className="text-meta font-medium text-dtsc-ink">{tr("Nom de la vue")}</label>
          <div className="flex min-w-0 gap-2">
            <Input id={inputId} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder={tr("Ex. : clients actifs")} className="min-w-0 flex-1" />
            <Button type="submit" disabled={!name.trim()}>{tr("Enregistrer")}</Button>
          </div>
        </form>
        {saved.length ? (
          <ul className="divide-y divide-dtsc-border border-y border-dtsc-border">
            {saved.map((view) => (
              <li key={view.name} className="flex min-h-12 min-w-0 items-center justify-between gap-2">
                <span className="min-w-0 truncate text-body text-dtsc-ink">{view.name}</span>
                <Button type="button" variant="ghost" size="icon" aria-label={tr("Supprimer la vue {0}", [view.name])} onClick={() => onRemove(view.name)}><Trash2 aria-hidden="true" /></Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Dialog>
  );
}
