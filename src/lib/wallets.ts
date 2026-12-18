import { isJoeyAvailable, isUserRejection, JOEY_ERROR_CODES, JoeyRpcError, waitForJoey } from "@joeywallet/wallet-sdk";
import { FEE_DEST, walletBatch, xrpToDrops } from "@/lib/fees";
import { latestOwnTx, verifyFeePayment } from "@/lib/ledger";
import { pushXamanTx, xamanTxDone } from "@/lib/qr-connect";

const ALPHABET = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
const APP_NAME = "XRPL Jungle Dex";
const BRIDGE = "jungle-joey";

export type WalletKind = "joey" | "xaman" | "gem" | "crossmark" | "katz" | "wc";

export type WalletSession = { userToken?: string; appId?: string; topic?: string };

export function walletName(provider?: string | null) {
  if (provider === "joey") return "Joey";
  if (provider === "xaman") return "Xaman";
  if (provider === "gem") return "GemWallet";
  if (provider === "crossmark") return "Crossmark";
  if (provider === "katz") return "Katz";
  if (provider === "wc") return "WalletConnect";
  return "your wallet";
}

export type FeeAttempt = { tag: number; drops: string; from: string; hash?: string; url?: string; opened?: boolean };

export class FeePending extends Error {
  attempt: FeeAttempt;
  constructor(message: string, attempt: FeeAttempt) {
    super(message);
    this.attempt = attempt;
  }
}

type BridgeResult = { id: string; ok: boolean; address?: string; hash?: string; message?: string; attempt?: FeeAttempt; txJson?: string; blob?: string };

export async function isClassicAddress(address: string) {
  if (!address.startsWith("r") || address.length < 25 || address.length > 35) return false;
  const bytes = decodeBase58(address);
  if (!bytes || bytes.length !== 25 || bytes[0] !== 0) return false;
  return checksumOk(bytes);
}

/** Classic r-address, X-address, or either buried in a pasted line. */
export async function readAccount(input: string) {
  const text = input.trim();
  const classics = text.match(/r[1-9A-HJ-NP-Za-km-z]{24,34}/g) ?? [];
  for (const candidate of classics) {
    if (await isClassicAddress(candidate)) return candidate;
  }
  const xs = text.match(/X[1-9A-HJ-NP-Za-km-z]{40,60}/g) ?? [];
  for (const candidate of xs) {
    const classic = await xAddressToClassic(candidate);
    if (classic) return classic;
  }
  return null;
}

export function connectJoey(): Promise<string> {
  if (typeof window === "undefined") return Promise.reject(new Error("Connect Joey in the browser."));
  if (isJoeyPopup()) return connectJoeyHere();
  if (isFramed() && !isJoeyAvailable()) return bridgeConnect();
  return connectJoeyHere();
}

export async function restoreJoey() {
  if (typeof window === "undefined" || isFramed() || isJoeyPopup()) return null;
  try {
    const joey = await loadJoey(1500);
    const { accounts, chain } = await joey.connect({ silent: true });
    const address = accounts[0]?.address;
    if (!address || (chain && chain !== "xrpl:0")) return null;
    return (await isClassicAddress(address)) ? address : null;
  } catch {
    return null;
  }
}

/** Runs inside the Joey popup. No-ops on the desk itself. */
export function installJoeyBridge() {
  if (typeof window === "undefined" || !isJoeyPopup()) return () => undefined;
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== window.location.origin) return;
    const data = event.data as { source?: string; dir?: string; id?: string; op?: string; account?: string; tx?: Record<string, unknown>; xrp?: number; autofill?: boolean };
    const id = data.id;
    const op = data.op;
    if (!data || data.source !== BRIDGE || data.dir !== "req" || !id || !op) return;
    void handleBridge({ id, op, account: data.account, tx: data.tx, xrp: data.xrp, autofill: data.autofill })
      .then((result) => window.opener?.postMessage({ source: BRIDGE, dir: "res", ...result }, window.location.origin))
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Joey did not finish.";
        window.opener?.postMessage({ source: BRIDGE, dir: "res", id: data.id, ok: false, message }, window.location.origin);
      });
  };
  window.addEventListener("message", onMessage);
  window.opener?.postMessage({ source: BRIDGE, dir: "ready" }, window.location.origin);
  return () => window.removeEventListener("message", onMessage);
}

