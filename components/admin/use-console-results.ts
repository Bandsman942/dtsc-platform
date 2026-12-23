"use client";

import { useEffect, useState } from "react";
import type { ConsolePagination } from "@/lib/console/console-pagination";

export function useConsoleResults<T>(endpoint: string, filter: string, enabled = true) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<T & { pagination: ConsolePagination }>();
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const params = new URLSearchParams(filter);
    params.set("page", String(page));
    params.set("search", query);
    setState("loading");
    const timer = window.setTimeout(() => {
      fetch(endpoint + "?" + params, { signal: controller.signal, cache: "no-store" })
        .then(async response => {
          if (!response.ok) throw new Error();
          const body = await response.json();
          if (!body?.pagination) throw new Error();
          if (controller.signal.aborted) return;
          setResult(body);
          setState("ready");
        })
        .catch(() => { if (!controller.signal.aborted) setState("error"); });
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [enabled, endpoint, filter, page, query, attempt]);
  return { query, setQuery: (value: string) => { setPage(1); setQuery(value); }, setPage,
    page: result?.pagination.page ?? 1, pageCount: result?.pagination.totalPages ?? 1,
    filteredCount: result?.pagination.total ?? 0, state, result, retry: () => setAttempt(n => n + 1) };
}
