const IMAGE_TTL_MS = 10 * 60 * 1000;
const MISS_TTL_MS = 60 * 1000;
const MIN_IMAGE_BYTES = 64;
const MAX_IMAGE_BYTES = 1_500_000;
const XRPL_TO_LOGO = "https://s1.xrpl.to/token";
const FIRST_LEDGER_API = "https://api.firstledger.net/api/token";
const FIRST_LEDGER_CDN = "token-cdn.firstledger.net";

const ISSUER = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const CURRENCY = /^[A-Z0-9]{3}$|^[0-9A-F]{40}$/;

export type LogoQuery = {
  md5: string;
  ticker: string;
  issuer?: string;
  currency?: string;
};

type CacheEntry =
  | { at: number; kind: "image"; body: ArrayBuffer; type: string }
  | { at: number; kind: "miss" };

function initials(ticker: string): string {
  const clean = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  return clean || "JX";
}

export function initialsSvg(ticker: string): string {
  const text = initials(ticker);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${text}"><rect width="64" height="64" rx="32" fill="#212c26"/><text x="32" y="40" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#e0a45a">${text}</text></svg>`;
}

function svgResponse(ticker: string): Response {
  return new Response(initialsSvg(ticker), {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
}

function imageResponse(body: ArrayBuffer, type: string): Response {
  return new Response(body, {
    headers: {
      "content-type": type,
      "cache-control": "public, max-age=600",
    },
  });
}

/** Only the First Ledger image CDN. The token API returns prices too; those are ignored. */
export function firstLedgerIconUrl(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const ref = (payload as { image_ref?: unknown }).image_ref;
  if (typeof ref !== "string") return null;
  let url: URL;
  try {
    url = new URL(ref);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== FIRST_LEDGER_CDN) return null;
  return url.toString();
}

async function readImage(response: Response): Promise<{ body: ArrayBuffer; type: string } | null> {
  const type = (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!response.ok || !type.startsWith("image/") || type === "image/svg+xml") return null;
  const body = await response.arrayBuffer();
  if (body.byteLength < MIN_IMAGE_BYTES || body.byteLength > MAX_IMAGE_BYTES) return null;
  return { body, type };
}

async function fetchImage(fetchImpl: LogoFetcher, url: string): Promise<{ body: ArrayBuffer; type: string } | null> {
  try {
    const response = await fetchImpl(url, {
      headers: {
        accept: "image/webp,image/png,image/jpeg,image/*",
        "user-agent": "XRPLJungleDex/1.0",
        referer: "https://firstledger.net/",
      },
    });
    return await readImage(response);
  } catch {
    return null;
  }
}

async function firstLedgerImage(
  fetchImpl: LogoFetcher,
  issuer: string,
  currency: string,
): Promise<{ body: ArrayBuffer; type: string } | null> {
  const code = currency.trim().toUpperCase();
  if (!ISSUER.test(issuer) || !CURRENCY.test(code)) return null;
  try {
    const response = await fetchImpl(FIRST_LEDGER_API, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "user-agent": "XRPLJungleDex/1.0",
      },
      body: JSON.stringify({ issuer, currency: code }),
    });
    if (!response.ok) return null;
    const icon = firstLedgerIconUrl(await response.json());
    if (!icon) return null;
    return await fetchImage(fetchImpl, icon);
  } catch {
    return null;
  }
}

export type LogoFetcher = (url: string, init?: RequestInit) => Promise<Response>;

export function createLogoLoader(fetchImpl: LogoFetcher = (url, init) => fetch(url, init)) {
  const cache = new Map<string, CacheEntry>();

  return async function loadLogo(query: LogoQuery): Promise<Response> {
    const md5 = query.md5.toLowerCase();
    const ticker = query.ticker;
    if (!/^[a-f0-9]{32}$/.test(md5)) return svgResponse(ticker);
    const now = Date.now();
    const hit = cache.get(md5);
    if (hit?.kind === "image" && now - hit.at < IMAGE_TTL_MS) return imageResponse(hit.body, hit.type);
    if (hit?.kind === "miss" && now - hit.at < MISS_TTL_MS) return svgResponse(ticker);

    const fromXrpl = await fetchImage(fetchImpl, `${XRPL_TO_LOGO}/${md5}`);
    const image =
      fromXrpl ??
      (await firstLedgerImage(fetchImpl, query.issuer ?? "", query.currency ?? ""));
    if (!image) {
      cache.set(md5, { at: now, kind: "miss" });
      return svgResponse(ticker);
    }
    cache.set(md5, { at: now, kind: "image", body: image.body, type: image.type });
    return imageResponse(image.body, image.type);
  };
}

const loadLogo = createLogoLoader();

export function tokenLogoResponse(query: LogoQuery): Promise<Response> {
  return loadLogo(query);
}
