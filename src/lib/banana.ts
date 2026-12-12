import { useSyncExternalStore } from "react";
import { inspectIssuer, liveMarket, type IssuerReport } from "@/lib/ledger";
import { allTokens, applyLiveQuote, marketStore } from "@/lib/market";
import { isClassicAddress } from "@/lib/wallets";

type Snap = { version: number; byIssuer: Record<string, IssuerReport> };

let snap: Snap = { version: 0, byIssuer: {} };
const listeners = new Set<() => void>();
let started = false;

function publish(byIssuer: Record<string, IssuerReport>) {
  snap = { version: snap.version + 1, byIssuer };
  for (const listener of listeners) listener();
}

export function useBanana(issuer: string) {
  const state = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snap,
    () => snap,
  );
  return state.byIssuer[issuer] ?? null;
}

export function noteLocal(issuer: string, report: IssuerReport) {
  if (!issuer || snap.byIssuer[issuer]?.flagged) return;
  publish({ ...snap.byIssuer, [issuer]: report });
}

const screened = new Set<string>();

export function screenIssuer(issuer: string) {
  if (!issuer || snap.byIssuer[issuer] || screened.has(issuer)) return;
  screened.add(issuer);
  void inspectIssuer({ data: { issuer } })
    .then((report) => publish({ ...snap.byIssuer, [issuer]: report }))
    .catch(() => {
      screened.delete(issuer);
    });
}

export function bootBanana() {
  if (started || typeof window === "undefined") return;
  started = true;
  void scan();
  window.setInterval(() => void scan(), 90_000);
}

async function scan() {
  const tokens = allTokens();
  const issuers = [...new Set(tokens.map((token) => token.issuer))];
  const next = { ...snap.byIssuer };
  for (const issuer of issuers) {
    if (!(await isClassicAddress(issuer))) continue;
    try {
      next[issuer] = await inspectIssuer({ data: { issuer } });
    } catch {
      /* keep the last report */
    }
  }
  publish(next);
  const xrpUsd = marketStore.getSnap().xrpUsd;
  for (const token of tokens) {
    if (!token.live || !token.currency) continue;
    try {
      const book = await liveMarket({ data: { currency: token.currency, issuer: token.issuer } });
      if (book.askXrp > 0) applyLiveQuote(token.symbol, book.askXrp * xrpUsd);
    } catch {
      /* the paper quote stays until the next pass */
    }
  }
}
