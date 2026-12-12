import { createServerFn } from "@tanstack/react-start";
import { currencyLabel } from "@/lib/ledger";

export type LpPool = {
  account: string;
  c1: string;
  i1: string;
  n1: string;
  c2: string;
  i2: string;
  n2: string;
  amt1: number;
  amt2: number;
  feeUnits: number;
  lpCurrency: string;
  holders: number;
};

const HOSTS = ["https://xrplcluster.com", "https://s1.ripple.com:51234"];
const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export const findTokenPool = createServerFn({ method: "POST" })
  .validator((input: { left?: string; right?: string; leftHits?: unknown; rightHits?: unknown }) => {
    const left = (input?.left ?? "").trim();
    const right = (input?.right ?? "").trim();
    if (left.length < 2 || left.length > 80 || right.length < 2 || right.length > 80) throw new Error("Enter two tickers or two CAs.");
    return { left, right, leftHits: cleanHits(input?.leftHits), rightHits: cleanHits(input?.rightHits) };
  })
  .handler(async ({ data }): Promise<{ ok: true; pool: LpPool } | { ok: false; reason: string }> => {
    const [left, right] = await Promise.all([candidates(data.left, data.leftHits), candidates(data.right, data.rightHits)]);
    if (left.length === 0 || right.length === 0) {
      return { ok: false, reason: "No token matched. Use a board ticker, or the issuer address." };
    }
    let tries = 0;
    for (const a of left) {
      for (const b of right) {
        if (a.currency === b.currency && a.issuer === b.issuer) continue;
        if (tries >= 8) return { ok: false, reason: "Too many tokens on those accounts. Use the ticker as well." };
        tries += 1;
        const info = await rpc({
          method: "amm_info",
          params: [{ asset: a, asset2: b, ledger_index: "validated" }],
        });
        const pool = poolFromAmm(info);
        if (pool) return { ok: true, pool };
      }
    }
    return { ok: false, reason: "Those two tokens do not have a pool." };
  });

async function candidates(query: string, hinted: { currency: string; issuer: string }[]) {
  if (hinted.length) return hinted.slice(0, 4);
  if (!ADDR.test(query)) return [];
  const info = await rpc({ method: "gateway_balances", params: [{ account: query, ledger_index: "validated" }] });
  const raw = (info?.result as { obligations?: unknown } | undefined)?.obligations;
  const rows: { currency: string; issuer: string; size: number }[] = [];
  if (raw && typeof raw === "object") {
    for (const [currency, amount] of Object.entries(raw as Record<string, unknown>)) {
      const code = currency.toUpperCase();
      if (!/^[A-Z0-9]{3}$/.test(code) && !/^[A-F0-9]{40}$/.test(code)) continue;
      const size = Number(Array.isArray(amount) ? amount[0] : amount);
      rows.push({ currency: code, issuer: query, size: Number.isFinite(size) ? size : 0 });
    }
  }
  return rows
    .sort((a, b) => b.size - a.size)
    .slice(0, 4)
    .map(({ currency, issuer }) => ({ currency, issuer }));
}

function cleanHits(value: unknown) {
  if (!Array.isArray(value)) return [] as { currency: string; issuer: string }[];
  const out: { currency: string; issuer: string }[] = [];
  for (const row of value.slice(0, 4)) {
    if (!row || typeof row !== "object") continue;
    const currency = String((row as { currency?: string }).currency ?? "").toUpperCase();
    const issuer = String((row as { issuer?: string }).issuer ?? "");
    if (!ADDR.test(issuer)) continue;
    if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) continue;
    out.push({ currency, issuer });
  }
  return out;
}

function poolFromAmm(json: Record<string, unknown> | null): LpPool | null {
  const result = (json?.result ?? json) as { amm?: Record<string, unknown> } | undefined;
  const amm = result?.amm;
  if (!amm || typeof amm.account !== "string") return null;
  const left = iou(amm.amount);
  const right = iou(amm.amount2);
  const lp = iou(amm.lp_token);
  if (!left || !right || left.currency === "XRP" || right.currency === "XRP") return null;
  return {
    account: amm.account,
    c1: left.currency,
    i1: left.issuer,
    n1: currencyLabel(left.currency),
    c2: right.currency,
    i2: right.issuer,
    n2: currencyLabel(right.currency),
    amt1: left.value,
    amt2: right.value,
    feeUnits: Number(amm.trading_fee ?? 0),
    lpCurrency: lp?.currency ?? "",
    holders: 0,
  };
}

