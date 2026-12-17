import { createServerFn } from "@tanstack/react-start";
import { tokenFigures, tokenPrices } from "@/lib/ledger";
import { allTokens, applyLiveBoard, applyLiveFigures, applyPoolPrices, type LiveQuote } from "@/lib/market";

export type LiveBoard = {
  updated: number;
  xrpUsd: number;
  xrpChange24h: number | null;
  tokens: LiveQuote[];
};

const EMPTY: LiveBoard = { updated: 0, xrpUsd: 0, xrpChange24h: null, tokens: [] };
let cache: { at: number; board: LiveBoard } | null = null;

export const liveBoard = createServerFn({ method: "GET" }).handler(async (): Promise<LiveBoard> => {
  if (cache && Date.now() - cache.at < 4_000) return cache.board;
  try {
    const board = await pullBoard();
    if (board.tokens.length === 0 && cache) return cache.board;
    cache = { at: Date.now(), board };
    return board;
  } catch {
    return cache?.board ?? EMPTY;
  }
});

let booted = false;

export function bootLiveBoard() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  const run = () => {
    void liveBoard()
      .then((board) => {
        if (board.tokens.length) applyLiveBoard(board);
      })
      .catch(() => undefined);
  };
  run();
  window.setInterval(run, 6_000);
}

let figures = false;

export function bootTokenFigures() {
  if (figures || typeof window === "undefined") return;
  figures = true;
  let running = false;
  const run = async () => {
    if (running) return;
    const due = allTokens()
      .filter((token) => token.live && token.currency && token.issuer && Date.now() - (token.statsAt ?? 0) > 10_000)
      .sort((a, b) => {
        const aThin = a.priceUsd > 0 && a.mcapUsd > 0 && a.liquidityUsd > 0 ? 1 : 0;
        const bThin = b.priceUsd > 0 && b.mcapUsd > 0 && b.liquidityUsd > 0 ? 1 : 0;
        if (aThin !== bThin) return aThin - bThin;
        return (a.statsAt ?? 0) - (b.statsAt ?? 0);
      })
      .slice(0, 8);
    if (!due.length) return;
    running = true;
    try {
      const res = await tokenFigures({
        data: { pairs: due.map((token) => ({ currency: token.currency ?? "", issuer: token.issuer })) },
      });
      applyLiveFigures(res.rows);
    } catch {
      /* Retry on the next pass. */
    } finally {
      for (const token of due) token.statsAt = Date.now();
      running = false;
    }
  };
  window.setTimeout(() => void run(), 2_000);
  window.setInterval(() => void run(), 6_000);
}

let prices = false;

export function bootTokenPrices() {
  if (prices || typeof window === "undefined") return;
  prices = true;
  let running = false;
  const cooled = new Map<string, number>();
  const run = async () => {
    if (running) return;
    const now = Date.now();
    const due = allTokens()
      .filter((token) => {
        if (!token.live || !token.currency || !token.issuer) return false;
        const key = `${token.currency}:${token.issuer}`;
        if (now - (cooled.get(key) ?? 0) < 8_000) return false;
        return now - (token.poolAt ?? 0) > 8_000;
      })
      .sort((a, b) => {
        const rank = (issuer: string) => (issuer === "r4RyVdi2HTRM255khUszqnCNDA7CpfpexV" || issuer === "r4pXXQzJ8soYSX4QKeeW4BzRQS1PCtVYLJ" ? 0 : 1);
        const diff = rank(a.issuer) - rank(b.issuer);
        if (diff !== 0) return diff;
        return (a.poolAt ?? 0) - (b.poolAt ?? 0);
      })
      .slice(0, 24);
    if (!due.length) return;
    running = true;
    try {
      const res = await tokenPrices({
        data: { pairs: due.map((token) => ({ currency: token.currency ?? "", issuer: token.issuer })) },
      });
      applyPoolPrices(res.rows);
    } catch {
      /* Retry on the next pass. */
    } finally {
      const stamp = Date.now();
      for (const token of due) cooled.set(`${token.currency}:${token.issuer}`, stamp);
      running = false;
    }
  };
  window.setTimeout(() => void run(), 800);
  window.setInterval(run, 3_000);
}

const BOARD_MS = 180_000;
let listCache: { at: number; rows: unknown[]; xrpPerUsd: number; xrpChange24h: number | null } | null = null;

