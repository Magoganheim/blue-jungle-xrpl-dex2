import { createServerFn } from "@tanstack/react-start";
import { useEffect, useState, useSyncExternalStore } from "react";
import { allTokens, marketStore } from "@/lib/market";

export type LiveCandle = { t: number; o: number; h: number; l: number; c: number };
export type LivePrint = {
  id: string;
  side: "buy" | "sell";
  xrp: number;
  tokenAmt: number;
  priceXrp: number;
  ts: number;
  who: string;
  hash: string;
  amm: boolean;
};

export type ChartRange = "1D" | "7D" | "1M" | "3M";
export type ChartInterval = "1m" | "15m" | "1h" | "4h" | "1d";

const RANGES = new Set<ChartRange>(["1D", "7D", "1M", "3M"]);
const INTERVALS = new Set<ChartInterval>(["1m", "15m", "1h", "4h", "1d"]);
const CHART_MS = 45_000;
const PRINT_MS = 20_000;
const SPARK_MS = 3 * 60_000;
const SPARK_ERR_MS = 25_000;

type Hit<T> = { at: number; ttl: number; value: T };

const chartCache = new Map<string, Hit<LiveCandle[]>>();
const printCache = new Map<string, Hit<LivePrint[]>>();
const sparkCache = new Map<string, Hit<number[]>>();

let nextAt = 0;

export function chartId(token: { md5?: string; issuer?: string; currency?: string }) {
  const md5 = (token.md5 ?? "").toLowerCase();
  if (/^[a-f0-9]{32}$/.test(md5)) return md5;
  const issuer = token.issuer ?? "";
  const currency = (token.currency ?? "").toUpperCase();
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer)) return "";
  if (!/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) return "";
  return `${issuer}_${currency}`;
}

function cleanId(value: string) {
  return chartId({ md5: value, issuer: value.split("_")[0], currency: value.split("_").slice(1).join("_") });
}

export type OfficialMoves = {
  change1h: number | null;
  change6h: number | null;
  change12h: number | null;
  change24h: number | null;
};

const moveCache = new Map<string, { at: number; value: OfficialMoves }>();

export const tokenMoves = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = cleanId(input?.id ?? "");
    if (!id) throw new Error("Bad token.");
    return { id };
  })
  .handler(async ({ data }) => {
    const hit = moveCache.get(data.id);
    if (hit && Date.now() - hit.at < 15_000) return hit.value;
    const value = await pullMoves(data.id);
    moveCache.set(data.id, { at: Date.now(), value });
    return value;
  });

async function pullMoves(id: string): Promise<OfficialMoves> {
  const [card, candles] = await Promise.all([
    getJson(`https://api.xrpl.to/v1/token/${encodeURIComponent(id)}?skip_metrics=true`).catch(() => ({}) as Record<string, unknown>),
    pullXrpWindow(id).catch(() => [] as LiveCandle[]),
  ]);
  const token = card.token && typeof card.token === "object" ? (card.token as Record<string, unknown>) : {};
  return {
    change1h: percent(token.pro1h) ?? windowMove(candles, 1),
    change6h: windowMove(candles, 6),
    change12h: windowMove(candles, 12),
    change24h: percent(token.pro24h) ?? windowMove(candles, 24),
  };
}

function percent(value: unknown) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function windowMove(candles: LiveCandle[], hours: number) {
  if (candles.length < 2) return null;
  const last = candles[candles.length - 1];
  if (!last || !(last.c > 0)) return null;
  const target = last.t - hours * 3_600_000;
  let base: LiveCandle | null = null;
  for (const candle of candles) {
    if (candle.t <= target) base = candle;
    else break;
  }
  if (!base || !(base.c > 0) || last.t - base.t < hours * 3_600_000 * 0.9) return null;
  return (last.c / base.c - 1) * 100;
}

async function pullXrpWindow(id: string) {
  const url = `https://api.xrpl.to/v1/ohlc/${encodeURIComponent(id)}?range=1D&interval=5m&vs_currency=XRP&skip_metrics=true`;
  return parseOhlc(await getJson(url));
}

