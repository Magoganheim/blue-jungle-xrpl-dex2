import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { addLaunch, restoreLaunchFeed } from "@/lib/launch-feed";
import { currencyLabel, launchPairs, recentPoolCreates, tradableTokens } from "@/lib/ledger";
import { allTokens, registerLiveToken } from "@/lib/market";

type Snap = { hidden: number; launches: number };

const RIPPLE_EPOCH = 946684800;
const DAY = 24 * 60 * 60 * 1000;
const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const FRESH_KEY = "jungle-fresh-accounts";
let snap: Snap = { hidden: 0, launches: 0 };
const listeners = new Set<() => void>();
let started = false;
const seen = new Set<string>();
const freshAccounts = new Map<string, number>();
let freshLoaded = false;

function publish(next: Snap) {
  snap = next;
  for (const listener of listeners) listener();
}

export function useDiscover() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snap,
    () => snap,
  );
}

export function bootDiscover() {
  if (started || typeof window === "undefined") return;
  started = true;
  restoreLaunchFeed();
  loadFresh();
  void loadBook();
  void backfillPools();
  connect();
}

function connect() {
  let socket: WebSocket;
  try {
    socket = new WebSocket("wss://xrplcluster.com");
  } catch {
    window.setTimeout(connect, 4000);
    return;
  }
  socket.onopen = () => {
    socket.send(JSON.stringify({ id: 1, command: "subscribe", streams: ["transactions"] }));
  };
  socket.onmessage = (event) => {
    let message: { type?: string; validated?: boolean; engine_result?: string; transaction?: unknown; tx_json?: unknown; meta?: unknown };
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (message.type !== "transaction" || message.validated !== true) return;
    const meta = message.meta as { TransactionResult?: string } | undefined;
    const result = meta?.TransactionResult || message.engine_result;
    if (result && result !== "tesSUCCESS") return;
    const body = message as { meta?: unknown; metaData?: unknown };
    noteLedger(message.transaction ?? message.tx_json, body.meta ?? body.metaData);
  };
  socket.onclose = () => window.setTimeout(connect, 3000);
  socket.onerror = () => socket.close();
}

function noteLedger(tx: unknown, meta: unknown) {
  const born = Date.now();
  const created = createdAccounts(meta);
  if (created.length) {
    for (const address of created) freshAccounts.set(address, born);
    pruneFresh(born);
    saveFresh();
  } else {
    pruneFresh(born);
  }
  for (const pair of launchPairs(tx)) {
    record(pair.currency, pair.issuer, pair.code, "lp", born);
  }
  const row = tx && typeof tx === "object" ? (tx as Record<string, unknown>) : null;
  if (row?.TransactionType === "AccountSet" && Number(row.SetFlag) === 8 && typeof row.Account === "string") {
    const created = freshAccounts.get(row.Account);
    if (created && born - created < DAY) record("", row.Account, "NEW", "issuer", created);
  }
  for (const pair of iouIssuers(tx)) {
    const created = freshAccounts.get(pair.issuer);
    if (!created || born - created >= DAY) continue;
    record(pair.currency, pair.issuer, pair.code, "issuer", created);
  }
}

function record(currency: string, issuer: string, code: string, kind: "lp" | "issuer", born: number) {
  if (!ADDR.test(issuer)) return;
  const now = Date.now();
  if (now - born >= DAY || born > now + 60_000) return;
  const symbol = code || (currency ? currencyLabel(currency) : "NEW");
  const fresh = addLaunch({ kind, currency, issuer, symbol, born });
  const recent = fresh && now - born < 2 * 60 * 1000;
  if (!currency) {
    if (recent) toast(`New issuer: ${issuer.slice(0, 6)}`);
    return;
  }
  const key = `${currency}:${issuer}`;
  if (!seen.has(key)) {
    seen.add(key);
    if (!allTokens().some((token) => token.currency === currency && token.issuer === issuer)) {
      registerLiveToken({ code: symbol, currency, issuer, launch: true });
      publish({ hidden: snap.hidden, launches: snap.launches + 1 });
    }
  }
  if (recent) toast(kind === "lp" ? `New LP: ${symbol}` : `New issuer: ${symbol}`);
}

function pruneFresh(now: number) {
  let dropped = false;
  for (const [address, born] of freshAccounts) {
    if (now - born >= DAY || born > now + 60_000) {
      freshAccounts.delete(address);
      dropped = true;
    }
  }
  if (dropped) saveFresh();
}

function loadFresh() {
  if (freshLoaded || typeof localStorage === "undefined") return;
  freshLoaded = true;
  try {
    const raw = JSON.parse(localStorage.getItem(FRESH_KEY) || "[]") as unknown;
    if (!Array.isArray(raw)) return;
    const now = Date.now();
    for (const pair of raw) {
      if (!Array.isArray(pair) || typeof pair[0] !== "string" || typeof pair[1] !== "number") continue;
      if (!ADDR.test(pair[0]) || now - pair[1] >= DAY || pair[1] > now + 60_000) continue;
      freshAccounts.set(pair[0], pair[1]);
    }
  } catch {
    /* ignore a bad cache */
  }
}

function saveFresh() {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(FRESH_KEY, JSON.stringify([...freshAccounts]));
  } catch {
    /* the live set still works for this tab */
  }
}

function createdAccounts(meta: unknown) {
  const nodes = meta && typeof meta === "object" ? (meta as { AffectedNodes?: unknown }).AffectedNodes : undefined;
  if (!Array.isArray(nodes)) return [];
  const out: string[] = [];
  for (const node of nodes) {
    if (!node || typeof node !== "object") continue;
    const created = (node as { CreatedNode?: { LedgerEntryType?: string; NewFields?: { Account?: string } } }).CreatedNode;
    if (created?.LedgerEntryType !== "AccountRoot") continue;
    const account = created.NewFields?.Account;
    if (typeof account === "string" && ADDR.test(account)) out.push(account);
  }
  return out;
}

function iouIssuers(tx: unknown) {
  if (!tx || typeof tx !== "object") return [];
  const row = tx as Record<string, unknown>;
  const out: { currency: string; issuer: string; code: string }[] = [];
  for (const field of [row.Amount, row.Amount2, row.LimitAmount, row.TakerGets, row.TakerPays]) {
    if (!field || typeof field !== "object") continue;
    const iou = field as { currency?: unknown; issuer?: unknown };
    if (typeof iou.currency !== "string" || typeof iou.issuer !== "string" || iou.currency === "XRP") continue;
    if (!ADDR.test(iou.issuer)) continue;
    const currency = iou.currency.toUpperCase();
    out.push({ currency, issuer: iou.issuer, code: currencyLabel(currency) });
  }
  return out;
}

async function backfillPools() {
  try {
    const page = await recentPoolCreates();
    const closeMs = page.close > 0 ? (page.close + RIPPLE_EPOCH) * 1000 : Date.now();
    for (const row of page.found) {
      const lag = page.index > row.ledger ? (page.index - row.ledger) * 4000 : 0;
      const born = closeMs - lag;
      if (Date.now() - born >= DAY) continue;
      record(row.currency, row.issuer, row.code, "lp", born);
    }
  } catch {
    /* the live stream still catches the next pool */
  }
}

async function loadBook() {
  try {
    const book = await tradableTokens();
    for (let i = 0; i < book.tokens.length; i++) {
      const token = book.tokens[i];
      if (!token) continue;
      seen.add(`${token.currency}:${token.issuer}`);
      registerLiveToken({ ...token, quiet: i < book.tokens.length - 1 });
    }
  } catch {
    /* BCHAMP stays tradable if the directory is down */
  }
}
