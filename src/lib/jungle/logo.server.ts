const TTL_MS = 10 * 60 * 1000;
const cache = new Map<string, { at: number; body: ArrayBuffer; type: string }>();
let hostDeadUntil = 0;

function initials(ticker: string): string {
  const clean = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase();
  return clean || "JX";
}

function svgResponse(ticker: string): Response {
  const text = initials(ticker);
  const body = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${text}"><rect width="64" height="64" rx="32" fill="#212c26"/><text x="32" y="40" text-anchor="middle" font-family="sans-serif" font-size="22" fill="#e0a45a">${text}</text></svg>`;
  return new Response(body, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=300",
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

/** Fetch https://s1.xrpl.to/token/{md5}. A miss becomes an initials mark, still HTTP 200. */
export async function tokenLogoResponse(md5: string, ticker: string): Promise<Response> {
  if (!/^[a-f0-9]{32}$/i.test(md5)) return svgResponse(ticker);
  const key = md5.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return imageResponse(hit.body, hit.type);
  if (Date.now() < hostDeadUntil) return svgResponse(ticker);
  try {
    const response = await fetch(`https://s1.xrpl.to/token/${key}`, {
      headers: { accept: "image/*", "user-agent": "XRPLJungleDex/1.0" },
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !type.startsWith("image/")) return svgResponse(ticker);
    const body = await response.arrayBuffer();
    if (body.byteLength < 32 || body.byteLength > 1_500_000) return svgResponse(ticker);
    cache.set(key, { at: Date.now(), body, type });
    return imageResponse(body, type);
  } catch {
    hostDeadUntil = Date.now() + 60_000;
    return svgResponse(ticker);
  }
}
