import { useSyncExternalStore } from "react";

export type LaunchEvent = {
  id: string;
  kind: "lp" | "issuer";
  currency: string;
  issuer: string;
  symbol: string;
  born: number;
};

const DAY = 24 * 60 * 60 * 1000;
const KEY = "jungle-launch-feed";
let rows: LaunchEvent[] = [];
const listeners = new Set<() => void>();
let restored = false;

function publish() {
  const now = Date.now();
  rows = rows
    .filter((row) => now - row.born < DAY && now - row.born >= 0)
    .sort((a, b) => b.born - a.born)
    .slice(0, 40);
  for (const listener of listeners) listener();
  try {
    localStorage.setItem(KEY, JSON.stringify(rows));
  } catch {
    /* the list still works for this tab */
  }
}

export function restoreLaunchFeed() {
  if (restored || typeof localStorage === "undefined") return;
  restored = true;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]") as LaunchEvent[];
    if (Array.isArray(raw)) {
      rows = raw.filter(
        (row) =>
          row &&
          (row.kind === "lp" || row.kind === "issuer") &&
          typeof row.born === "number" &&
          typeof row.issuer === "string" &&
          typeof row.currency === "string",
      );
    }
  } catch {
    /* ignore a bad cache */
  }
  publish();
}

export function addLaunch(event: Omit<LaunchEvent, "id">) {
  restoreLaunchFeed();
  const id = `${event.currency}:${event.issuer}`;
  const prev = rows.find((row) => row.currency === event.currency && row.issuer === event.issuer);
  if (prev) {
    if (event.kind === "lp" && prev.kind !== "lp") {
      rows = rows.map((row) => (row.id === prev.id ? { ...row, kind: "lp", born: event.born, symbol: event.symbol || row.symbol } : row));
      publish();
      return true;
    }
    return false;
  }
  const blank = event.currency ? rows.find((row) => row.issuer === event.issuer && row.currency === "") : undefined;
  if (blank) {
    rows = rows.map((row) => (row.id === blank.id ? { ...event, id, kind: event.kind } : row));
    publish();
    return true;
  }
  rows = [{ ...event, id }, ...rows];
  publish();
  return true;
}

export function useLaunchFeed() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => rows,
    () => rows,
  );
}
