import { isValidClassicAddress } from "xrpl";
import type { MarketToken, TokenDetail } from "./types.ts";
import { externalLinks, plainText } from "./urls.ts";

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function displayTicker(currency: string, name: string): string {
  if (/^[A-Za-z0-9]{3}$/.test(currency) && currency.toUpperCase() !== "XRP") {
    return currency.toUpperCase();
  }
  if (/^[0-9A-Fa-f]{40}$/.test(currency)) {
    let decoded = "";
    for (let i = 0; i < 40; i += 2) {
      const byte = Number.parseInt(currency.slice(i, i + 2), 16);
      if (byte === 0) break;
      if (byte < 32 || byte > 126) return name.replace(/\s+/g, "").slice(0, 12) || "Token";
      decoded += String.fromCharCode(byte);
    }
    decoded = decoded.trim();
    if (decoded.length >= 2 && decoded.length <= 12) return decoded;
  }
  const fallback = name.replace(/\s+/g, "").slice(0, 12);
  return fallback || "Token";
}

function poolAccount(raw: Record<string, unknown>): string | null {
  const amm = raw.AMM ?? raw.amm;
  if (typeof amm === "string" && amm.startsWith("r")) return amm;
  if (amm && typeof amm === "object" && typeof (amm as { account?: unknown }).account === "string") {
    return (amm as { account: string }).account;
  }
  return null;
}

export function isLiveMainnetToken(raw: Record<string, unknown>): boolean {
  const md5 = text(raw.md5);
  if (!/^[a-f0-9]{32}$/i.test(md5)) return false;
  if (!isValidClassicAddress(text(raw.issuer))) return false;
  if (text(raw.currency).length < 3) return false;
  if (raw.testnet === true || raw.devnet === true) return false;
  const network = text(raw.network ?? raw.ledger ?? raw.chain).toLowerCase();
  if (network && !["mainnet", "livenet", "xrpl", "0"].includes(network)) return false;
  const tags = Array.isArray(raw.tags) ? raw.tags.map((tag) => String(tag).toLowerCase()) : [];
  if (tags.includes("testnet") || tags.includes("devnet")) return false;
  if (raw.marketcap != null && num(raw.marketcap) == null) return false;
  if (raw.exch != null && num(raw.exch) == null) return false;
  return true;
}

/** A billion XRP of 24h volume is not a real print. Drops-sized sums land above this. */
export const MAX_SANE_VOLUME_XRP = 1_000_000_000;

/** 24h volume in XRP. `vol24h` and `vol24hx` are ignored: they are not guaranteed to be XRP. */
export function volumeXrpFromRaw(raw: Record<string, unknown>): number | null {
  const value = num(raw.vol24hxrp);
  if (value == null || value < 0 || value > MAX_SANE_VOLUME_XRP) return null;
  return value;
}

export function mapToken(raw: unknown, now = Date.now()): MarketToken | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (!isLiveMainnetToken(record)) return null;
  const currency = text(record.currency);
  const issuer = text(record.issuer);
  const name = text(record.name) || displayTicker(currency, "");
  const issuedAt = num(record.dateon);
  const price = num(record.exch) ?? 0;
  return {
    md5: text(record.md5).toLowerCase(),
    issuer,
    currency: /^[0-9A-Fa-f]{40}$/.test(currency) ? currency.toUpperCase() : currency,
    pairKey: `${currency.toUpperCase()}:${issuer}`,
    ticker: displayTicker(currency, name),
    name,
    priceXrp: price,
    change24hPct: num(record.pro24h) ?? 0,
    marketcapXrp: num(record.marketcap) ?? 0,
    liquidityXrp: num(record.tvl) ?? 0,
    volumeXrp: volumeXrpFromRaw(record),
    ageMs: issuedAt == null ? null : Math.max(0, now - issuedAt),
    issuedAt,
    verified: record.verified === true || record.verified === 1 || record.verified === "1",
    hasPool: poolAccount(record) != null,
    kyc: record.kyc === true || record.kyc === 1,
    trendingScore: num(record.trendingScore) ?? 0,
  };
}

function highLow(raw: unknown): { high: number | null; low: number | null } {
  if (!Array.isArray(raw) || raw.length < 2) return { high: null, low: null };
  const a = num(raw[0]);
  const b = num(raw[1]);
  if (a == null || b == null) return { high: null, low: null };
  return { high: Math.max(a, b), low: Math.min(a, b) };
}

export function mapTokenDetail(raw: unknown, now = Date.now()): TokenDetail | null {
  const base = mapToken(raw, now);
  if (!base || !raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  const range = highLow(record.maxMin24h);
  return {
    ...base,
    description: plainText(record.description),
    links: externalLinks(record),
    high24h: range.high,
    low24h: range.low,
  };
}

export function mapTokenList(rows: unknown, now = Date.now()): MarketToken[] {
  if (!Array.isArray(rows)) return [];
  const out: MarketToken[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const token = mapToken(row, now);
    if (!token || seen.has(token.md5)) continue;
    seen.add(token.md5);
    out.push(token);
  }
  return out;
}