function iou(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const row = value as { currency?: string; issuer?: string; value?: string };
  const currency = (row.currency ?? "").toUpperCase();
  const issuer = row.issuer ?? "";
  if (!currency || !ADDR.test(issuer)) return null;
  const amount = Number(row.value ?? 0);
  return { currency, issuer, value: Number.isFinite(amount) ? amount : 0 };
}

async function rpc(payload: unknown): Promise<Record<string, unknown> | null> {
  for (const host of HOSTS) {
    try {
      const response = await fetch(host, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!response.ok) continue;
      return (await response.json()) as Record<string, unknown>;
    } catch {
      /* next host */
    }
  }
  return null;
}
const EMPTY: LpPool[] = [];
let cache: { at: number; pools: LpPool[] } | null = null;

export const tokenPools = createServerFn({ method: "GET" }).handler(async (): Promise<{ pools: LpPool[] }> => {
  if (cache && Date.now() - cache.at < 45_000) return { pools: cache.pools };
  try {
    const pools = await pullTokenPools();
    if (pools.length === 0 && cache) return { pools: cache.pools };
    cache = { at: Date.now(), pools };
    return { pools };
  } catch {
    return { pools: cache?.pools ?? EMPTY };
  }
});

async function pullTokenPools() {
  const found: LpPool[] = [];
  const seen = new Set<string>();
  for (let offset = 0; offset < 500 && found.length < 30; offset += 100) {
    const page = await fetchPage(offset);
    if (!page) break;
    for (const pool of page) {
      const row = asTokenPool(pool);
      if (!row || seen.has(row.account)) continue;
      seen.add(row.account);
      found.push(row);
    }
    if (page.length < 100) break;
    await new Promise((r) => setTimeout(r, 250));
  }
  return found;
}

async function fetchPage(offset: number) {
  const response = await fetch(`https://api.xrpl.to/v1/amm?sort=liquidity&limit=100&offset=${offset}`, {
    headers: { Accept: "application/json", "User-Agent": "XRPLJungleDex/1.0 (+https://xrpl.to)" },
  });
  if (response.status === 429) return null;
  if (!response.ok) return null;
  const body = (await response.json()) as { pools?: unknown[] };
  return Array.isArray(body.pools) ? body.pools : [];
}

function asTokenPool(raw: unknown): LpPool | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const left = issued(row.asset) ?? issued(row.asset1);
  const right = issued(row.asset2);
  if (!left || !right) return null;
  if (left.currency === "XRP" || right.currency === "XRP") return null;
  const account = typeof row.ammAccount === "string" ? row.ammAccount : "";
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(account)) return null;
  const liq = row.currentLiquidity as { asset1Amount?: number; asset2Amount?: number } | undefined;
  const lp = typeof row.lpTokenCurrency === "string" ? row.lpTokenCurrency : "";
  return {
    account,
    c1: left.currency,
    i1: left.issuer,
    n1: currencyLabel(left.currency),
    c2: right.currency,
    i2: right.issuer,
    n2: currencyLabel(right.currency),
    amt1: Number(liq?.asset1Amount ?? 0),
    amt2: Number(liq?.asset2Amount ?? 0),
    feeUnits: Number(row.tradingFee ?? 0),
    lpCurrency: lp,
    holders: Number(row.lpHolderCount ?? 0),
  };
}

function issued(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const row = value as { currency?: string; issuer?: string };
  const currency = (row.currency ?? "").toUpperCase();
  const issuer = row.issuer ?? "";
  if (!currency || currency === "XRP" || issuer === "XRPL") return null;
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) return null;
  if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) return null;
  return { currency, issuer };
}
