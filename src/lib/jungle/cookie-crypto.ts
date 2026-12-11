import { DESK_MESSAGES, DeskError } from "./messages.ts";

export const XAMAN_COOKIE = "azure_desk_xaman";
const VERSION = 1;

export type XamanSession = {
  userToken: string;
  address: string;
};

export function xamanCookieOptions(maxAge = 60 * 60 * 24 * 30) {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "strict" as const,
    path: "/",
    maxAge,
  };
}

function assertSecret(secret: string): string {
  if (typeof secret !== "string" || secret.length < 16) throw new DeskError(DESK_MESSAGES.unconfigured);
  return secret;
}

async function aesKey(secret: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(assertSecret(secret)));
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

function bytesToB64url(bytes: Uint8Array): string {
  let bin = "";
  for (const byte of bytes) bin += String.fromCharCode(byte);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function b64urlToBytes(value: string): Uint8Array {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function sealSession(session: XamanSession, secret: string): Promise<string> {
  if (!session.userToken || session.userToken.length > 200) throw new DeskError();
  if (!session.address) throw new DeskError();
  const key = await aesKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify({ v: 1, ...session }));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain));
  const packed = new Uint8Array(1 + iv.length + cipher.length);
  packed[0] = VERSION;
  packed.set(iv, 1);
  packed.set(cipher, 1 + iv.length);
  const encoded = bytesToB64url(packed);
  if (encoded.includes(session.userToken)) throw new DeskError();
  return encoded;
}

export async function openSession(token: string, secret: string): Promise<XamanSession> {
  let packed: Uint8Array;
  try {
    packed = b64urlToBytes(token);
  } catch {
    throw new DeskError();
  }
  if (packed.length < 1 + 12 + 16 || packed[0] !== VERSION) throw new DeskError();
  const iv = packed.slice(1, 13);
  const cipher = packed.slice(13);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await aesKey(secret), cipher);
  } catch {
    throw new DeskError();
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new DeskError();
  }
  if (!parsed || typeof parsed !== "object") throw new DeskError();
  const record = parsed as Record<string, unknown>;
  if (record.v !== 1) throw new DeskError();
  if (typeof record.userToken !== "string" || typeof record.address !== "string") throw new DeskError();
  if (!record.userToken || record.userToken.length > 200 || !record.address) throw new DeskError();
  return { userToken: record.userToken, address: record.address };
}
