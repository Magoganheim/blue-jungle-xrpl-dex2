import { useSyncExternalStore } from "react";

export type TokenLink = { url: string; type: string; title?: string };

export type TokenMeta = {
  symbol: string;
  name: string;
  about: string;
  priceUsd: number;
  change24h: number;
  mcapUsd: number;
  volume24hUsd: number;
  volumeKnown?: boolean;
  liquidityUsd: number;
  holders: number;
  supply: number;
  wallets24: number;
  ageHours: number;
  born?: number;
  verified: boolean;
  major: boolean;
  issuer: string;
  currency?: string;
  live?: boolean;
  icon?: string;
  banner?: string;
  links?: TokenLink[];
  profileAt?: number;
  md5?: string;
  change1h?: number;
  rottenLinks?: { code: string; currency: string; issuer: string; why: string }[];
  statsAt?: number;
  poolAt?: number;
};

export type Trader = {
  handle: string;
  name: string;
  pnl7d: number;
  volumeUsd: number;
  winRate: number;
  followers: number;
  bio: string;
};

export type Post = {
  id: string;
  handle: string;
  kind: "trade" | "thesis" | "post";
  symbol?: string;
  side?: "buy" | "sell";
  text: string;
  ago: string;
  comments: number;
  likes: number;
};

export type Candle = { t: number; o: number; h: number; l: number; c: number };

export type TapeRow = {
  id: string;
  symbol: string;
  side: "buy" | "sell";
  xrp: number;
  tokenAmt: number;
  ts: number;
  who: string;
};

export type Tf = "1m" | "15m" | "1H" | "4H" | "1D";

const ALPHA = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rAddress(seed: number) {
  const rnd = mulberry32(seed);
  let s = "r";
  for (let i = 0; i < 33; i++) s += ALPHA[Math.floor(rnd() * ALPHA.length)] ?? "r";
  return s;
}

const SPECS: Omit<TokenMeta, "issuer">[] = [
  { symbol: "BLUE", name: "Blue", about: "Blue on the XRP Ledger. Price, market cap, and liquidity come from the XRP pool.", priceUsd: 0, change24h: 0, mcapUsd: 0, volume24hUsd: 0, liquidityUsd: 0, holders: 0, supply: 0, wallets24: 0, ageHours: -1, verified: false, major: false },
  { symbol: "SEAL", name: "Seal", about: "Seal on the XRP Ledger. Price, market cap, and liquidity come from the XRP pool.", priceUsd: 0, change24h: 0, mcapUsd: 0, volume24hUsd: 0, liquidityUsd: 0, holders: 0, supply: 0, wallets24: 0, ageHours: -1, verified: false, major: false },
];

const FEATURED_ISSUERS: Record<string, { issuer: string; currency: string }> = {
  BLUE: { issuer: "r4RyVdi2HTRM255khUszqnCNDA7CpfpexV", currency: "424C554500000000000000000000000000000000" },
  SEAL: { issuer: "r4pXXQzJ8soYSX4QKeeW4BzRQS1PCtVYLJ", currency: "5345414C00000000000000000000000000000000" },
};

export const TOKENS: TokenMeta[] = SPECS.map((t) => {
  const featured = FEATURED_ISSUERS[t.symbol];
  return featured ? { ...t, ...featured, live: true } : { ...t, issuer: rAddress(hash(`${t.symbol}-issuer`)) };
});

export const MAINNET: TokenMeta[] = [
  {
    symbol: "BCHAMP",
    name: "Bear Champ",
    about: "Mainnet token. A buy or sell is a real offer in your wallet.",
    priceUsd: 0,
    change24h: 0,
    mcapUsd: 0,
    volume24hUsd: 0,
    liquidityUsd: 0,
    holders: 0,
    supply: 0,
    wallets24: 40,
    ageHours: 3000,
    verified: false,
    major: false,
    issuer: "rhYhn7s6z4HAfuJm7ehuSE7wxepRoUPwpi",
    currency: "424348414D500000000000000000000000000000",
    live: true,
  },
];

const LIVE: TokenMeta[] = [];
const FOUND: TokenMeta[] = [];

export function allTokens() {
  return listed();
}