export function isJoeyPopup() {
  return typeof window !== "undefined" && window.location.hash === "#joey" && !!window.opener && window.opener !== window;
}

async function linkedSession(explicit?: WalletSession): Promise<WalletSession | undefined> {
  const { useDesk } = await import("@/lib/desk");
  const linked = useDesk.getState().linked;
  const session = {
    userToken: explicit?.userToken ?? linked?.userToken,
    appId: explicit?.appId ?? linked?.appId,
    topic: explicit?.topic ?? linked?.topic,
  };
  if (!session.userToken && !session.appId && !session.topic) return undefined;
  return session;
}

export async function beginFeePayment(input: { provider: WalletKind; from: string; xrp: number; session?: WalletSession }): Promise<FeeAttempt> {
  const session = await linkedSession(input.session);
  if (input.provider === "xaman") return beginXamanFee(input.from, input.xrp);
  if (input.provider === "katz" || input.provider === "wc" || (input.provider === "joey" && session?.topic)) {
    const drops = xrpToDrops(input.xrp);
    const tag = 1 + Math.floor(Math.random() * 0xfffffffe);
    const hash = await submitConnected(
      input.provider,
      input.from,
      { TransactionType: "Payment", Account: input.from, Destination: FEE_DEST, Amount: drops, DestinationTag: tag },
      session,
    );
    return { tag, drops, from: input.from, hash };
  }
  if (input.provider === "gem" || input.provider === "crossmark") {
    const drops = xrpToDrops(input.xrp);
    const tag = 1 + Math.floor(Math.random() * 0xfffffffe);
    const hash = await submitConnected(
      input.provider,
      input.from,
      {
        TransactionType: "Payment",
        Account: input.from,
        Destination: FEE_DEST,
        Amount: drops,
        DestinationTag: tag,
      },
      input.session,
    );
    return { tag, drops, from: input.from, hash };
  }
  if (isFramed() && !isJoeyAvailable() && !isJoeyPopup()) {
    const result = await askBridge({ op: "fee", account: input.from, xrp: input.xrp });
    if (!result.attempt) throw new Error(result.message || "Joey did not submit the desk fee.");
    return result.attempt;
  }
  return beginJoeyFee(input.from, input.xrp);
}

/** Re-open a Xaman payment the browser blocked. A payment already opened is left alone. */
export function presentFee(attempt: FeeAttempt) {
  if (!attempt.url || attempt.hash || attempt.opened) return;
  if (openExternal(attempt.url)) attempt.opened = true;
}

