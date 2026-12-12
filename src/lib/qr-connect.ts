import { createServerFn } from "@tanstack/react-start";

const NEXT_QR = "https://services3.xmagnetic.org/ServicesAPI/NextQr";
const USER_TOKEN = "https://api.xmagnetic.org/MagneticApi/UserToken";
const XAMAN_TX = "https://services3.xmagnetic.org/ServicesAPI/XamanMethod";
const XAMAN_STATUS = "https://services2.xmagnetic.org/ServicesAPI/CheckTransaction";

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

async function createOwnSignIn(auth: { key: string; secret: string }) {
  const res = await fetch("https://xumm.app/api/v1/platform/payload", {
    method: "POST",
    headers: xamanHeaders(auth),
    body: JSON.stringify({
      txjson: { TransactionType: "SignIn" },
      custom_meta: { instruction: "Connect XRPL Jungle Dex. This does not move funds. Later transactions still need your approval." },
      options: { submit: false, expire: 5 },
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { uuid?: string };
  return json.uuid ? { uuid: json.uuid, appId: auth.key } : null;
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

export const openXamanConnect = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const auth = keys();
    if (auth) {
      const own = await createOwnSignIn(auth).catch(() => null);
      if (own) return { uuid: own.uuid, appId: own.appId, mode: "own" as const };
    }
    const res = await fetch(NEXT_QR, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error("Xaman sign-in did not open. Try again in a moment.");
    const json = (await res.json()) as { uuid?: string; appId?: string };
    if (!json.uuid || !json.appId) throw new Error("Xaman sign-in did not open.");
    return { uuid: json.uuid, appId: json.appId, mode: "shared" as const };
  });

export const pollXamanConnect = createServerFn({ method: "POST" })
  .validator((input: { uuid?: string; appId?: string; mode?: string }) => {
    const uuid = (input?.uuid ?? "").trim();
    const appId = (input?.appId ?? "").trim();
    const mode = input?.mode === "own" ? "own" : "shared";
    if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw new Error("Bad sign-in.");
    return { uuid, appId, mode: mode as "own" | "shared" };
  })
  .handler(async ({ data }) => {
    if (data.mode === "own") {
      const row = await ownAccount(data.uuid).catch(() => ({ account: "", userToken: "", rejected: false }));
      return { address: classic(row.account), userToken: row.userToken, appId: data.appId, rejected: row.rejected };
    }
    const url = `${USER_TOKEN}?uuid=${encodeURIComponent(data.uuid)}&APP_id=${encodeURIComponent(data.appId)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { address: "", userToken: "", appId: data.appId, rejected: false };
    const json = (await res.json()) as { wallet?: string; userToken?: string | null; appId?: string };
    return {
      address: classic(json.wallet ?? ""),
      userToken: typeof json.userToken === "string" ? json.userToken : "",
      appId: json.appId || data.appId,
      rejected: false,
    };
  });

export const pushXamanTx = createServerFn({ method: "POST" })
  .validator((input: { txJson?: string; appId?: string; userToken?: string }) => {
    const txJson = (input?.txJson ?? "").trim();
    const appId = (input?.appId ?? "").trim();
    const userToken = (input?.userToken ?? "").trim();
    if (!txJson || txJson.length > 8000) throw new Error("Bad transaction.");
    if (!appId) throw new Error("Reconnect Xaman, then try again.");
    return { txJson, appId, userToken };
  })
  .handler(async ({ data }) => {
    const auth = keys();
    if (auth) {
      let txjson: unknown;
      try {
        txjson = JSON.parse(data.txJson);
      } catch {
        throw new Error("Bad transaction.");
      }
      const res = await fetch("https://xumm.app/api/v1/platform/payload", {
        method: "POST",
        headers: xamanHeaders(auth),
        body: JSON.stringify({
          txjson,
          ...(data.userToken ? { user_token: data.userToken } : {}),
          custom_meta: { instruction: "Approve this in Xaman. This site cannot move funds on its own." },
          options: { submit: true, expire: 10 },
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const json = (await res.json()) as { uuid?: string; next?: { always?: string } };
        if (json.uuid) return { uuid: json.uuid, url: json.next?.always || `https://xumm.app/sign/${json.uuid}` };
      }
    }
    const res = await fetch(XAMAN_TX, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        txJson: data.txJson,
        publicKey: data.appId,
        user_token: data.userToken,
        network: "MAINNET",
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error("Xaman did not open a sign request.");
    const json = (await res.json()) as { uuid?: string };
    if (!json.uuid) throw new Error("Xaman did not open a sign request.");
    return { uuid: json.uuid, url: `https://xumm.app/sign/${json.uuid}` };
  });

export const xamanTxDone = createServerFn({ method: "POST" })
  .validator((input: { uuid?: string; appId?: string }) => {
    const uuid = (input?.uuid ?? "").trim();
    const appId = (input?.appId ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(uuid) || !appId) throw new Error("Bad sign request.");
    return { uuid, appId };
  })
  .handler(async ({ data }): Promise<{ ok: boolean; rejected: boolean; hash?: string }> => {
    const auth = keys();
    if (auth && data.appId === auth.key) {
      const res = await fetch(`https://xumm.app/api/v1/platform/payload/${data.uuid}`, {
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
    const url = `${XAMAN_STATUS}?uuid=${encodeURIComponent(data.uuid)}&APP_id=${encodeURIComponent(data.appId)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { ok: false, rejected: false };
    const body = (await res.json()) as unknown;
    if (body === true) return { ok: true, rejected: false };
    if (body === false) return { ok: false, rejected: true };
    return { ok: false, rejected: false };
  });
