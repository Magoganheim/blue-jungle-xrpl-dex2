import { useSyncExternalStore } from "react";
import { walletHoldings, type WalletAssets } from "@/lib/ledger";

export type AssetSnap = WalletAssets & { at: number; loading: boolean };

const empty: AssetSnap = { address: "", xrp: 0, reserve: 0, total: 0, lines: [], at: 0, loading: false };
let snap: AssetSnap = empty;
const listeners = new Set<() => void>();
let timer = 0;
let watching = "";
let seq = 0;

function emit(next: AssetSnap) {
  snap = next;
  for (const listener of listeners) listener();
}

async function load(address: string, ticket: number) {
  try {
    const row = await walletHoldings({ data: { account: address } });
    if (ticket !== seq || watching !== address) return;
    emit({ ...row, at: Date.now(), loading: false });
  } catch {
    if (ticket !== seq || watching !== address) return;
    emit({ ...snap, address, loading: false });
  }
}

export function watchWallet(address: string) {
  if (typeof window === "undefined") return;
  if (address === watching && (timer || !address)) return;
  window.clearInterval(timer);
  timer = 0;
  watching = address;
  seq += 1;
  const ticket = seq;
  if (!address) {
    emit(empty);
    return;
  }
  emit({ ...empty, address, loading: true });
  void load(address, ticket);
  timer = window.setInterval(() => void load(address, ticket), 15_000);
}

export function refreshHoldings() {
  if (!watching) return;
  void load(watching, seq);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useWalletAssets() {
  return useSyncExternalStore(subscribe, () => snap, () => empty);
}