export async function finishFeePayment(attempt: FeeAttempt) {
  for (let i = 0; i < 12; i++) {
    const checked = await verifyFeePayment({
      data: { hash: attempt.hash, tag: attempt.tag, drops: attempt.drops, from: attempt.from },
    });
    if (checked.ok) return checked.hash;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new FeePending(
    attempt.hash
      ? "Joey submitted the fee, but it is not validated yet. Check again — you will not be charged twice."
      : "Approve the payment in Xaman, then check again. You will not be asked to pay a second time.",
    attempt,
  );
}

export async function submitJoey(from: string, tx: { TransactionType: string } & Record<string, unknown>) {
  return submitConnected("joey", from, tx);
}

export async function submitConnectedList(
  provider: WalletKind,
  from: string,
  txs: Array<{ TransactionType: string } & Record<string, unknown>>,
  session?: WalletSession,
) {
  if (!txs.length) throw new Error("Nothing to approve.");
  const prepared = txs.map((tx) => ({ ...tx, Account: typeof tx.Account === "string" ? tx.Account : from }));
  const lines = prepared.filter((tx) => tx.TransactionType === "TrustSet");
  const trades = prepared.filter((tx) => tx.TransactionType !== "TrustSet");
  const hashes: string[] = [];
  if (lines.length) hashes.push(...(await submitPrepared(provider, from, lines, session)));
  if (trades.length) hashes.push(...(await submitPrepared(provider, from, trades, session)));
  return hashes;
}

async function submitPrepared(
  provider: WalletKind,
  from: string,
  prepared: Array<{ TransactionType: string } & Record<string, unknown>>,
  session?: WalletSession,
) {
  const live = await linkedSession(session);
  if (provider === "gem") {
    const hashes: string[] = [];
    for (const tx of prepared) hashes.push(await submitGem(tx));
    return hashes;
  }
  if (provider === "crossmark") {
    const hashes: string[] = [];
    for (const tx of prepared) hashes.push(await submitCrossmark(tx));
    return hashes;
  }
  if (provider === "xaman") {
    const hashes: string[] = [];
    for (const tx of prepared) hashes.push(await submitXaman(from, tx));
    return hashes;
  }
  if (provider === "katz" || provider === "wc") {
    const wc = await import("@/lib/joey-wc");
    return wc.signJoeyQrList(from, prepared, live?.topic, provider);
  }
  if (provider === "joey" && (live?.topic || !isJoeyAvailable())) {
    const joey = await import("@/lib/joey-wc");
    if (live?.topic || (await joey.hasJoeySession())) return joey.signJoeyQrList(from, prepared, live?.topic, "joey");
  }
  if (isFramed() && !isJoeyAvailable() && !isJoeyPopup()) {
    const hashes: string[] = [];
    for (const tx of prepared) {
      const result = await askBridge({ op: "sign", account: from, tx });
      if (!result.hash) throw new Error(result.message || "Joey did not submit that transaction.");
      hashes.push(result.hash);
    }
    return hashes;
  }
  return submitJoeyList(from, prepared);
}

export async function submitConnected(
  provider: WalletKind,
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  session?: WalletSession,
  opts?: { autofill?: boolean },
) {
  const txJson = { ...tx, Account: typeof tx.Account === "string" ? tx.Account : from };
  const live = await linkedSession(session);
  if (provider === "gem") return submitGem(txJson);
  if (provider === "crossmark") return submitCrossmark(txJson);
  if (provider === "xaman") return submitXaman(from, txJson);
  if (provider === "katz" || provider === "wc") {
    const wc = await import("@/lib/joey-wc");
    return wc.signJoeyQr(from, txJson, live?.topic, provider, opts);
  }
  if (provider === "joey" && (live?.topic || !isJoeyAvailable())) {
    const joey = await import("@/lib/joey-wc");
    if (live?.topic || (await joey.hasJoeySession())) return joey.signJoeyQr(from, txJson, live?.topic, "joey", opts);
  }
  if (isFramed() && !isJoeyAvailable() && !isJoeyPopup()) {
    const result = await askBridge({ op: "sign", account: from, tx: txJson, autofill: opts?.autofill });
    if (!result.hash) throw new Error(result.message || "Joey did not submit that transaction.");
    return result.hash;
  }
  return submitJoeyHere(from, txJson, opts);
}

/** First signature of a swap. The wallet must not submit it. */
export async function coSignConnected(
  provider: WalletKind,
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  session?: WalletSession,
) {
  const live = await linkedSession(session);
  if (provider === "katz" || provider === "wc" || (provider === "joey" && (live?.topic || !isJoeyAvailable()))) {
    const wc = await import("@/lib/joey-wc");
    const kind = provider === "katz" || provider === "wc" ? provider : "joey";
    if (provider !== "joey" || live?.topic || (await wc.hasJoeySession())) {
      return wc.coSignJoeyQr(from, tx, live?.topic, kind);
    }
  }
  if (provider === "joey" && isFramed() && !isJoeyAvailable() && !isJoeyPopup()) {
    const result = await askBridge({ op: "cosign", account: from, tx });
    if (!result.ok && !result.txJson && !result.blob) throw new Error(result.message || "Joey did not sign. Nothing was posted.");
    let parsed: Record<string, unknown> | undefined;
    if (result.txJson) {
      try {
        const value = JSON.parse(result.txJson) as unknown;
        if (value && typeof value === "object" && !Array.isArray(value)) parsed = value as Record<string, unknown>;
      } catch {
        parsed = undefined;
      }
    }
    if (!parsed && !result.blob) throw new Error(result.message || "Joey did not return the first signature. Nothing was posted.");
    return { tx: parsed, blob: result.blob };
  }
  if (provider === "joey") return coSignJoeyHere(from, tx);
  throw new Error("Sign this swap in Xaman or Joey. Nothing was posted.");
}

async function coSignJoeyHere(from: string, tx: { TransactionType: string } & Record<string, unknown>) {
  const joey = await loadJoey(8000);
  await assertMainnet(joey);
  if (typeof joey.signTransactionFor !== "function") {
    throw new Error("Update Joey, then sign the swap again. Nothing was posted.");
  }
  try {
    const result = await joey.signTransactionFor({
      tx_signer: from,
      account: from,
      chain: "xrpl:0",
      autofill: false,
      tx_json: tx,
    });
    return { tx: result.tx_json, blob: result.tx_blob };
  } catch (error) {
    if (!unauthorized(error)) throw friendlyJoey(error);
    try {
      await joey.connect({ chain: "xrpl:0", name: APP_NAME, ...(appIcon() ? { icon: appIcon() } : {}) });
    } catch (connectError) {
      throw friendlyJoey(connectError);
    }
    try {
      const result = await joey.signTransactionFor({
        tx_signer: from,
        account: from,
        chain: "xrpl:0",
        autofill: false,
        tx_json: tx,
      });
      return { tx: result.tx_json, blob: result.tx_blob };
    } catch (retryError) {
      throw friendlyJoey(retryError);
    }
  }
}

export async function connectGem() {
  const gem = await import("@gemwallet/api");
  const installed = await gem.isInstalled();
  if (!installed.result?.isInstalled) throw new Error("Install GemWallet, then connect again.");
  const network = await gem.getNetwork();
  if (network.result?.chain && network.result.chain !== "XRPL") throw new Error("Switch GemWallet to XRPL mainnet.");
  const socket = network.result?.websocket ?? "";
  if (/altnet|devnet|testnet/i.test(socket)) throw new Error("Switch GemWallet to XRPL mainnet.");
  const got = await gem.getAddress();
  const address = got.result?.address ?? "";
  if (!(await isClassicAddress(address))) throw new Error("GemWallet did not share an account.");
  return address;
}

export async function connectCrossmark() {
  const mod = await import("@crossmarkio/sdk");
  const signed = await mod.default.async.signInAndWait();
  const data = signed.response?.data;
  if (data?.meta?.isRejected) throw new Error("Crossmark declined the sign-in.");
  const raw = JSON.stringify(data?.network ?? {});
  if (/altnet|devnet|testnet|xahau/i.test(raw)) throw new Error("Switch Crossmark to XRPL mainnet.");
  const address = data?.address ?? "";
  if (!(await isClassicAddress(address))) throw new Error("Crossmark did not share an account.");
  return address;
}

async function submitGem(tx: { TransactionType: string } & Record<string, unknown>) {
  const gem = await import("@gemwallet/api");
  const submitted = await gem.submitTransaction({ transaction: tx as never });
  const hash = submitted.result?.hash;
  if (!hash) throw new Error("GemWallet did not submit that transaction.");
  return hash;
}

async function submitCrossmark(tx: { TransactionType: string } & Record<string, unknown>) {
  const mod = await import("@crossmarkio/sdk");
  const signed = await mod.default.async.signAndSubmitAndWait(tx as never);
  if (signed.response?.data?.meta?.isRejected) throw new Error("Crossmark declined the transaction.");
  const resp = signed.response?.data?.resp as { result?: { hash?: string } } | undefined;
  const hash = resp?.result?.hash;
  if (!hash) throw new Error("Crossmark did not return a transaction hash.");
  return hash;
}

async function submitXaman(
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
) {
  const before = await latestOwnTx({ data: { account: from, type: tx.TransactionType } });
  const pushed = await pushXamanTx({ data: { txJson: JSON.stringify(tx) } });
  const url = pushed.url || `https://xumm.app/sign/${pushed.uuid}`;
  window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name: "Xaman", url } }));
  try {
  let signed = false;
  let signedHash = "";
  for (let i = 0; i < 90; i++) {
    const done = await xamanTxDone({ data: { uuid: pushed.uuid } });
    if (done.rejected) throw new Error("Xaman declined the transaction.");
    if (done.ok) {
      signed = true;
      signedHash = done.hash ?? "";
      break;
    }
    await waitForWallet(2000);
  }
  if (!signed) throw new Error("Open Xaman and approve the request, then try again if it did not land.");
  if (signedHash) return signedHash;
  for (let i = 0; i < 8; i++) {
    const found = await latestOwnTx({ data: { account: from, type: tx.TransactionType } });
    if (found.hash && found.hash !== before.hash) return found.hash;
    await waitForWallet(1500);
  }
  throw new Error("Xaman signed, but the transaction is not on the ledger yet.");
  } finally {
    window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
  }
}