export function useOfficialMoves(id: string) {
  const [moves, setMoves] = useState<OfficialMoves | null>(null);
  useEffect(() => {
    if (!id) return;
    let dead = false;
    const load = () => {
      void tokenMoves({ data: { id } })
        .then((value) => {
          if (!dead) setMoves(value);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, 20_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [id]);
  return id ? moves : null;
}

export const tokenChart = createServerFn({ method: "POST" })
  .validator((input: { id?: string; range?: string; interval?: string }) => {
    const id = cleanId(input?.id ?? "");
    const range = input?.range as ChartRange;
    const interval = input?.interval as ChartInterval;
    if (!id || !RANGES.has(range) || !INTERVALS.has(interval)) throw new Error("Bad chart.");
    return { id, range, interval };
  })
  .handler(async ({ data }) => {
    const key = `${data.id}|${data.range}|${data.interval}`;
    const hit = chartCache.get(key);
    if (hit && Date.now() - hit.at < hit.ttl) return { candles: hit.value, ok: true as const };
    try {
      const candles = await pullChart(data.id, data.range, data.interval);
      chartCache.set(key, { at: Date.now(), ttl: data.interval === "1m" ? 20_000 : CHART_MS, value: candles });
      return { candles, ok: true as const };
    } catch {
      if (hit) return { candles: hit.value, ok: true as const };
      return { candles: [] as LiveCandle[], ok: false as const };
    }
  });

export const tokenPrints = createServerFn({ method: "POST" })
  .validator((input: { id?: string; currency?: string }) => {
    const id = cleanId(input?.id ?? "");
    const currency = (input?.currency ?? "").trim().toUpperCase();
    if (!id) throw new Error("Bad tape.");
    if (currency && !/^[A-Z0-9]{3}$/.test(currency) && !/^[A-F0-9]{40}$/.test(currency)) throw new Error("Bad tape.");
    return { id, currency };
  })
  .handler(async ({ data }) => {
    const key = `${data.id}|${data.currency}`;
    const hit = printCache.get(key);
    if (hit && Date.now() - hit.at < hit.ttl) return { prints: hit.value, ok: true as const };
    try {
      const prints = await pullPrints(data.id, data.currency);
      printCache.set(key, { at: Date.now(), ttl: PRINT_MS, value: prints });
      return { prints, ok: true as const };
    } catch {
      if (hit) return { prints: hit.value, ok: true as const };
      return { prints: [] as LivePrint[], ok: false as const };
    }
  });

export const tokenSparks = createServerFn({ method: "POST" })
  .validator((input: { ids?: string[] }) => {
    const ids = Array.isArray(input?.ids) ? input.ids : [];
    const clean = [...new Set(ids.map((id) => cleanId(String(id))).filter(Boolean))].slice(0, 6);
    return { ids: clean };
  })
  .handler(async ({ data }) => {
    const sparks: { id: string; prices: number[] }[] = [];
    let limited = false;
    for (const id of data.ids) {
      const hit = sparkCache.get(id);
      if (hit && Date.now() - hit.at < hit.ttl) {
        sparks.push({ id, prices: hit.value });
        continue;
      }
      try {
        const prices = await pullSpark(id);
        sparkCache.set(id, { at: Date.now(), ttl: SPARK_MS, value: prices });
        sparks.push({ id, prices });
      } catch (error) {
        if (isLimited(error)) {
          limited = true;
          break;
        }
        sparkCache.set(id, { at: Date.now(), ttl: SPARK_ERR_MS, value: [] });
        sparks.push({ id, prices: [] });
      }
    }
    return { sparks, limited };
  });

async function pullChart(id: string, range: ChartRange, interval: ChartInterval) {
  const cb = interval === "1m" ? 90 : 240;
  const url = `https://api.xrpl.to/v1/ohlc/${encodeURIComponent(id)}?range=${range}&interval=${interval}&vs_currency=USD&cb=${cb}`;
  return parseOhlc(await getJson(url));
}

function parseOhlc(json: Record<string, unknown>) {
  const rows = Array.isArray(json.ohlc) ? json.ohlc : [];
  const candles: LiveCandle[] = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 5) continue;
    const t = num(row[0]);
    const o = num(row[1]);
    const h = num(row[2]);
    const l = num(row[3]);
    const c = num(row[4]);
    if (!(t > 0) || !(o > 0) || !(h > 0) || !(l > 0) || !(c > 0) || h < l) continue;
    candles.push({ t, o, h, l, c });
  }
  candles.sort((a, b) => a.t - b.t);
  return candles.slice(-300);
}

async function pullPrints(id: string, currency: string) {
  const url = `https://api.xrpl.to/v1/history?md5=${encodeURIComponent(id)}&limit=24&type=trades&pair_type=xrp`;
  const json = await getJson(url);
  const rows = Array.isArray(json.data) ? json.data : [];
  const prints: LivePrint[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const raw = row as Record<string, unknown>;
    const paid = leg(raw.paid);
    const got = leg(raw.got);
    if (!paid || !got) continue;
    const paidXrp = paid.currency === "XRP";
    const gotXrp = got.currency === "XRP";
    if (paidXrp === gotXrp) continue;
    const token = paidXrp ? got : paid;
    if (currency && token.currency.toUpperCase() !== currency) continue;
    const side = paidXrp ? "buy" : "sell";
    const xrp = paidXrp ? paid.value : got.value;
    const tokenAmt = token.value;
    if (!(xrp >= 0) || !(tokenAmt > 0)) continue;
    const hash = typeof raw.hash === "string" && /^[A-Fa-f0-9]{64}$/.test(raw.hash) ? raw.hash.toUpperCase() : "";
    const taker = typeof raw.taker === "string" ? raw.taker : "";
    const who = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(taker) ? taker : "";
    const ts = num(raw.time);
    if (!(ts > 0)) continue;
    const quoted = num(raw.price);
    prints.push({
      id: hash || `${ts}-${prints.length}`,
      side,
      xrp,
      tokenAmt,
      priceXrp: quoted > 0 ? quoted : xrp / tokenAmt,
      ts,
      who,
      hash,
      amm: raw.isAMM === true,
    });
  }
  prints.sort((a, b) => b.ts - a.ts);
  const seen = new Set<string>();
  return prints.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  }).slice(0, 20);
}

