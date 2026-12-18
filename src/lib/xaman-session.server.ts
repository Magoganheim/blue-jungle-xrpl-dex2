import { deleteCookie, getCookie, getRequestProtocol, setCookie } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { allowXamanTx } from "@/lib/sign-allowlist";
import { explainSwapBatch } from "@/lib/nft-atomic";

const NEXT_QR = "https://services3.xmagnetic.org/ServicesAPI/NextQr";
const USER_TOKEN = "https://api.xmagnetic.org/MagneticApi/UserToken";
const XAMAN_TX = "https://services3.xmagnetic.org/ServicesAPI/XamanMethod";
const XAMAN_STATUS = "https://services2.xmagnetic.org/ServicesAPI/CheckTransaction";
const SESSION_COOKIE = "azure_desk_xaman";
const PENDING_COOKIE = "azure_desk_xaman_open";
const TX_COOKIE = "azure_desk_xaman_tx";

type Mode = "own" | "shared";
type Sealed =
  | { kind: "pending"; uuid: string; appId: string; mode: Mode; exp: number }
  | { kind: "session"; userToken: string; address: string; appId: string; mode: Mode; exp: number }
  | { kind: "tx"; uuids: string[]; exp: number };

function keys() {
  const key = process.env.XAMAN_API_KEY?.trim() || process.env.XUMM_APIKEY?.trim() || "";
  const secret = process.env.XAMAN_API_SECRET?.trim() || process.env.XUMM_APISECRET?.trim() || "";
  if (!key || !secret) return null;
  return { key, secret };
}

function xamanHeaders(auth: { key: string; secret: string }) {
  return {
    "content-type": "application/json",
    accept: "application/json",
    "x-api-key": auth.key,
    "x-api-secret": auth.secret,
  };
}

function classic(address: string) {
  return /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(address) ? address : "";
}

function sealSecret() {
  const fromEnv =
    process.env.COOKIE_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim() ||
    process.env.XAMAN_API_SECRET?.trim() ||
    process.env.XUMM_APISECRET?.trim() ||
    "";
  if (fromEnv.length >= 16) return fromEnv;
  const g = globalThis as { __xamanSeal?: string };
  g.__xamanSeal ??= randomBytes(32).toString("hex");
  return g.__xamanSeal;
}

function cookieOptions(maxAge: number) {
  const secure = getRequestProtocol() === "https" || process.env.NODE_ENV === "production";
  return { httpOnly: true, secure, sameSite: "strict" as const, path: "/", maxAge };
}

async function seal(body: Sealed) {
  const key = await crypto.subtle.importKey(
    "raw",
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sealSecret())),
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const iv = randomBytes(12);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(body))),
  );
  const packed = new Uint8Array(1 + iv.length + cipher.length);
  packed[0] = 1;
  packed.set(iv, 1);
  packed.set(cipher, 13);
  const encoded = Buffer.from(packed).toString("base64url");
  if (body.kind === "session" && body.userToken.length >= 8 && encoded.includes(body.userToken)) {
    throw new Error("Reconnect Xaman, then try again.");
  }
  return encoded;
}