async function connectJoeyHere() {
  const joey = await loadJoey(8000);
  try {
    const result = await joey.connect({
      chain: "xrpl:0",
      name: APP_NAME,
      ...(appIcon() ? { icon: appIcon() } : {}),
    });
    const address = result.accounts[0]?.address;
    if (!address) throw new Error("Joey did not share an account.");
    let chain = result.chain;
    if (!chain) chain = (await joey.getNetwork().catch(() => null))?.chain ?? null;
    if (chain !== "xrpl:0") throw new Error("Switch Joey to XRPL mainnet, then connect again.");
    if (!(await isClassicAddress(address))) throw new Error("Joey returned an address this desk cannot use.");
    return address;
  } catch (error) {
    throw friendlyJoey(error);
  }
}

async function beginJoeyFee(from: string, xrp: number) {
  const drops = xrpToDrops(xrp);
  const tag = 1 + Math.floor(Math.random() * 0xfffffffe);
  const attempt: FeeAttempt = { tag, drops, from };
  const joey = await loadJoey(8000);
  await assertMainnet(joey);
  try {
    const result = await joey.signAndSubmitTransaction({
      account: from,
      chain: "xrpl:0",
      tx_json: {
        TransactionType: "Payment",
        Account: from,
        Destination: FEE_DEST,
        Amount: drops,
        DestinationTag: tag,
      },
    });
    if (result.engine_result && result.engine_result !== "tesSUCCESS") {
      throw new Error(result.engine_result_message || result.engine_result);
    }
    return { ...attempt, hash: result.hash };
  } catch (error) {
    throw friendlyJoey(error);
  }
}

