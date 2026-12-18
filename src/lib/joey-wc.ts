import type UniversalProvider from "@walletconnect/universal-provider";

/** XRPL methods Joey signs. `xrpl_signTransactionFor` is the co-signature a swap needs before anything is submitted. */
const METHODS = ["xrpl_signTransaction", "xrpl_signTransactionFor"];
const EVENTS = ["accountsChanged", "chainChanged"];

/** Public project id shipped in Joey's own WalletConnect toolkit. Override with VITE_REOWN_PROJECT_ID. */
const JOEY_TOOLKIT_PROJECT = "6fbf60cab61d67077e152c05fea4e4b0";

export type WcKind = "joey" | "katz" | "wc";

type Session = { topic: string; namespaces?: { xrpl?: { accounts?: string[]; methods?: string[] } } };

export type WcQr = {
  uri: string;
  deeplink: string;
  done: Promise<{ address: string; topic: string }>;
};

const LABEL: Record<WcKind, string> = {
  joey: "Joey",
  katz: "Katz",
  wc: "WalletConnect",
};

let providerPromise: Promise<UniversalProvider> | null = null;
let pending: WcQr | null = null;
let pendingAt = 0;
let pairGen = 0;
let activeKind: WcKind = "joey";

function projectId() {
  const env = import.meta.env as { VITE_REOWN_PROJECT_ID?: string; VITE_WALLETCONNECT_PROJECT_ID?: string };
  return env.VITE_REOWN_PROJECT_ID?.trim() || env.VITE_WALLETCONNECT_PROJECT_ID?.trim() || JOEY_TOOLKIT_PROJECT;
}

function label(kind: WcKind = activeKind) {
  return LABEL[kind];
}

function deeplinkFor(kind: WcKind, uri: string) {
  const encoded = encodeURIComponent(uri);
  if (kind === "joey") return `joey://settings/wc?uri=${encoded}`;
  if (kind === "katz") return `https://katzwallet.com/wc?uri=${encoded}`;
  return "";
}

function approvedAccount(session: Session, kind: WcKind) {
  const name = label(kind);
  const accounts = session.namespaces?.xrpl?.accounts ?? [];
  const main = accounts.find((account) => account.startsWith("xrpl:0:"));
  const picked = main ?? accounts.find((account) => /r[1-9A-HJ-NP-Za-km-z]{24,34}/.test(account));
  const address = picked?.match(/r[1-9A-HJ-NP-Za-km-z]{24,34}/)?.[0] ?? "";
  if (!address) {
    if (accounts.some((account) => account.startsWith("xrpl:1:") || account.startsWith("xrpl:2:"))) {
      throw new Error(`Switch ${name} to XRPL mainnet, then scan again.`);
    }
    throw new Error(`${name} did not share an account.`);
  }
  if (!main) throw new Error(`Switch ${name} to XRPL mainnet, then connect again.`);
  return address;
}

function adopt(provider: UniversalProvider, topic?: string) {
  const current = provider.session as Session | undefined;
  if (current && (!topic || current.topic === topic)) return current;
  const found = (provider.client.session.getAll() as Session[]).find((session) =>
    topic ? session.topic === topic : Boolean(session.namespaces?.xrpl),
  );
  if (found) provider.session = found as UniversalProvider["session"];
  return found;
}

function friendly(error: unknown, kind: WcKind = activeKind) {
  const name = label(kind);
  const message = error instanceof Error ? error.message : "";
  if (/reject|declin|denied|cancel/i.test(message)) return new Error(`You declined the request in ${name}.`);
  if (/expired/i.test(message)) return new Error(`That ${name} QR expired. Connect again.`);
  return error instanceof Error ? error : new Error(`${name} could not complete that.`);
}

async function loadProvider() {
  if (typeof window === "undefined") throw new Error("Connect the wallet in the browser.");
  if (!providerPromise) {
    providerPromise = (async () => {
      const host = globalThis as { Buffer?: unknown };
      if (!host.Buffer) {
        const { Buffer } = await import("buffer");
        host.Buffer = Buffer;
      }
      const mod = await import("@walletconnect/universal-provider");
      return mod.default.init({
        projectId: projectId(),
        logger: "silent",
        metadata: {
          name: "XRPL Jungle Dex",
          description: "Connecting does not let this site move funds. Every transaction still needs your approval.",
          url: window.location.origin,
          icons: [`${window.location.origin}/favicon.png`],
          redirect: { universal: window.location.href, native: window.location.href },
        },
      });
    })().catch((error: unknown) => {
      providerPromise = null;
      throw error;
    });
  }
  return providerPromise;
}

