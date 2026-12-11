import { deleteCookie, getCookie, setCookie } from "@tanstack/react-start/server";
import { isValidClassicAddress } from "xrpl";
import { openSession, sealSession, XAMAN_COOKIE, xamanCookieOptions, type XamanSession } from "./cookie-crypto.ts";
import { DESK_MESSAGES, DeskError } from "./messages.ts";
import { createRateLimiter } from "./rate-limit.ts";
import type { TradeInput } from "./schemas.ts";
import { buildTrade, forXaman } from "./trade.server.ts";
import type { BuiltTx } from "./sign-allowlist.ts";
import type { SignStep, XamanPoll, XamanPrompt } from "./types.ts";

const allowConnect = createRateLimiter(6, 10 * 60 * 1000);
const allowSign = createRateLimiter(12, 10 * 60 * 1000);
const allowPoll = createRateLimiter(40, 60 * 1000);

type Pending =
  | { kind: "connect"; exp: number }
  | { kind: "sign"; exp: number; step: SignStep; address: string };

const pending = new Map<string, Pending>();
const feeClearedUntil = new Map<string, number>();

function prune(now = Date.now()) {
  for (const [uuid, job] of pending) {
    if (job.exp <= now) pending.delete(uuid);
  }
}

async function xaman(path: string, body?: unknown): Promise<Record<string, unknown>> {
  const apiKey = process.env.XAMAN_API_KEY;
  const apiSecret = process.env.XAMAN_API_SECRET;
  if (!apiKey || !apiSecret) throw new DeskError(DESK_MESSAGES.unconfigured);
  const response = await fetch(`https://xumm.app/api/v1/platform${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      "x-api-key": apiKey,
      "x-api-secret": apiSecret,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) {
    console.error("xaman", response.status);
    throw new DeskError();
  }
  const payload = (await response.json()) as unknown;
  if (!payload || typeof payload !== "object") throw new DeskError();
  return payload as Record<string, unknown>;
}

function promptFrom(created: Record<string, unknown>, summary?: XamanPrompt["summary"]): XamanPrompt {
  const uuid = typeof created.uuid === "string" ? created.uuid : "";
  if (!uuid) throw new DeskError();
  const refs = created.refs && typeof created.refs === "object" ? (created.refs as Record<string, unknown>) : {};
  const next = created.next && typeof created.next === "object" ? (created.next as Record<string, unknown>) : {};
  return {
    needed: true,
    uuid,
    qrPng: typeof refs.qr_png === "string" ? refs.qr_png : null,
    nextUrl: typeof next.always === "string" ? next.always : null,
    summary,
  };
}

async function readSession(): Promise<XamanSession | null> {
  const raw = getCookie(XAMAN_COOKIE);
  const secret = process.env.COOKIE_SECRET;
  if (!raw || !secret) return null;
  try {
    const session = await openSession(raw, secret);
    if (!isValidClassicAddress(session.address)) return null;
    return session;
  } catch {
    return null;
  }
}

export async function beginXamanConnect(ip: string): Promise<XamanPrompt> {
  prune();
  if (!allowConnect(`ip:${ip}`)) throw new DeskError();
  const created = await xaman("/payload", {
    txjson: { TransactionType: "SignIn" },
    options: { submit: false, expire: 5 },
  });
  const prompt = promptFrom(created);
  pending.set(prompt.uuid!, { kind: "connect", exp: Date.now() + 10 * 60 * 1000 });
  return prompt;
}

function payloadStatus(payload: Record<string, unknown>): "pending" | "signed" | "rejected" {
  const meta = payload.meta && typeof payload.meta === "object" ? (payload.meta as Record<string, unknown>) : {};
  if (meta.signed === true) return "signed";
  if (meta.cancelled === true || meta.expired === true) return "rejected";
  if (meta.resolved === true) return "rejected";
  return "pending";
}

function responseAccount(payload: Record<string, unknown>): string | null {
  const response =
    payload.response && typeof payload.response === "object"
      ? (payload.response as Record<string, unknown>)
      : {};
  return typeof response.account === "string" ? response.account : null;
}

function responseTxid(payload: Record<string, unknown>): string | undefined {
  const response =
    payload.response && typeof payload.response === "object"
      ? (payload.response as Record<string, unknown>)
      : {};
  return typeof response.txid === "string" && response.txid ? response.txid : undefined;
}

function issuedUserToken(payload: Record<string, unknown>): string | null {
  const application =
    payload.application && typeof payload.application === "object"
      ? (payload.application as Record<string, unknown>)
      : {};
  const token = application.issued_user_token;
  return typeof token === "string" && token ? token : null;
}

export async function pollXamanConnect(uuid: string, ip: string): Promise<XamanPoll> {
  prune();
  if (!allowPoll(`ip:${ip}`)) throw new DeskError();
  const job = pending.get(uuid);
  if (!job || job.kind !== "connect") throw new DeskError();
  const payload = await xaman(`/payload/${encodeURIComponent(uuid)}`);
  const status = payloadStatus(payload);
  if (status === "pending") return { status };
  pending.delete(uuid);
  if (status !== "signed") return { status: "rejected" };
  const address = responseAccount(payload);
  const userToken = issuedUserToken(payload);
  const secret = process.env.COOKIE_SECRET;
  if (!address || !isValidClassicAddress(address) || !userToken || !secret) {
    throw new DeskError(secret ? DESK_MESSAGES.generic : DESK_MESSAGES.unconfigured);
  }
  setCookie(XAMAN_COOKIE, await sealSession({ userToken, address }, secret), xamanCookieOptions());
  return { status: "signed", address };
}

export async function beginXamanSign(input: TradeInput, ip: string): Promise<XamanPrompt> {
  prune();
  const session = await readSession();
  if (!session) throw new DeskError(DESK_MESSAGES.wallet);
  if (!allowSign(`ip:${ip}`) || !allowSign(`acct:${session.address}`)) throw new DeskError();
  const prepared = await buildTrade(input, session.address);
  const step = input.step ?? prepared.summary.steps[0];
  if (!step || !prepared.summary.steps.includes(step)) {
    return { needed: false, summary: prepared.summary };
  }
  if (step === "offer" && prepared.summary.steps.includes("fee")) {
    if ((feeClearedUntil.get(session.address) ?? 0) < Date.now()) throw new DeskError();
  }
  const tx =
    step === "fee" ? prepared.fee : step === "trust" ? prepared.trust : prepared.offer;
  if (!tx) return { needed: false, summary: prepared.summary };
  const created = await xaman("/payload", {
    user_token: session.userToken,
    txjson: forXaman(tx),
    options: { submit: true, expire: 10 },
  });
  const prompt = promptFrom(created, prepared.summary);
  pending.set(prompt.uuid!, {
    kind: "sign",
    exp: Date.now() + 10 * 60 * 1000,
    step,
    address: session.address,
  });
  return prompt;
}

export async function pollXamanSign(uuid: string, ip: string): Promise<XamanPoll> {
  prune();
  if (!allowPoll(`sign:${ip}`)) throw new DeskError();
  const job = pending.get(uuid);
  if (!job || job.kind !== "sign") throw new DeskError();
  const payload = await xaman(`/payload/${encodeURIComponent(uuid)}`);
  const status = payloadStatus(payload);
  if (status === "pending") return { status };
  pending.delete(uuid);
  if (status !== "signed") return { status: "rejected" };
  const account = responseAccount(payload);
  if (account && account !== job.address) throw new DeskError();
  if (job.step === "fee") feeClearedUntil.set(job.address, Date.now() + 10 * 60 * 1000);
  return { status: "signed", address: job.address, txid: responseTxid(payload) };
}

export function clearXamanCookie(): void {
  deleteCookie(XAMAN_COOKIE, xamanCookieOptions(0));
}

export function xamanTxPreview(tx: BuiltTx): BuiltTx {
  return forXaman(tx);
}