async function beginXamanFee(from: string, xrp: number) {
  const drops = xrpToDrops(xrp);
  const tag = 1 + Math.floor(Math.random() * 0xfffffffe);
  const amount = trimXrp(xrp);
  const url = `https://xaman.app/detect/request:${FEE_DEST}?amount=${encodeURIComponent(amount)}&network=XRPL&dt=${tag}`;
  const attempt: FeeAttempt = { tag, drops, from, url, opened: false };
  window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name: "Xaman", url } }));
  return attempt;
}

async function submitJoeyList(from: string, txs: Array<{ TransactionType: string } & Record<string, unknown>>) {
  const joey = await loadJoey(8000);
  await assertMainnet(joey);
  try {
    return await signBulk(joey, from, txs);
  } catch (error) {
    if (!unauthorized(error)) throw friendlyJoey(error);
    try {
      await joey.connect({ chain: "xrpl:0", name: APP_NAME, ...(appIcon() ? { icon: appIcon() } : {}) });
    } catch (connectError) {
      throw friendlyJoey(connectError);
    }
    return signBulk(joey, from, txs);
  }
}

async function signBulk(joey: Awaited<ReturnType<typeof loadJoey>>, from: string, txs: Array<{ TransactionType: string } & Record<string, unknown>>) {
  if (txs.length === 1) return [await signOnce(joey, from, txs[0]!)];
  if (typeof joey.signTransactionBulk === "function") {
    try {
      const result = await joey.signTransactionBulk({
        account: from,
        chain: "xrpl:0",
        autofill: true,
        submit: true,
        tx_list: txs.map((tx) => ({ tx_json: tx })),
      });
      const hashes = result.map((row) => row.hash).filter((hash): hash is string => Boolean(hash));
      if (hashes.length !== txs.length) throw new Error("Approve the trade and the desk fee in Joey, then try again only if neither landed.");
      for (const row of result) {
        if (row.engine_result && row.engine_result !== "tesSUCCESS" && !row.engine_result.startsWith("ter")) {
          throw new Error(row.engine_result_message || row.engine_result);
        }
      }
      return hashes;
    } catch (error) {
      if (isUserRejection(error) || unauthorized(error) || !unsupportedMethod(error)) throw error;
    }
  }
  if (txs.length <= 8 && joey.supportsBatch()) {
    try {
      return [await signOnce(joey, from, walletBatch(from, txs))];
    } catch (error) {
      if (isUserRejection(error) || unauthorized(error) || !unsupportedMethod(error)) throw error;
    }
  }
  const hashes: string[] = [];
  for (const tx of txs) hashes.push(await signOnce(joey, from, tx));
  return hashes;
}