function listed() {
  return [...FOUND, ...MAINNET, ...TOKENS.filter((token) => token.live), ...LIVE].filter((token) => token.live);
}

export function registerLiveToken(input: { code: string; currency: string; issuer: string; launch: boolean; quiet?: boolean }) {
  const prior = listed().find((token) => token.currency === input.currency && token.issuer === input.issuer);
  if (prior) {
    if (input.launch && prior.born == null) {
      prior.born = Date.now();
      prior.ageHours = 0;
      prior.about = "New pool on mainnet. Buy and sell sign in Joey. Tokens a holder cannot sell are not listed.";
      publish();
    }
    return prior;
  }
  let symbol = input.code.replace(/[^A-Za-z0-9]/g, "").slice(0, 12).toUpperCase() || "TOKEN";
  const taken = META.get(symbol);
  if (taken && !taken.live && !taken.currency) {
    META.delete(symbol);
    delete quotes[symbol];
  } else if (META.has(symbol)) {
    symbol = `${symbol.slice(0, 8)}-${input.issuer.slice(1, 5).toUpperCase()}`;
  }
  while (META.has(symbol)) symbol = `${symbol.slice(0, 11)}${FOUND.length % 10}`;
  const token: TokenMeta = {
    symbol,
    name: input.code,
    about: input.launch
      ? "Just issued on mainnet. Buy and sell sign in Joey. Tokens a holder cannot sell are not listed."
      : "Mainnet token. Buy and sell sign in Joey against the live book and the XRP pool.",
    priceUsd: 0.000001,
    change24h: 0,
    mcapUsd: 0,
    volume24hUsd: 0,
    liquidityUsd: 0,
    holders: 0,
    supply: 0,
    wallets24: input.launch ? 1 : 30,
    ageHours: input.launch ? 0 : -1,
    born: input.launch ? Date.now() : undefined,
    verified: false,
    major: false,
    issuer: input.issuer,
    currency: input.currency,
    live: true,
  };
  FOUND.unshift(token);
  if (FOUND.length > 260) {
    const dropped = FOUND.pop();
    if (dropped && dropped !== token) META.delete(dropped.symbol);
  }
  META.set(symbol, token);
  quotes[symbol] = { priceUsd: token.priceUsd, change24h: 0, volume24hUsd: 0, volumeKnown: false };
  open24.set(symbol, token.priceUsd);
  candles.set(symbol, [{ t: Date.now(), o: token.priceUsd, h: token.priceUsd, l: token.priceUsd, c: token.priceUsd }]);
  if (!input.quiet) publish();
  return token;
}

export const TRADERS: Trader[] = [];

export const POSTS: Post[] = [];

const META = new Map(TOKENS.map((t) => [t.symbol, t]));
for (const t of MAINNET) META.set(t.symbol, t);

export type LiveQuote = {
  code: string;
  name: string;
  currency: string;
  issuer: string;
  priceUsd: number;
  change24h: number;
  change1h?: number;
  mcapUsd: number;
  liquidityUsd: number;
  volume24hUsd: number;
  volumeKnown?: boolean;
  holders: number;
  supply: number;
  verified: boolean;
  major: boolean;
  ageHours: number;
  website?: string;
  twitter?: string;
  md5?: string;
};

type Quote = { priceUsd: number; change24h: number; change1h?: number; volume24hUsd: number; volumeKnown?: boolean; mcapUsd?: number; liquidityUsd?: number };
type Snap = {
  version: number;
  xrpUsd: number;
  quotes: Record<string, Quote>;
  tape: TapeRow[];
  quotedAt: number;
};

const candles = new Map<string, Candle[]>();
const open24 = new Map<string, number>();
const rng = mulberry32(0x0a27e);

