import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { currencyLabel, launchPairs, tradableTokens } from "@/lib/ledger";
import { allTokens, registerLiveToken } from "@/lib/market";

type Snap = { hidden: number; launches: number };

let snap: Snap = { hidden: 0, launches: 0 };
const listeners = new Set<() => void>();
let started = false;
const seen = new Set<string>();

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
  void loadBook();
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
    let message: { type?: string; validated?: boolean; engine_result?: string; transaction?: unknown; tx_json?: unknown; meta?: { TransactionResult?: string } };
    try {
      message = JSON.parse(String(event.data));
    } catch {
      return;
    }
    if (message.type !== "transaction" || message.validated !== true) return;
    const result = message.meta?.TransactionResult || message.engine_result;
    if (result && result !== "tesSUCCESS") return;
    noteLaunches(message.transaction ?? message.tx_json);
  };
  socket.onclose = () => window.setTimeout(connect, 3000);
  socket.onerror = () => socket.close();
}

function noteLaunches(tx: unknown) {
  for (const pair of launchPairs(tx)) {
    const key = `${pair.currency}:${pair.issuer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (allTokens().some((token) => token.currency === pair.currency && token.issuer === pair.issuer)) continue;
    const code = currencyLabel(pair.currency);
    registerLiveToken({ code, currency: pair.currency, issuer: pair.issuer, launch: true });
    publish({ hidden: snap.hidden, launches: snap.launches + 1 });
    toast(`New launch: ${code}`);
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