async function submitJoeyHere(
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  opts?: { autofill?: boolean },
) {
  const joey = await loadJoey(8000);
  await assertMainnet(joey);
  const txJson = { ...tx, Account: typeof tx.Account === "string" ? tx.Account : from };
  try {
    const result = await signOnce(joey, from, txJson, opts);
    return result;
  } catch (error) {
    if (!unauthorized(error)) throw friendlyJoey(error);
    try {
      await joey.connect({ chain: "xrpl:0", name: APP_NAME, ...(appIcon() ? { icon: appIcon() } : {}) });
    } catch (connectError) {
      throw friendlyJoey(connectError);
    }
    try {
      return await signOnce(joey, from, txJson, opts);
    } catch (retryError) {
      throw friendlyJoey(retryError);
    }
  }
}

async function signOnce(
  joey: Awaited<ReturnType<typeof loadJoey>>,
  from: string,
  tx: { TransactionType: string } & Record<string, unknown>,
  opts?: { autofill?: boolean },
) {
  const result = await joey.signAndSubmitTransaction({
    account: from,
    chain: "xrpl:0",
    autofill: opts?.autofill !== false,
    tx_json: tx,
  });
  if (result.engine_result && result.engine_result !== "tesSUCCESS") {
    throw new Error(result.engine_result_message || result.engine_result);
  }
  const applied = (result as { batch?: { applied?: string } }).batch?.applied;
  if (tx.TransactionType === "Batch" && applied && applied !== "all" && applied !== "unknown") {
    throw new Error("The trade rolled back. No NFT moved.");
  }
  return result.hash;
}

async function handleBridge(data: { id: string; op: string; account?: string; tx?: Record<string, unknown>; xrp?: number; autofill?: boolean }): Promise<BridgeResult> {
  if (data.op === "connect") {
    const address = await connectJoeyHere();
    return { id: data.id, ok: true, address };
  }
  if (data.op === "sign" && data.account && data.tx && typeof data.tx.TransactionType === "string") {
    const hash = await submitJoeyHere(data.account, data.tx as { TransactionType: string }, { autofill: data.autofill });
    return { id: data.id, ok: true, hash };
  }
  if (data.op === "cosign" && data.account && data.tx && typeof data.tx.TransactionType === "string") {
    const signed = await coSignJoeyHere(data.account, data.tx as { TransactionType: string });
    return { id: data.id, ok: true, txJson: signed.tx ? JSON.stringify(signed.tx) : "", blob: signed.blob };
  }
  if (data.op === "fee" && data.account && typeof data.xrp === "number") {
    const attempt = await beginJoeyFee(data.account, data.xrp);
    return { id: data.id, ok: true, attempt };
  }
  return { id: data.id, ok: false, message: "Joey could not read that request." };
}