function buildCandles(symbol: string, price: number) {
  const rnd = mulberry32(hash(symbol) + 17);
  const step = 15 * 60 * 1000;
  const n = 15 * 24 * 4;
  const end = 1_767_220_000_000;
  let t = end - step * (n - 1);
  let p = price;
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const drift = (rnd() - 0.48) * 0.018;
    const o = p;
    const c = Math.max(1e-12, p * (1 + drift));
    const h = Math.max(o, c) * (1 + rnd() * 0.004);
    const l = Math.min(o, c) * (1 - rnd() * 0.004);
    out.push({ t, o, h, l, c });
    p = c;
    t += step;
  }
  const scale = price / p;
  for (const c of out) {
    c.o *= scale;
    c.h *= scale;
    c.l *= scale;
    c.c *= scale;
  }
  const last = out[out.length - 1];
  if (last) {
    last.c = price;
    last.h = Math.max(last.h, price);
    last.l = Math.min(last.l, price);
  }
  return out;
}

const quotes: Record<string, Quote> = {};
for (const t of [...MAINNET, ...TOKENS]) {
  quotes[t.symbol] = { priceUsd: t.priceUsd, change24h: t.change24h, volume24hUsd: t.volumeKnown ? t.volume24hUsd : 0, volumeKnown: t.volumeKnown === true };
  if (t.priceUsd > 0) open24.set(t.symbol, t.priceUsd / (1 + t.change24h / 100));
}

let xrpUsd = 2.184;
let xrpOpen = xrpUsd / 1.012;
let xrpPro24h: number | null = null;
let quotesLive = false;
let quotedAt = 0;

function seedTape(): TapeRow[] {
  return [];
}

let snap: Snap = { version: 0, xrpUsd, quotes, tape: seedTape(), quotedAt: 0 };
const serverSnap = snap;

function publish() {
  snap = { version: snap.version + 1, xrpUsd, quotes: { ...quotes }, tape: snap.tape, quotedAt };
  for (const l of listeners) l();
}

function tick() {
  let changed = false;
  for (const t of listed()) {
    if (!t.born) continue;
    const age = Math.max(0, (Date.now() - t.born) / 3_600_000);
    if (Math.abs(age - t.ageHours) < 0.01) continue;
    t.ageHours = age;
    changed = true;
  }
  if (changed) publish();
}

const listeners = new Set<() => void>();
let timer = 0;