function present(kind: WcKind, qr: WcQr): WcQr {
  return { uri: qr.uri, deeplink: qr.uri ? deeplinkFor(kind, qr.uri) : "", done: qr.done };
}

/** Joey, Katz, and any other WalletConnect wallet share one pairing. The app that scans is the one that approves. */
export async function openWcQr(kind: WcKind): Promise<WcQr> {
  activeKind = kind;
  if (pending && Date.now() - pendingAt < 180_000) return present(kind, pending);
  pending = null;
  const provider = await loadProvider();
  const existing = adopt(provider);
  if (existing) {
    const { useDesk } = await import("@/lib/desk");
    const linked = useDesk.getState().linked;
    const linkedWc = linked?.provider === "joey" || linked?.provider === "katz" || linked?.provider === "wc";
    const same = !linkedWc || linked?.provider === kind;
    if (same) {
      return { uri: "", deeplink: "", done: Promise.resolve({ address: approvedAccount(existing, kind), topic: existing.topic }) };
    }
    try {
      await provider.disconnect();
    } catch {
      /* The previous session was already closed. */
    }
  }

  const gen = ++pairGen;
  let settled = false;
  let resolveUri: (uri: string) => void = () => undefined;
  let rejectUri: (error: Error) => void = () => undefined;
  const uriPromise = new Promise<string>((resolve, reject) => {
    resolveUri = (uri) => {
      if (settled) return;
      settled = true;
      resolve(uri);
    };
    rejectUri = (error) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
  });
  const onUri = (uri: string) => resolveUri(uri);
  provider.on("display_uri", onUri);
  const timer = window.setTimeout(() => rejectUri(new Error(`${label(kind)} QR did not start. Try again.`)), 12000);
  const sessionPromise = provider
    .connect({
      namespaces: { xrpl: { chains: ["xrpl:0"], methods: METHODS, events: EVENTS } },
    })
    .finally(() => {
      window.clearTimeout(timer);
      provider.removeListener("display_uri", onUri);
    });
  void sessionPromise.catch((error: unknown) => rejectUri(error instanceof Error ? error : new Error(`${label(kind)} did not share an account.`)));

  let uri = "";
  try {
    uri = await uriPromise;
  } catch (error) {
    if (gen === pairGen) {
      pending = null;
      providerPromise = null;
    }
    throw friendly(error, kind);
  }

  const done = sessionPromise
    .then((session) => {
      if (gen !== pairGen) throw new Error(`That ${label(kind)} QR expired. Connect again.`);
      if (!session) throw new Error(`${label(kind)} did not share an account.`);
      return { address: approvedAccount(session, kind), topic: session.topic };
    })
    .catch((error: unknown) => {
      if (gen === pairGen) pending = null;
      throw friendly(error, kind);
    });
  pending = { uri, deeplink: deeplinkFor(kind, uri), done };
  pendingAt = Date.now();
  return present(kind, pending);
}

export async function openJoeyQr() {
  return openWcQr("joey");
}

export async function hasJoeySession() {
  try {
    const provider = await loadProvider();
    return Boolean(adopt(provider));
  } catch {
    return false;
  }
}

export async function readJoeySession() {
  try {
    const provider = await loadProvider();
    const session = adopt(provider);
    if (!session) return null;
    return { address: approvedAccount(session, activeKind), topic: session.topic };
  } catch {
    return null;
  }
}

export async function signJoeyQr(
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  topic?: string,
  kind?: WcKind,
  opts?: { autofill?: boolean },
) {
  if (kind) activeKind = kind;
  try {
    if (opts?.autofill === false) return await signExact(from, tx, topic);
    const hashes = await signList(from, [tx], topic);
    return hashes[0] ?? "";
  } finally {
    window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
  }
}

export async function signJoeyQrList(
  from: string,
  txs: Array<{ TransactionType: string } & Record<string, unknown>>,
  topic?: string,
  kind?: WcKind,
) {
  if (kind) activeKind = kind;
  try {
    return await signList(from, txs, topic);
  } finally {
    window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
  }
}

async function signList(from: string, txs: Array<{ TransactionType: string } & Record<string, unknown>>, topic?: string) {
  const provider = await loadProvider();
  const session = adopt(provider, topic);
  const name = label();
  if (!session) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
  if (approvedAccount(session, activeKind) !== from) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
  if (!txs.length) throw new Error("Nothing to approve.");
  const plain = txs.map((tx) => cleanTx({ ...tx, Account: from }));
  const hashes: string[] = [];
  for (const tx of plain) {
    try {
      hashes.push(await signOne(provider, from, tx));
    } catch (error) {
      throw friendly(error);
    }
  }
  return hashes;
}