async function pullBoard(): Promise<LiveBoard> {
  const list = await getTokens();
  const xrpUsd = list.xrpPerUsd > 0 ? 1 / list.xrpPerUsd : 0;
  const seen = new Set<string>();
  const tokens: LiveQuote[] = [];
  for (const row of list.rows) {
    const token = mapToken(row, xrpUsd);
    if (!token) continue;
    const key = `${token.currency}:${token.issuer}`;
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push(token);
  }
  return { updated: Date.now(), xrpUsd, xrpChange24h: list.xrpChange24h, tokens };
}

async function getTokens() {
  if (listCache && Date.now() - listCache.at < BOARD_MS) return listCache;
  const res = await fetch("https://api.xrpl.to/v1/tokens?limit=100&sort=marketcap&order=desc", {
    headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return listCache ?? { at: 0, rows: [] as unknown[], xrpPerUsd: 0, xrpChange24h: null };
  const json = (await res.json()) as {
    tokens?: unknown;
    exch?: { USD?: unknown };
    H24?: { xrpPro24h?: unknown };
  };
  const change = json.H24?.xrpPro24h;
  listCache = {
    at: Date.now(),
    rows: Array.isArray(json.tokens) ? json.tokens : [],
    xrpPerUsd: num(json.exch?.USD),
    xrpChange24h: change == null ? null : num(change),
  };
  return listCache;
}

function mapToken(row: unknown, xrpUsd: number): LiveQuote | null {
  if (!row || typeof row !== "object" || !(xrpUsd > 0)) return null;
  const raw = row as Record<string, unknown>;
  const issuer = typeof raw.issuer === "string" ? raw.issuer : "";
  const currency = typeof raw.currency === "string" ? raw.currency.toUpperCase() : "";
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) return null;
  if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) return null;
  const priceUsd = num(raw.usd);
  const supply = num(raw.supply);
  const mcapUsd = num(raw.marketcap) * xrpUsd;
  const liquidityUsd = num(raw.tvl) * xrpUsd;
  const volXrp = finiteAmount(raw.vol24hxrp);
  const volumeKnown = volXrp != null && xrpUsd > 0;
  const volume24hUsd = volumeKnown ? volXrp * xrpUsd : 0;
  if (!(priceUsd > 0) || !Number.isFinite(mcapUsd) || mcapUsd > 1e15) return null;
  const label = typeof raw.name === "string" ? raw.name.trim() : "";
  const code = /^[A-Za-z0-9]{2,12}$/.test(label) ? label.toUpperCase() : currencyLabel(currency);
  const dateon = num(raw.dateon);
  const ageHours = dateon > 0 ? Math.max(0, (Date.now() - dateon) / 3_600_000) : -1;
  const verified = raw.verified === 1 || raw.verified === true || raw.kyc === true;
  const md5 = typeof raw.md5 === "string" && /^[a-f0-9]{32}$/i.test(raw.md5) ? raw.md5.toLowerCase() : "";
  return {
    code,
    name: label || code,
    currency,
    issuer,
    priceUsd,
    change24h: num(raw.pro24h),
    change1h: raw.pro1h == null ? undefined : num(raw.pro1h),
    mcapUsd,
    liquidityUsd,
    volume24hUsd,
    volumeKnown,
    holders: Math.max(0, Math.round(num(raw.holders))),
    supply,
    verified,
    major: mcapUsd >= 1_000_000,
    ageHours,
    website: typeof raw.domain === "string" ? raw.domain : "",
    twitter: twitterOf(raw.social),
    md5: md5 || undefined,
  };
}

function twitterOf(value: unknown) {
  if (!value || typeof value !== "object") return "";
  const twitter = (value as { twitter?: unknown }).twitter;
  return typeof twitter === "string" ? twitter.trim() : "";
}

function currencyLabel(code: string) {
  if (/^[A-Z0-9]{3}$/.test(code)) return code;
  let text = "";
  for (let i = 0; i < code.length; i += 2) text += String.fromCharCode(parseInt(code.slice(i, i + 2), 16));
  const trimmed = text.replace(/\0/g, "").replace(/[^A-Za-z0-9]/g, "").trim();
  if (trimmed.length >= 2) return trimmed.slice(0, 12).toUpperCase();
  return "TOKEN";
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function finiteAmount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}