function subscribe(l: () => void) {
  listeners.add(l);
  if (typeof window !== "undefined" && !timer) {
    timer = window.setInterval(tick, 1500);
  }
  return () => {
    listeners.delete(l);
    if (listeners.size === 0 && timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  };
}

function getSnap() {
  return snap;
}

export const marketStore = { subscribe, getSnap };

export function useMarket() {
  return useSyncExternalStore(marketStore.subscribe, marketStore.getSnap, () => serverSnap);
}

export function applyLiveQuote(symbol: string, priceUsd: number) {
  const q = quotes[symbol];
  if (!q || !(priceUsd > 0) || !Number.isFinite(priceUsd)) return;
  q.priceUsd = priceUsd;
  const token = META.get(symbol);
  if (token) token.priceUsd = priceUsd;
  publish();
}

export function applyLiveBoard(input: { xrpUsd: number; tokens: LiveQuote[]; xrpChange24h?: number | null }) {
  if (!(input.xrpUsd > 0) || !Number.isFinite(input.xrpUsd)) return;
  if (input.xrpChange24h != null && Number.isFinite(input.xrpChange24h)) xrpPro24h = input.xrpChange24h;
  const first = !quotesLive;
  if (first) xrpOpen = input.xrpUsd;
  xrpUsd = input.xrpUsd;
  quotesLive = true;
  if (first) snap = { ...snap, tape: [] };
  for (const row of input.tokens) {
    const token = registerLiveToken({
      code: row.code,
      currency: row.currency,
      issuer: row.issuer,
      launch: false,
      quiet: true,
    });
    const pooled = Boolean(token.poolAt && Date.now() - token.poolAt < 20_000 && token.priceUsd > 0);
    if (!pooled) {
      token.priceUsd = row.priceUsd;
      token.mcapUsd = row.mcapUsd;
      token.liquidityUsd = row.liquidityUsd;
    }
    token.change24h = row.change24h;
    if (row.change1h != null) token.change1h = row.change1h;
    token.volume24hUsd = row.volumeKnown ? row.volume24hUsd : 0;
    token.volumeKnown = row.volumeKnown;
    token.holders = row.holders;
    if (row.supply > 0) token.supply = row.supply;
    if (pooled && token.supply > 0 && token.priceUsd > 0) token.mcapUsd = token.priceUsd * token.supply;
    token.verified = row.verified;
    token.major = row.major;
    if (row.ageHours >= 0) {
      token.ageHours = row.ageHours;
      if (!token.born) token.born = Date.now() - row.ageHours * 3_600_000;
    } else if (token.born) {
      token.ageHours = Math.max(0, (Date.now() - token.born) / 3_600_000);
    }
    token.live = true;
    if (row.md5) token.md5 = row.md5;
    if (!token.profileAt) {
      token.name = row.name || token.name;
      if (!token.links?.length) {
        const links = quoteLinks(row);
        if (links.length) token.links = links;
      }
    }
    if (
      !token.profileAt &&
      (!token.about || token.about.startsWith("Mainnet token") || token.about.startsWith("Just issued") || token.about.startsWith("New pool"))
    ) {
      token.about = `${token.name} on the XRP Ledger. Market cap, pool liquidity, and 24-hour volume refresh from the live market.`;
    }
    const q = quotes[token.symbol] ?? { priceUsd: token.priceUsd, change24h: token.change24h, volume24hUsd: 0, volumeKnown: false };
    if (!pooled) {
      q.priceUsd = row.priceUsd;
      q.mcapUsd = row.mcapUsd;
      q.liquidityUsd = row.liquidityUsd;
    } else {
      q.priceUsd = token.priceUsd;
      q.mcapUsd = token.mcapUsd;
      q.liquidityUsd = token.liquidityUsd;
    }
    q.change24h = row.change24h;
    if (row.change1h != null) q.change1h = row.change1h;
    q.volume24hUsd = token.volume24hUsd;
    q.volumeKnown = row.volumeKnown;
    quotes[token.symbol] = q;
    if (!open24.has(token.symbol)) open24.set(token.symbol, row.priceUsd / (1 + row.change24h / 100));
  }
  quotedAt = Date.now();
  publish();
}

export function applyLiveFigures(
  rows: {
    currency: string;
    issuer: string;
    priceXrp: number;
    liquidityXrp: number;
    supply: number;
    volumeXrp: number;
    volumePartial: boolean;
  }[],
) {
  if (!rows.length || !(xrpUsd > 0)) return;
  let changed = false;
  for (const row of rows) {
    const token = listed().find((item) => item.currency === row.currency && item.issuer === row.issuer);
    if (!token) continue;
    const q = quotes[token.symbol] ?? { priceUsd: token.priceUsd, change24h: token.change24h, volume24hUsd: token.volumeKnown ? token.volume24hUsd : 0, volumeKnown: token.volumeKnown === true };
    if (row.priceXrp > 0) {
      const priceUsd = row.priceXrp * xrpUsd;
      token.priceUsd = priceUsd;
      q.priceUsd = priceUsd;
      token.poolAt = Date.now();
    }
    if (row.supply > 0) {
      token.supply = row.supply;
    }
    if (token.supply > 0 && q.priceUsd > 0) {
      token.mcapUsd = q.priceUsd * token.supply;
      q.mcapUsd = token.mcapUsd;
    }
    if (row.liquidityXrp > 0) {
      token.liquidityUsd = row.liquidityXrp * xrpUsd;
      q.liquidityUsd = token.liquidityUsd;
    }
    token.statsAt = Date.now();
    quotes[token.symbol] = q;
    changed = true;
  }
  if (!changed) return;
  quotedAt = Date.now();
  publish();
}

export function applyPoolPrices(
  rows: { currency: string; issuer: string; priceXrp: number; liquidityXrp: number }[],
) {
  if (!rows.length || !(xrpUsd > 0)) return;
  let changed = false;
  for (const row of rows) {
    if (!(row.priceXrp > 0)) continue;
    const token = listed().find((item) => item.currency === row.currency && item.issuer === row.issuer);
    if (!token) continue;
    const priceUsd = row.priceXrp * xrpUsd;
    token.priceUsd = priceUsd;
    token.poolAt = Date.now();
    const q = quotes[token.symbol] ?? { priceUsd, change24h: token.change24h, volume24hUsd: token.volumeKnown ? token.volume24hUsd : 0, volumeKnown: token.volumeKnown === true };
    q.priceUsd = priceUsd;
    if (row.liquidityXrp > 0) {
      token.liquidityUsd = row.liquidityXrp * xrpUsd;
      q.liquidityUsd = token.liquidityUsd;
    }
    if (token.supply > 0) {
      token.mcapUsd = priceUsd * token.supply;
      q.mcapUsd = token.mcapUsd;
    }
    quotes[token.symbol] = q;
    changed = true;
  }
  if (!changed) return;
  quotedAt = Date.now();
  publish();
}

export function applyTokenProfiles(
  rows: { currency: string; issuer: string; name: string; desc: string; icon: string; banner?: string; links: TokenLink[]; verified?: boolean }[],
) {
  let changed = false;
  for (const row of rows) {
    const token = listed().find((item) => item.currency === row.currency && item.issuer === row.issuer);
    if (!token) continue;
    token.profileAt = Date.now();
    if (row.name && row.name !== token.name) {
      token.name = row.name;
      changed = true;
    }
    if (row.desc && row.desc !== token.about) {
      token.about = row.desc;
      changed = true;
    }
    if (row.icon && row.icon !== token.icon) {
      token.icon = row.icon;
      changed = true;
    }
    if (row.banner && row.banner !== token.banner) {
      token.banner = row.banner;
      changed = true;
    }
    if (row.links.length) {
      token.links = row.links;
      changed = true;
    }
    if (typeof row.verified === "boolean" && row.verified !== token.verified) {
      token.verified = row.verified;
      changed = true;
    }
  }
  if (changed) publish();
}

function quoteLinks(row: LiveQuote): TokenLink[] {
  const links: TokenLink[] = [];
  const site = httpsUrl(row.website ?? "");
  if (site) links.push({ url: site, type: "website", title: "Website" });
  const handle = (row.twitter ?? "").replace(/^@/, "").trim();
  if (handle && /^[A-Za-z0-9_]{1,30}$/.test(handle)) {
    links.push({ url: `https://x.com/${handle}`, type: "social", title: "X" });
  } else {
    const social = httpsUrl(row.twitter ?? "");
    if (social) links.push({ url: social, type: "social", title: "X" });
  }
  return links;
}

function httpsUrl(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return "";
    if (url.protocol === "http:") url.protocol = "https:";
    return url.toString();
  } catch {
    return "";
  }
}