async function signOne(provider: UniversalProvider, from: string, tx: { TransactionType: string } & Record<string, unknown>) {
  const name = label();
  const { latestOwnTx } = await import("@/lib/ledger");
  const before = await latestOwnTx({ data: { account: from, type: tx.TransactionType } }).catch(() => ({ hash: "" }));
  const pendingRequest = provider.request<{ tx_blob?: string; hash?: string; tx_json?: { hash?: string } } | boolean>(
    {
      method: "xrpl_signTransaction",
      params: { tx_json: { ...tx, Account: from } },
    },
    "xrpl:0",
  );
  openWallet();
  const result = await pendingRequest;
  const hash = hashOf(result);
  if (hash) return hash;
  if (result && typeof result === "object" && result.tx_blob) {
    const { submitSigned } = await import("@/lib/ledger");
    const submitted = await submitSigned({ data: { txBlob: result.tx_blob } });
    if (submitted.hash) return submitted.hash;
  }
  for (let i = 0; i < 6; i++) {
    const found = await latestOwnTx({ data: { account: from, type: tx.TransactionType } }).catch(() => ({ hash: "" }));
    if (found.hash && found.hash !== before.hash) return found.hash;
    await new Promise((resolve) => window.setTimeout(resolve, 1500));
  }
  throw new Error(`Open ${name} and approve the request.`);
}

/** Submit a batch exactly as built. Autofill would break the other wallet's signature. */
async function signExact(from: string, tx: { TransactionType: string } & Record<string, unknown>, topic?: string) {
  const provider = await loadProvider();
  const session = adopt(provider, topic);
  const name = label();
  if (!session) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
  if (approvedAccount(session, activeKind) !== from) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
  const exact = cleanTx({ ...tx, Account: from });
  const pendingRequest = provider.request<{ tx_blob?: string; hash?: string; tx_json?: Record<string, unknown> } | boolean>(
    {
      method: "xrpl_signTransaction",
      params: {
        tx_json: exact,
        submit: true,
        autofill: false,
        options: { submit: true, autofill: false },
      },
    },
    "xrpl:0",
  );
  openWallet();
  let result: { tx_blob?: string; hash?: string; tx_json?: Record<string, unknown> } | boolean;
  try {
    result = await pendingRequest;
  } catch (error) {
    throw friendly(error);
  }
  const echoed = txBody(result);
  if (echoed && batchEchoChanged(exact, echoed)) {
    throw new Error(`${name} changed the swap. Decline it if it is still open. Nothing else should move.`);
  }
  const blob = blobOf(result);
  if (blob && (await blobMatches(exact, blob))) {
    const { submitSigned } = await import("@/lib/ledger");
    const submitted = await submitSigned({ data: { txBlob: blob } });
    if (submitted.hash) return submitted.hash;
  }
  const hash = hashOf(result);
  if (hash) return hash;
  throw new Error(`Open ${name} and approve the swap. Nothing was posted from here.`);
}

/** Co-sign a batch and return the signature. Joey must not submit it. */
export async function coSignJoeyQr(
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  topic?: string,
  kind?: WcKind,
) {
  if (kind) activeKind = kind;
  const name = label();
  try {
    const provider = await loadProvider();
    const session = adopt(provider, topic);
    if (!session) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
    if (approvedAccount(session, activeKind) !== from) throw new Error(`Reconnect ${name} from the connect dialog, then try again.`);
    const pendingRequest = provider.request<{ tx_blob?: string; tx_json?: Record<string, unknown> }>(
      {
        method: "xrpl_signTransactionFor",
        params: {
          tx_signer: from,
          submit: false,
          autofill: false,
          options: { submit: false, autofill: false },
          tx_json: cleanTx(tx),
        },
      },
      "xrpl:0",
    );
    openWallet();
    const result = await pendingRequest;
    const signed = txBody(result);
    const blob = blobOf(result);
    if (!signed && !blob) throw new Error(`${name} did not return the first signature. Nothing was posted.`);
    return { tx: signed, blob };
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/method|unsupported|not found|not allowed|namespace/i.test(message)) {
      throw new Error(`Reconnect ${name} from the connect dialog so it can sign a swap. Nothing was posted.`);
    }
    throw friendly(error);
  } finally {
    window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
  }
}