function bridgeConnect() {
  return askBridge({ op: "connect" }).then((result) => {
    if (!result.address) throw new Error(result.message || "Joey did not share an account.");
    return result.address;
  });
}

let bridgeWindow: Window | null = null;
let bridgeReady: Promise<void> | null = null;

function askBridge(body: { op: string; account?: string; tx?: Record<string, unknown>; xrp?: number; autofill?: boolean }) {
  const popup = ensureBridge();
  const id = crypto.randomUUID();
  return new Promise<BridgeResult>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("Joey took too long. Approve the prompt, or connect again."));
    }, 180000);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as BridgeResult & { source?: string; dir?: string };
      if (!data || data.source !== BRIDGE || data.dir !== "res" || data.id !== id) return;
      cleanup();
      if (!data.ok) reject(new Error(data.message || "Joey did not finish."));
      else resolve(data);
    };
    function cleanup() {
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    }
    window.addEventListener("message", onMessage);
    void bridgeReady?.then(() => {
      popup.postMessage({ source: BRIDGE, dir: "req", id, ...body }, window.location.origin);
      popup.focus();
    }).catch((error: unknown) => {
      cleanup();
      reject(error instanceof Error ? error : new Error("Joey window did not load."));
    });
  });
}

function ensureBridge() {
  if (bridgeWindow && !bridgeWindow.closed && bridgeReady) return bridgeWindow;
  const url = new URL(window.location.href);
  url.hash = "joey";
  const popup = window.open(url.toString(), `jungle-joey-${Date.now()}`, "popup,width=440,height=680");
  if (!popup) throw new Error("The browser blocked the Joey window. Allow popups, then connect again.");
  bridgeWindow = popup;
  bridgeReady = new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener("message", onReady);
      reject(new Error("The Joey window did not load. Allow popups, then connect again."));
    }, 20000);
    const onReady = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { source?: string; dir?: string };
      if (!data || data.source !== BRIDGE || data.dir !== "ready") return;
      window.clearTimeout(timer);
      window.removeEventListener("message", onReady);
      resolve();
    };
    window.addEventListener("message", onReady);
  });
  return popup;
}

async function loadJoey(timeoutMs: number) {
  try {
    return await waitForJoey({ timeoutMs });
  } catch (error) {
    if (error instanceof JoeyRpcError && error.code === JOEY_ERROR_CODES.DISCONNECTED) {
      throw new Error("Joey isn’t in this browser. Install the extension, then connect again.");
    }
    throw friendlyJoey(error);
  }
}

async function assertMainnet(joey: Awaited<ReturnType<typeof loadJoey>>) {
  try {
    const network = await joey.getNetwork();
    if (network.chain !== "xrpl:0") throw new Error("Switch Joey to XRPL mainnet.");
  } catch (error) {
    if (error instanceof Error && error.message === "Switch Joey to XRPL mainnet.") throw error;
    throw friendlyJoey(error);
  }
}

function friendlyJoey(error: unknown) {
  if (isUserRejection(error)) return new Error("You declined the request in Joey.");
  const code = error instanceof JoeyRpcError ? error.code : codeOf(error);
  if (code === JOEY_ERROR_CODES.LOCKED) return new Error("Unlock Joey, then try again.");
  if (code === JOEY_ERROR_CODES.CHAIN_DISCONNECTED || code === JOEY_ERROR_CODES.UNRECOGNIZED_CHAIN) {
    return new Error("Switch Joey to XRPL mainnet, then try again.");
  }
  if (code === JOEY_ERROR_CODES.UNAUTHORIZED) return new Error("Joey has not granted this site. Connect again.");
  if (code === JOEY_ERROR_CODES.LIMIT_EXCEEDED) return new Error("Joey paused this site after repeated declines. Wait a moment, then try again.");
  if (error instanceof Error && error.message) return error;
  return new Error("Joey could not complete that.");
}