export function getMeta(symbol: string) {
  return META.get(symbol.toUpperCase());
}

export function getCandles(symbol: string) {
  return candles.get(symbol.toUpperCase()) ?? [];
}

export function aggregate(symbol: string, tf: Tf) {
  const src = getCandles(symbol);
  const bucket = tf === "1m" || tf === "15m" ? 1 : tf === "1H" ? 4 : tf === "4H" ? 16 : 96;
  const out: Candle[] = [];
  const keep = tf === "1m" ? 48 : tf === "15m" ? 96 : tf === "1D" ? 15 : tf === "4H" ? 48 : 72;
  if (bucket === 1) return src.slice(-keep);
  const start = src.length % bucket;
  for (let i = start; i + bucket <= src.length; i += bucket) {
    const slice = src.slice(i, i + bucket);
    const first = slice[0];
    const last = slice[slice.length - 1];
    if (!first || !last) continue;
    out.push({
      t: first.t,
      o: first.o,
      h: Math.max(...slice.map((c) => c.h)),
      l: Math.min(...slice.map((c) => c.l)),
      c: last.c,
    });
  }
  return out.slice(-keep);
}

export function bookFor(symbol: string, priceXrp: number) {
  const rnd = mulberry32(hash(symbol) ^ 0x51);
  const meta = META.get(symbol);
  const young = meta?.born != null && Date.now() - meta.born < 10 * 60 * 1000;
  const asks: { price: number; size: number }[] = [];
  const bids: { price: number; size: number }[] = [];
  for (let i = 1; i <= 8; i++) {
    const step = priceXrp * (young ? 0.004 : 0.0012) * i;
    const span = young ? 180 : 4800;
    const floor = young ? 4 : 40;
    asks.push({ price: priceXrp + step, size: Math.round(floor + rnd() * span) });
    bids.push({ price: Math.max(priceXrp * 0.2, priceXrp - step), size: Math.round(floor + rnd() * span) });
  }
  asks.reverse();
  return { asks, bids };
}

