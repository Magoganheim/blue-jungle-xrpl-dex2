import { matchesQuery } from "./search.ts";
import type { FilterId, MarketToken, MarketsPayload, TokenDetail, TokenPayload } from "./types.ts";
import { mapTokenDetail, mapTokenList } from "./xrplto-map.ts";

const LIST_TTL_MS = 3 * 60 * 1000;
const DETAIL_TTL_MS = 30 * 1000;
const BASE = "https://api.xrpl.to/v1";

const SORTS: Record<FilterId, { sort: string; order: "asc" | "desc" }> = {
  trending: { sort: "trendingScore", order: "desc" },
  new: { sort: "dateon", order: "desc" },
  majors: { sort: "marketcap", order: "desc" },
  verified: { sort: "marketcap", order: "desc" },
  mainnet: { sort: "marketcap", order: "desc" },
  pools: { sort: "tvl", order: "desc" },
  all: { sort: "marketcap", order: "desc" },
};

type ListEntry = { at: number; tokens: MarketToken[] };
type DetailEntry = { at: number; token: TokenDetail };

const listCache = new Map<string, ListEntry>();
const detailCache = new Map<string, DetailEntry>();
const recentFetches: number[] = [];
let chain: Promise<unknown> = Promise.resolve();

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function takeSlot(): Promise<void> {
  for (;;) {
    const now = Date.now();
    while (recentFetches.length > 0 && now - recentFetches[0]! > 60_000) recentFetches.shift();
    if (recentFetches.length < 4) {
      recentFetches.push(now);
      return;
    }
    await delay(60_000 - (now - recentFetches[0]!) + 40);
  }
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function xrplTo(path: string): Promise<unknown> {
  return enqueue(async () => {
    await takeSlot();
    const headers: Record<string, string> = {
      accept: "application/json",
      "user-agent": "XRPLJungleDex/1.0",
    };
    const key = process.env.XRPL_TO_API_KEY;
    if (key) headers["X-Api-Key"] = key;
    const response = await fetch(`${BASE}${path}`, { headers });
    if (!response.ok) throw new Error(`xrpl.to ${response.status}`);
    return response.json();
  });
}

async function fetchTokens(
  sort: string,
  offset: number,
  order: string,
  filter?: string,
): Promise<MarketToken[]> {
  const params = new URLSearchParams({
    limit: "100",
    offset: String(offset),
    sort,
    order,
  });
  if (filter) params.set("filter", filter);
  const body = (await xrplTo(`/tokens?${params.toString()}`)) as { tokens?: unknown };
  return mapTokenList(body.tokens);
}

async function cachedList(
  sort: string,
  offset: number,
  order: string,
  filter?: string,
): Promise<{ tokens: MarketToken[]; stale: boolean; fetchedAt: number }> {
  const key = `${sort}:${order}:${offset}:${filter ?? ""}`;
  const hit = listCache.get(key);
  if (hit && Date.now() - hit.at < LIST_TTL_MS) {
    return { tokens: hit.tokens, stale: false, fetchedAt: hit.at };
  }
  try {
    const tokens = await fetchTokens(sort, offset, order, filter);
    const entry = { at: Date.now(), tokens };
    listCache.set(key, entry);
    return { tokens, stale: false, fetchedAt: entry.at };
  } catch (error) {
    console.error("xrpl.to list", error instanceof Error ? error.message : "error");
    if (hit) return { tokens: hit.tokens, stale: true, fetchedAt: hit.at };
    throw error;
  }
}

function applyFilter(tokens: MarketToken[], filter: FilterId): MarketToken[] {
  if (filter === "majors") return tokens.slice(0, 25);
  if (filter === "verified") return tokens.filter((token) => token.verified);
  if (filter === "pools") return tokens.filter((token) => token.hasPool);
  return tokens;
}

const empty = (error: boolean): MarketsPayload => ({
  tokens: [],
  launch: [],
  stale: false,
  error,
  fetchedAt: 0,
});

export async function loadMarkets(input: { filter: FilterId; offset: number }): Promise<MarketsPayload> {
  try {
    const spec = SORTS[input.filter];
    const offset = input.filter === "majors" ? 0 : input.offset;
    const page = await cachedList(spec.sort, offset, spec.order);
    let launch: MarketToken[] = [];
    if (offset === 0) {
      try {
        const newest = await cachedList("dateon", 0, "desc");
        launch = newest.tokens.slice(0, 12);
      } catch {
        launch = [];
      }
    }
    return {
      tokens: applyFilter(page.tokens, input.filter),
      launch,
      stale: page.stale,
      error: false,
      fetchedAt: page.fetchedAt,
    };
  } catch {
    return empty(true);
  }
}

export async function searchTokenMarkets(query: string): Promise<MarketsPayload> {
  const q = query.trim().slice(0, 80);
  if (q.length < 2) return empty(false);
  try {
    const page = await cachedList("marketcap", 0, "desc", q);
    return {
      tokens: page.tokens.filter((token) => matchesQuery(token, q)),
      launch: [],
      stale: page.stale,
      error: false,
      fetchedAt: page.fetchedAt,
    };
  } catch {
    return empty(true);
  }
}

async function fetchDetail(md5: string): Promise<TokenDetail | null> {
  const body = (await xrplTo(`/token/${md5}?desc=yes`)) as { token?: unknown };
  if (!body.token) return null;
  return mapTokenDetail(body.token);
}

export async function loadToken(md5: string): Promise<TokenPayload> {
  const key = md5.toLowerCase();
  if (!/^[a-f0-9]{32}$/.test(key)) return { token: null, error: false };
  const hit = detailCache.get(key);
  if (hit && Date.now() - hit.at < DETAIL_TTL_MS) return { token: hit.token, error: false };
  try {
    const token = await fetchDetail(key);
    if (token) detailCache.set(key, { at: Date.now(), token });
    if (!token && hit) return { token: hit.token, error: false };
    return { token, error: false };
  } catch (error) {
    console.error("xrpl.to detail", error instanceof Error ? error.message : "error");
    if (hit) return { token: hit.token, error: false };
    return { token: null, error: true };
  }
}