async function pullSpark(id: string) {
  const url = `https://api.xrpl.to/v1/sparkline/${encodeURIComponent(id)}?period=24h&vs_currency=USD&lightweight=true&max_points=24`;
  const json = await getJson(url);
  const data = json.data && typeof json.data === "object" ? (json.data as { prices?: unknown }) : {};
  const prices = Array.isArray(data.prices) ? data.prices.map(num).filter((n) => n > 0) : [];
  return prices.slice(-24);
}

async function getJson(url: string) {
  const wait = Math.max(0, nextAt - Date.now());
  nextAt = Math.max(Date.now(), nextAt) + 140;
  if (wait) await sleep(wait);
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
    signal: AbortSignal.timeout(12_000),
  });
  if (res.status === 429) {
    const error = new Error("429");
    throw error;
  }
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Record<string, unknown>;
}

function leg(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const raw = value as { currency?: unknown; issuer?: unknown; value?: unknown };
  const currency = typeof raw.currency === "string" ? raw.currency : "";
  if (!currency) return null;
  const amount = num(raw.value);
  if (!Number.isFinite(amount)) return null;
  return { currency, value: amount };
}

function num(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : 0;
}

function isLimited(error: unknown) {
  return error instanceof Error && error.message === "429";
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ChartHit = { candles: LiveCandle[]; at: number; error?: boolean };
type PrintHit = { prints: LivePrint[]; at: number; error?: boolean };
type TapeState = {
  version: number;
  charts: Record<string, ChartHit>;
  prints: Record<string, PrintHit>;
  sparks: Record<string, number[]>;
};

const serverState: TapeState = { version: 0, charts: {}, prints: {}, sparks: {} };
let state = serverState;
const listeners = new Set<() => void>();
const sparkFresh = new Map<string, number>();

function emit(next: TapeState) {
  state = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function useTape() {
  return useSyncExternalStore(subscribe, () => state, () => serverState);
}

export function useLiveChart(id: string, range: ChartRange, interval: ChartInterval) {
  const key = id ? `${id}|${range}|${interval}` : "";
  const snap = useTape();
  useEffect(() => {
    if (!key) return;
    let dead = false;
    const load = () => {
      const hit = state.charts[key];
      const stale = interval === "1m" ? 18_000 : 35_000;
      if (hit && !hit.error && Date.now() - hit.at < stale) return;
      void tokenChart({ data: { id, range, interval } })
        .then((res) => {
          if (dead) return;
          emit({
            ...state,
            version: state.version + 1,
            charts: { ...state.charts, [key]: { candles: res.candles, at: Date.now(), error: !res.ok && res.candles.length === 0 } },
          });
        })
        .catch(() => {
          if (dead || state.charts[key]) return;
          emit({
            ...state,
            version: state.version + 1,
            charts: { ...state.charts, [key]: { candles: [], at: Date.now(), error: true } },
          });
        });
    };
    load();
    const timer = window.setInterval(load, interval === "1m" ? 20_000 : 40_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [key, id, range, interval]);
  return key ? snap.charts[key] : undefined;
}

export function useLivePrints(id: string, currency: string) {
  const key = id ? `${id}|${currency}` : "";
  const snap = useTape();
  useEffect(() => {
    if (!key) return;
    let dead = false;
    const load = () => {
      const hit = state.prints[key];
      if (hit && !hit.error && Date.now() - hit.at < 18_000) return;
      void tokenPrints({ data: { id, currency } })
        .then((res) => {
          if (dead) return;
          emit({
            ...state,
            version: state.version + 1,
            prints: { ...state.prints, [key]: { prints: res.prints, at: Date.now(), error: !res.ok && res.prints.length === 0 } },
          });
        })
        .catch(() => {
          if (dead || state.prints[key]) return;
          emit({
            ...state,
            version: state.version + 1,
            prints: { ...state.prints, [key]: { prints: [], at: Date.now(), error: true } },
          });
        });
    };
    load();
    const timer = window.setInterval(load, 20_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, [key, id, currency]);
  return key ? snap.prints[key] : undefined;
}

export function useSpark(symbol: string) {
  return useTape().sparks[symbol];
}

let sparked = false;

export function bootSparks() {
  if (sparked || typeof window === "undefined") return;
  sparked = true;
  let running = false;
  const started = Date.now();
  const run = async () => {
    if (running) return;
    if (marketStore.getSnap().quotedAt === 0 && Date.now() - started < 12_000) return;
    running = true;
    try {
      const tokens = allTokens().filter((token) => token.live && chartId(token));
      const due = tokens
        .filter((token) => Date.now() - (sparkFresh.get(chartId(token)) ?? 0) > SPARK_MS)
        .sort((a, b) => {
          if (a.symbol === "BLUE") return -1;
          if (b.symbol === "BLUE") return 1;
          return b.volume24hUsd - a.volume24hUsd;
        });
      for (let i = 0; i < due.length; i += 6) {
        const slice = due.slice(i, i + 6).map((token) => ({ token, id: chartId(token) }));
        const ids = slice.map((row) => row.id);
        try {
          const res = await tokenSparks({ data: { ids } });
          const sparks = { ...state.sparks };
          let changed = false;
          for (const row of res.sparks) {
            const retryIn = row.prices.length > 1 ? SPARK_MS : SPARK_ERR_MS;
            sparkFresh.set(row.id, Date.now() - (SPARK_MS - retryIn));
            const hit = slice.find((item) => item.id === row.id);
            if (!hit || row.prices.length < 2) continue;
            sparks[hit.token.symbol] = row.prices;
            changed = true;
          }
          if (changed) emit({ ...state, sparks, version: state.version + 1 });
          if (res.limited) break;
        } catch {
          break;
        }
      }
    } finally {
      running = false;
    }
  };
  window.setTimeout(() => void run(), 2_000);
  window.setInterval(() => void run(), 20_000);
}