export function holdersFor(token: TokenMeta) {
  const rnd = mulberry32(hash(token.symbol + "holders"));
  const rows: { address: string; pct: number; amount: number }[] = [];
  let left = 0.58;
  for (let i = 0; i < 8; i++) {
    const pct = left * (0.18 + rnd() * 0.28);
    left -= pct;
    rows.push({
      address: rAddress(hash(`${token.symbol}-h-${i}`)),
      pct,
      amount: token.supply * pct,
    });
  }
  return rows;
}

export function xrpChange(xrp: number) {
  if (xrpPro24h != null && Number.isFinite(xrpPro24h)) return xrpPro24h;
  if (!(xrpOpen > 0) || !(xrp > 0)) return 0;
  return (xrp / xrpOpen - 1) * 100;
}

export function traderByHandle(handle: string) {
  return TRADERS.find((t) => t.handle === handle.toLowerCase());
}

export function pushTape(row: TapeRow) {
  snap = { ...snap, tape: [row, ...snap.tape].slice(0, 40) };
  for (const l of listeners) l();
}

const LAUNCH_POOL: [string, string][] = [
  ["SKIFF", "Skiff"],
  ["BUOY", "Buoy"],
  ["WAKE", "Wake"],
  ["GUST", "Gust"],
  ["FOAM", "Foam"],
  ["QUAY", "Quay"],
  ["HELM", "Helm"],
  ["SPRAY", "Spray"],
  ["CLEAT", "Cleat"],
  ["GALE", "Gale"],
  ["EDDY", "Eddy"],
  ["CAY", "Cay"],
  ["REEF", "Reef"],
  ["SPARK", "Spark"],
  ["NAUT", "Naut"],
  ["GULL", "Gull"],
  ["KNOT", "Knot"],
  ["SAIL", "Sail"],
  ["FLINT", "Flint"],
  ["DOCK", "Dock"],
  ["TACK", "Tack"],
  ["SQUALL", "Squall"],
  ["LAGOON", "Lagoon"],
  ["ATOLL", "Atoll"],
  ["FJORD", "Fjord"],
  ["DELTA", "Delta"],
  ["BROOK", "Brook"],
  ["RUDDER", "Rudder"],
  ["PEARL", "Pearl"],
  ["INK", "Ink"],
  ["MIST", "Mist"],
  ["WICK", "Wick"],
  ["OXBOW", "Oxbow"],
  ["GULLY", "Gully"],
  ["LEE", "Lee"],
  ["JIBE", "Jibe"],
];

const LAUNCH_KEY = "jungle-launches";
let radarArmed = false;
let radarTimer = 0;
let radarBooted = false;
let poolCursor = 0;

function buildLaunchCandles(symbol: string, price: number, born: number) {
  const rnd = mulberry32(hash(symbol) + 91);
  const step = 60 * 1000;
  const n = 10;
  let p = price * (0.55 + rnd() * 0.2);
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const o = p;
    const c = i === n - 1 ? price : Math.max(1e-12, p * (1 + (rnd() - 0.35) * 0.08));
    out.push({
      t: born - step * (n - 1 - i),
      o,
      h: Math.max(o, c) * (1 + rnd() * 0.02),
      l: Math.min(o, c) * (1 - rnd() * 0.02),
      c,
    });
    p = c;
  }
  return out;
}

function quoteToken(t: TokenMeta, series: Candle[]) {
  META.set(t.symbol, t);
  quotes[t.symbol] = { priceUsd: t.priceUsd, change24h: t.change24h, volume24hUsd: t.volumeKnown ? t.volume24hUsd : 0, volumeKnown: t.volumeKnown === true };
  open24.set(t.symbol, t.priceUsd / (1 + t.change24h / 100));
  candles.set(t.symbol, series);
}

function persistLaunches() {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(LAUNCH_KEY, JSON.stringify(LIVE));
  } catch {
    /* the book still works for this tab */
  }
}