function txBody(row: unknown) {
  if (!row || typeof row !== "object") return undefined;
  const hit = row as { tx_json?: unknown; result?: unknown; TransactionType?: unknown };
  if (hit.TransactionType === "Batch") return hit as Record<string, unknown>;
  const candidate = hit.tx_json ?? hit.result;
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return undefined;
  return candidate as Record<string, unknown>;
}

function blobOf(row: unknown) {
  if (!row || typeof row !== "object") return "";
  const blob = (row as { tx_blob?: unknown }).tx_blob;
  return typeof blob === "string" ? blob.trim() : "";
}

function batchEchoChanged(sent: Record<string, unknown>, got: Record<string, unknown>) {
  if (got.TransactionType !== "Batch" || !Array.isArray(got.RawTransactions)) return false;
  return !sameBatch(sent, got);
}

async function blobMatches(sent: Record<string, unknown>, blob: string) {
  try {
    const { decode, encode } = await import("ripple-binary-codec");
    const got = decode(blob) as Record<string, unknown>;
    if (got.TransactionType !== "Batch" || typeof got.TxnSignature !== "string" || !got.TxnSignature) return false;
    if (got.Account !== sent.Account || Number(got.Sequence) !== Number(sent.Sequence) || Number(got.Flags) !== Number(sent.Flags)) return false;
    if (String(got.Fee ?? "") !== String(sent.Fee ?? "")) return false;
    return encodedInners(sent.RawTransactions, encode) === encodedInners(got.RawTransactions, encode) && encodedSigners(sent.BatchSigners) === encodedSigners(got.BatchSigners);
  } catch {
    return false;
  }
}

function encodedInners(raw: unknown, encode: (tx: Record<string, unknown>) => string) {
  if (!Array.isArray(raw)) return "";
  return raw
    .map((row) => {
      const body = row && typeof row === "object" ? ((row as { RawTransaction?: unknown }).RawTransaction ?? row) : null;
      return body && typeof body === "object" ? encode(body as Record<string, unknown>) : "";
    })
    .join(":");
}

function encodedSigners(raw: unknown) {
  if (!Array.isArray(raw)) return "";
  return raw
    .map((row) => {
      const signer = row && typeof row === "object" ? (row as { BatchSigner?: Record<string, unknown> }).BatchSigner : undefined;
      if (!signer) return "";
      return `${signer.Account ?? ""}:${String(signer.SigningPubKey ?? "").toUpperCase()}:${String(signer.TxnSignature ?? "").toUpperCase()}`;
    })
    .join("|");
}

function sameBatch(sent: Record<string, unknown>, got: Record<string, unknown>) {
  if (sent.TransactionType !== "Batch") return true;
  const sentRaw = Array.isArray(sent.RawTransactions) ? sent.RawTransactions.length : -1;
  const gotRaw = Array.isArray(got.RawTransactions) ? got.RawTransactions.length : -2;
  const sentSigners = Array.isArray(sent.BatchSigners) ? sent.BatchSigners.length : 0;
  const gotSigners = Array.isArray(got.BatchSigners) ? got.BatchSigners.length : 0;
  return got.Account === sent.Account && got.Sequence === sent.Sequence && got.Flags === sent.Flags && gotRaw === sentRaw && gotSigners === sentSigners;
}

function hashOf(row: unknown) {
  if (!row || typeof row !== "object") return "";
  const hit = row as { hash?: unknown; tx_json?: unknown; result?: unknown };
  for (const value of [hit.hash, nestedHash(hit.tx_json), nestedHash(hit.result)]) {
    if (typeof value === "string" && /^[A-F0-9]{64}$/i.test(value)) return value.toUpperCase();
  }
  return "";
}

function nestedHash(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const hash = (value as { hash?: unknown }).hash;
  return typeof hash === "string" ? hash : "";
}

function cleanTx(tx: { TransactionType: string } & Record<string, unknown>) {
  return Object.fromEntries(Object.entries(tx).filter(([, value]) => value !== undefined)) as {
    TransactionType: string;
  } & Record<string, unknown>;
}

function openWallet() {
  const name = label();
  const url = activeKind === "joey" ? "joey://settings/wc" : activeKind === "katz" ? "https://katzwallet.com" : "";
  window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name, url, qr: false } }));
}

export async function disconnectJoeyQr() {
  pending = null;
  const provider = providerPromise ? await providerPromise.catch(() => null) : null;
  providerPromise = null;
  if (!provider) return;
  try {
    adopt(provider);
    if (provider.session) await provider.disconnect();
  } catch {
    /* The session was already closed. */
  }
}