async function openSeal(token: string | undefined): Promise<Sealed | null> {
  if (!token) return null;
  try {
    const packed = Buffer.from(token, "base64url");
    if (packed.length < 29 || packed[0] !== 1) return null;
    const key = await crypto.subtle.importKey(
      "raw",
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sealSecret())),
      { name: "AES-GCM" },
      false,
      ["decrypt"],
    );
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: packed.subarray(1, 13) }, key, packed.subarray(13));
    const parsed = JSON.parse(new TextDecoder().decode(plain)) as Sealed;
    if (!parsed || (parsed.kind !== "pending" && parsed.kind !== "session" && parsed.kind !== "tx") || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function rememberPending(uuid: string, appId: string, mode: Mode) {
  const sealed = await seal({ kind: "pending", uuid, appId, mode, exp: Date.now() + 10 * 60 * 1000 });
  setCookie(PENDING_COOKIE, sealed, cookieOptions(10 * 60));
}

async function readPending() {
  const row = await openSeal(getCookie(PENDING_COOKIE));
  return row?.kind === "pending" ? row : null;
}

async function rememberSession(row: { userToken: string; address: string; appId: string; mode: Mode }) {
  const sealed = await seal({ kind: "session", ...row, exp: Date.now() + 30 * 24 * 60 * 60 * 1000 });
  setCookie(SESSION_COOKIE, sealed, cookieOptions(30 * 24 * 60 * 60));
  deleteCookie(PENDING_COOKIE, cookieOptions(0));
}

async function readSession() {
  const row = await openSeal(getCookie(SESSION_COOKIE));
  if (row?.kind !== "session" || !row.userToken || !classic(row.address)) return null;
  return row;
}

async function rememberTx(uuid: string) {
  const current = await openSeal(getCookie(TX_COOKIE));
  const prev = current?.kind === "tx" ? current.uuids : [];
  const uuids = [...prev.filter((item) => item !== uuid), uuid].slice(-4);
  const sealed = await seal({ kind: "tx", uuids, exp: Date.now() + 15 * 60 * 1000 });
  setCookie(TX_COOKIE, sealed, cookieOptions(15 * 60));
}

async function readTxs() {
  const row = await openSeal(getCookie(TX_COOKIE));
  return row?.kind === "tx" ? row.uuids : [];
}

export function clearXamanCookies() {
  const opts = cookieOptions(0);
  deleteCookie(SESSION_COOKIE, opts);
  deleteCookie(PENDING_COOKIE, opts);
  deleteCookie(TX_COOKIE, opts);
}

async function createOwnSignIn(auth: { key: string; secret: string }) {
  const res = await fetch("https://xumm.app/api/v1/platform/payload", {
    method: "POST",
    headers: xamanHeaders(auth),
    body: JSON.stringify({
      txjson: { TransactionType: "SignIn" },
      custom_meta: { instruction: "Connect Blue Jungle Dex. This does not move funds. Later transactions still need your approval." },
      options: { submit: false, expire: 5 },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { uuid?: string };
  return json.uuid ? json.uuid : null;
}

async function ownAccount(uuid: string) {
  const auth = keys();
  if (!auth) return { account: "", userToken: "", rejected: false };
  const res = await fetch(`https://xumm.app/api/v1/platform/payload/${uuid}`, {
    headers: xamanHeaders(auth),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return { account: "", userToken: "", rejected: false };
  const json = (await res.json()) as {
    meta?: { signed?: boolean; expired?: boolean; cancelled?: boolean };
    response?: { account?: string; user?: string };
  };
  if (json.meta?.expired || json.meta?.cancelled) return { account: "", userToken: "", rejected: true };
  return {
    account: json.meta?.signed ? (json.response?.account ?? "") : "",
    userToken: json.response?.user ?? "",
    rejected: false,
  };
}

export async function openConnect() {
  const auth = keys();
  if (auth) {
    const uuid = await createOwnSignIn(auth).catch(() => null);
    if (uuid) {
      await rememberPending(uuid, "", "own");
      return { uuid, mode: "own" as const };
    }
  }
  const res = await fetch(NEXT_QR, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error("Xaman sign-in did not open. Try again in a moment.");
  const json = (await res.json()) as { uuid?: string; appId?: string };
  if (!json.uuid || !json.appId) throw new Error("Xaman sign-in did not open.");
  await rememberPending(json.uuid, json.appId, "shared");
  return { uuid: json.uuid, mode: "shared" as const };
}

export async function pollConnect(uuid: string, mode: Mode) {
  const pending = await readPending();
  if (!pending || pending.uuid !== uuid || pending.mode !== mode) {
    throw new Error("Reconnect Xaman, then try again.");
  }
  if (mode === "own") {
    const row = await ownAccount(uuid).catch(() => ({ account: "", userToken: "", rejected: false }));
    const address = classic(row.account);
    if (address && row.userToken) await rememberSession({ userToken: row.userToken, address, appId: "", mode: "own" });
    return { address, userToken: "" as const, appId: "" as const, rejected: row.rejected };
  }
  const url = `${USER_TOKEN}?uuid=${encodeURIComponent(uuid)}&APP_id=${encodeURIComponent(pending.appId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return { address: "", userToken: "" as const, appId: "" as const, rejected: false };
  const json = (await res.json()) as { wallet?: string; userToken?: string | null; appId?: string };
  const address = classic(json.wallet ?? "");
  const userToken = typeof json.userToken === "string" ? json.userToken : "";
  if (address && userToken) {
    await rememberSession({ userToken, address, appId: json.appId || pending.appId, mode: "shared" });
  }
  return { address, userToken: "" as const, appId: "" as const, rejected: false };
}

export async function pushTx(txJson: string) {
  const session = await readSession();
  if (!session) throw new Error("Reconnect Xaman, then try again.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(txJson);
  } catch {
    throw new Error("Bad transaction.");
  }
  const txjson = allowXamanTx(parsed, session.address);
  const auth = keys();
  if (session.mode === "own") {
    if (!auth) throw new Error("Xaman did not open a sign request.");
    const res = await fetch("https://xumm.app/api/v1/platform/payload", {
      method: "POST",
      headers: xamanHeaders(auth),
      body: JSON.stringify({
        user_token: session.userToken,
        txjson,
        custom_meta: { instruction: "Approve this in Xaman. This site cannot move funds on its own." },
        options: { submit: true, expire: 10 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("Xaman did not open a sign request.");
    const json = (await res.json()) as { uuid?: string; next?: { always?: string } };
    if (!json.uuid) throw new Error("Xaman did not open a sign request.");
    await rememberTx(json.uuid);
    return { uuid: json.uuid, url: json.next?.always || `https://xumm.app/sign/${json.uuid}` };
  }
  const res = await fetch(XAMAN_TX, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      txJson: JSON.stringify(txjson),
      publicKey: session.appId,
      user_token: session.userToken,
      network: "MAINNET",
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error("Xaman did not open a sign request.");
  const json = (await res.json()) as { uuid?: string };
  if (!json.uuid) throw new Error("Xaman did not open a sign request.");
  await rememberTx(json.uuid);
  return { uuid: json.uuid, url: `https://xumm.app/sign/${json.uuid}` };
}

/** Older NFT locks need an own Xaman key so the signed blob can be checked here. */
export async function tradeSigner() {
  const session = await readSession();
  if (!session) throw new Error("Reconnect Xaman, then try again.");
  if (session.mode !== "own" || !keys()) {
    throw new Error("This Xaman sign-in cannot hold the first signature. Nothing was posted.");
  }
  return session.address;
}

/** Ask Xaman to add the first signature and not post the swap. Own API keys can require that. A shared sign-in signs the same batch inside Xaman; the other Xaman wallet posts it. */
export async function pushTradeLock(txjson: Record<string, unknown>, instruction?: string, expireMinutes = 10) {
  const session = await readSession();
  if (!session) throw new Error("Reconnect Xaman, then try again.");
  const note =
    instruction ||
    "Sign your side of this NFT swap in Xaman. Nothing is posted yet. The other wallet posts it. If any NFT cannot move, nothing moves.";
  const auth = keys();
  if (session.mode === "own" && auth) {
    const res = await fetch("https://xumm.app/api/v1/platform/payload", {
      method: "POST",
      headers: xamanHeaders(auth),
      body: JSON.stringify({
        user_token: session.userToken,
        txjson,
        custom_meta: { instruction: note },
        options: { submit: false, expire: expireMinutes, signer: session.address },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("Xaman did not open a sign request.");
    const json = (await res.json()) as { uuid?: string; next?: { always?: string } };
    if (!json.uuid) throw new Error("Xaman did not open a sign request.");
    await rememberTx(json.uuid);
    return { uuid: json.uuid, url: json.next?.always || `https://xumm.app/sign/${json.uuid}` };
  }
  let res = await fetch(XAMAN_TX, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      txJson: JSON.stringify(txjson),
      publicKey: session.appId,
      user_token: session.userToken,
      network: "MAINNET",
      custom_meta: { instruction: note.slice(0, 480) },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    res = await fetch(XAMAN_TX, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        txJson: JSON.stringify(txjson),
        publicKey: session.appId,
        user_token: session.userToken,
        network: "MAINNET",
      }),
      signal: AbortSignal.timeout(8000),
    });
  }
  if (!res.ok) throw new Error("Xaman did not open a sign request. Stay in Xaman and try again. Nothing was posted.");
  const json = (await res.json()) as { uuid?: string; status?: boolean; message?: string };
  if (!json.uuid) throw new Error(json.message || "Xaman did not open a sign request. Stay in Xaman and try again. Nothing was posted.");
  await rememberTx(json.uuid);
  return { uuid: json.uuid, url: `https://xumm.app/sign/${json.uuid}` };
}

export async function tradeLockHex(uuid: string): Promise<{ hex: string; rejected: boolean; signed: boolean }> {
  const session = await readSession();
  const open = await readTxs();
  const auth = keys();
  if (!session || !open.includes(uuid)) return { hex: "", rejected: false, signed: false };
  if (session.mode === "own" && auth) {
    const res = await fetch(`https://xumm.app/api/v1/platform/payload/${uuid}`, {
      headers: xamanHeaders(auth),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { hex: "", rejected: false, signed: false };
    const json = (await res.json()) as {
      meta?: { signed?: boolean; expired?: boolean; cancelled?: boolean };
      response?: { hex?: string };
    };
    if (json.meta?.expired || json.meta?.cancelled) return { hex: "", rejected: true, signed: false };
    if (!json.meta?.signed) return { hex: "", rejected: false, signed: false };
    return { hex: String(json.response?.hex ?? "").trim(), rejected: false, signed: true };
  }
  const url = `${XAMAN_STATUS}?uuid=${encodeURIComponent(uuid)}&APP_id=${encodeURIComponent(session.appId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return { hex: "", rejected: false, signed: false };
  const body = (await res.json()) as unknown;
  if (body === true) return { hex: "", rejected: false, signed: true };
  if (body === false) return { hex: "", rejected: true, signed: false };
  return { hex: "", rejected: false, signed: false };
}

export async function xamanAddress() {
  const session = await readSession();
  if (!session) throw new Error("Reconnect Xaman, then try again.");
  return session.address;
}

function xamanBatchRef(tx: Record<string, unknown>, owner: string) {
  const signers = tx.BatchSigners;
  if (!Array.isArray(signers) || signers.length !== 1 || !/^[0-9a-f-]{36}$/i.test(String(signers[0] ?? ""))) return null;
  const bare = { ...tx };
  delete bare.BatchSigners;
  const read = explainSwapBatch(bare);
  if (!read.ok || read.swap.cosigned || read.swap.submitter !== owner) return null;
  return tx;
}

/** Sign and submit a swap the other wallet already co-signed. Works for a pushed Xaman sign-in and a shared one. */
export async function pushSignedSwap(txjson: Record<string, unknown>, instruction: string) {
  const session = await readSession();
  if (!session) throw new Error("Reconnect Xaman, then try again.");
  const unfurled = xamanBatchRef(txjson, session.address);
  const tx = unfurled ?? allowXamanTx(txjson, session.address);
  const note = instruction.replace(/\s+/g, " ").trim().slice(0, 480);
  const auth = keys();
  if (session.mode === "own") {
    if (!auth) throw new Error("Xaman did not open a sign request.");
    const res = await fetch("https://xumm.app/api/v1/platform/payload", {
      method: "POST",
      headers: xamanHeaders(auth),
      body: JSON.stringify({
        user_token: session.userToken,
        txjson: tx,
        custom_meta: {
          instruction: note || "Sign and post this NFT swap. Every NFT switches hands, or nothing moves. No swap fee.",
        },
        options: { submit: true, expire: 10 },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("Xaman did not open a sign request.");
    const json = (await res.json()) as { uuid?: string; next?: { always?: string } };
    if (!json.uuid) throw new Error("Xaman did not open a sign request.");
    await rememberTx(json.uuid);
    return { uuid: json.uuid, url: json.next?.always || `https://xumm.app/sign/${json.uuid}` };
  }
  const body = {
    txJson: JSON.stringify(tx),
    publicKey: session.appId,
    user_token: session.userToken,
    network: "MAINNET",
    custom_meta: { instruction: note },
  };
  let res = await fetch(XAMAN_TX, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    res = await fetch(XAMAN_TX, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ txJson: body.txJson, publicKey: body.publicKey, user_token: body.user_token, network: "MAINNET" }),
      signal: AbortSignal.timeout(8000),
    });
  }
  if (!res.ok) throw new Error("Xaman did not open a sign request.");
  const json = (await res.json()) as { uuid?: string };
  if (!json.uuid) throw new Error("Xaman did not open a sign request.");
  await rememberTx(json.uuid);
  return { uuid: json.uuid, url: `https://xumm.app/sign/${json.uuid}` };
}

export async function txDone(uuid: string): Promise<{ ok: boolean; rejected: boolean; hash?: string }> {
  const session = await readSession();
  const open = await readTxs();
  if (!session || !open.includes(uuid)) return { ok: false, rejected: false };
  const auth = keys();
  if (session.mode === "own") {
    if (!auth) return { ok: false, rejected: false };
    const res = await fetch(`https://xumm.app/api/v1/platform/payload/${uuid}`, {
      headers: xamanHeaders(auth),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false, rejected: false };
    const json = (await res.json()) as {
      meta?: { signed?: boolean; expired?: boolean; cancelled?: boolean };
      response?: { txid?: string };
    };
    if (json.meta?.expired || json.meta?.cancelled) return { ok: false, rejected: true };
    if (json.meta?.signed) return { ok: true, rejected: false, hash: json.response?.txid || "" };
    return { ok: false, rejected: false };
  }
  const url = `${XAMAN_STATUS}?uuid=${encodeURIComponent(uuid)}&APP_id=${encodeURIComponent(session.appId)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return { ok: false, rejected: false };
  const body = (await res.json()) as unknown;
  if (body === true) return { ok: true, rejected: false };
  if (body === false) return { ok: false, rejected: true };
  return { ok: false, rejected: false };
}