function adoptLaunch(token: TokenMeta, series?: Candle[]) {
  if (META.has(token.symbol)) return false;
  const born = token.born ?? Date.now();
  const next: TokenMeta = { ...token, born, ageHours: Math.max(0, (Date.now() - born) / 3_600_000) };
  LIVE.unshift(next);
  quoteToken(next, series ?? buildLaunchCandles(next.symbol, next.priceUsd, born));
  return true;
}

function restoreLaunches() {
  if (typeof sessionStorage === "undefined") return;
  try {
    const raw = sessionStorage.getItem(LAUNCH_KEY);
    if (!raw) return;
    const rows = JSON.parse(raw) as TokenMeta[];
    if (!Array.isArray(rows)) return;
    for (const row of rows.slice().reverse()) {
      if (!row || typeof row.symbol !== "string" || typeof row.born !== "number") continue;
      adoptLaunch(row);
    }
  } catch {
    /* ignore a bad cache */
  }
}

function nextLaunchName() {
  const used = new Set(listed().map((t) => t.symbol));
  for (let i = 0; i < LAUNCH_POOL.length; i++) {
    const pair = LAUNCH_POOL[(poolCursor + i) % LAUNCH_POOL.length]!;
    if (!used.has(pair[0])) {
      poolCursor = (poolCursor + i + 1) % LAUNCH_POOL.length;
      return pair;
    }
  }
  const stamp = Date.now().toString(36).slice(-4).toUpperCase();
  return [`N${stamp}`, `New ${stamp}`] as [string, string];
}

export function spawnLaunch() {
  const [symbol, name] = nextLaunchName();
  const rnd = mulberry32(hash(symbol) ^ Date.now());
  const priceUsd = 10 ** (-4 - Math.floor(rnd() * 5)) * (1 + rnd());
  const supply = Math.round(10 ** (8 + Math.floor(rnd() * 3)));
  const born = Date.now();
  const issuer = rAddress(hash(`${symbol}-issuer-${born}`));
  const rotten = rnd() < 0.35;
  const token: TokenMeta = {
    symbol,
    name,
    about: rotten
      ? "Issued while Launch watch was on. This issuer already has dead tokens on its name."
      : "Issued while Launch watch was on. The book is still a puddle — a market buy is the first clip.",
    priceUsd,
    change24h: 0,
    mcapUsd: priceUsd * supply,
    volume24hUsd: 0,
    volumeKnown: false,
    liquidityUsd: Math.round(800 + rnd() * 6000),
    holders: 1 + Math.floor(rnd() * 6),
    supply,
    wallets24: 1 + Math.floor(rnd() * 4),
    ageHours: 0,
    born,
    verified: false,
    major: false,
    issuer,
    rottenLinks: rotten
      ? [
          { code: "DUST", currency: "DUST", issuer, why: "Issued here, then the supply disappeared." },
          { code: "ASH", currency: "ASH", issuer, why: "One of several tiny tokens from this wallet." },
        ]
      : undefined,
  };
  if (!adoptLaunch(token)) return null;
  if (LIVE.length > 24) LIVE.pop();
  const row: TapeRow = {
    id: `launch-${born}`,
    symbol,
    side: "buy",
    xrp: 2 + rnd() * 12,
    tokenAmt: (2 + rnd() * 12) / Math.max(priceUsd / xrpUsd, 1e-12),
    ts: born,
    who: token.issuer,
  };
  snap = { ...snap, tape: [row, ...snap.tape].slice(0, 40) };
  persistLaunches();
  publish();
  return token;
}

function setLaunchRadar(on: boolean) {
  radarArmed = on;
  if (typeof window === "undefined") return;
  if (radarTimer) window.clearInterval(radarTimer);
  radarTimer = 0;
}

/** Restore issuers from this tab, then start or stop the live stream. Client only. */
export function bootLaunchRadar(enabled: boolean) {
  if (typeof window === "undefined") return;
  if (!radarBooted) {
    radarBooted = true;
    restoreLaunches();
    if (LIVE.length) publish();
  }
  setLaunchRadar(enabled);
}