function unauthorized(error: unknown) {
  return (error instanceof JoeyRpcError ? error.code : codeOf(error)) === JOEY_ERROR_CODES.UNAUTHORIZED;
}

function unsupportedMethod(error: unknown) {
  const code = error instanceof JoeyRpcError ? error.code : codeOf(error);
  if (code === JOEY_ERROR_CODES.UNSUPPORTED_METHOD) return true;
  const message = error instanceof Error ? error.message : "";
  return /unsupported|unknown method|method not found|-32601/i.test(message);
}

function codeOf(error: unknown) {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "number") return error.code;
  return undefined;
}

function isFramed() {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function appIcon() {
  if (typeof location === "undefined" || location.protocol !== "https:") return undefined;
  return new URL("/favicon.png", location.origin).href;
}

function openExternal(url: string) {
  const opened = window.open(url, "_blank");
  if (!opened) return false;
  opened.opener = null;
  return true;
}

function waitForWallet(ms: number) {
  return new Promise<void>((resolve) => {
    const timer = window.setTimeout(() => {
      document.removeEventListener("visibilitychange", wake);
      resolve();
    }, ms);
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      resolve();
    };
    document.addEventListener("visibilitychange", wake);
  });
}

function trimXrp(xrp: number) {
  return xrp.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
}

async function xAddressToClassic(value: string) {
  const bytes = decodeBase58(value);
  // 2 prefix + 20 account + flag + 4 tag + 4 reserved + 4 checksum.
  if (!bytes || bytes.length !== 35 || !(await checksumOk(bytes))) return null;
  if (bytes[0] !== 0x05 || bytes[1] !== 0x44) return null;
  const flag = bytes[22];
  if (flag !== 0 && flag !== 1) return null;
  if (bytes[27] !== 0 || bytes[28] !== 0 || bytes[29] !== 0 || bytes[30] !== 0) return null;
  if (flag === 0 && (bytes[23] !== 0 || bytes[24] !== 0 || bytes[25] !== 0 || bytes[26] !== 0)) return null;
  const classic = new Uint8Array(25);
  classic[0] = 0;
  classic.set(bytes.slice(2, 22), 1);
  classic.set(await doubleSha4(classic.slice(0, 21)), 21);
  const address = encodeBase58(classic);
  return (await isClassicAddress(address)) ? address : null;
}

async function checksumOk(bytes: Uint8Array) {
  if (bytes.length < 5) return false;
  const payload = bytes.slice(0, -4);
  const check = bytes.slice(-4);
  const hash = await doubleSha4(payload);
  return check.every((b, i) => b === hash[i]);
}

async function doubleSha4(payload: Uint8Array) {
  const first = new Uint8Array(await crypto.subtle.digest("SHA-256", payload as BufferSource));
  const second = new Uint8Array(await crypto.subtle.digest("SHA-256", first));
  return second.slice(0, 4);
}

function encodeBase58(bytes: Uint8Array) {
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = "";
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  return "r".repeat(zeros) + out;
}

function decodeBase58(value: string) {
  let zeros = 0;
  while (zeros < value.length && value[zeros] === "r") zeros++;
  let n = 0n;
  for (const c of value) {
    const i = ALPHABET.indexOf(c);
    if (i < 0) return null;
    n = n * 58n + BigInt(i);
  }
  const body: number[] = [];
  while (n > 0n) {
    body.push(Number(n % 256n));
    n /= 256n;
  }
  body.reverse();
  const out = new Uint8Array(zeros + body.length);
  out.set(body, zeros);
  return out;
}
