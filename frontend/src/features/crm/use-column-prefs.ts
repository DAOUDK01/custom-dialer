"use client";

import { useCallback, useState } from "react";

interface Column {
  id: string;
  defaultHidden?: boolean;
}

function load(key: string): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** Shown / hidden columns (or card fields), remembered per campaign in this browser. */
export function useColumnPrefs(scope: string, columns: Column[], prefix = "bd:leadcols") {
  const key = `${prefix}:${scope}`;
  const [state, setState] = useState<{ key: string; prefs: Record<string, boolean> }>(() => ({ key, prefs: load(key) }));
  // Campaign changed: read that campaign's preferences.
  const prefs = state.key === key ? state.prefs : load(key);
  if (state.key !== key) setState({ key, prefs });

  const isVisible = useCallback(
    (id: string) => prefs[id] ?? !columns.find((c) => c.id === id)?.defaultHidden,
    [prefs, columns],
  );

  const toggle = useCallback(
    (id: string) => {
      const next = { ...prefs, [id]: !isVisible(id) };
      window.localStorage.setItem(key, JSON.stringify(next));
      setState({ key, prefs: next });
    },
    [prefs, isVisible, key],
  );

  return { isVisible, toggle };
}
