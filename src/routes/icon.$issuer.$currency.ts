import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

const OK = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const HEX = /^[A-F0-9]{40}$/;
const HOSTS = new Set(["xrpl.to", "api.xrpl.to"]);
const cache = new Map<string, { at: number; type: string; bytes: Uint8Array | null }>();

export const Route = createFileRoute("/icon/$issuer/$currency")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const issuer = params.issuer.trim();
        const currency = params.currency.trim().toUpperCase();
        if (!OK.test(issuer) || !HEX.test(currency)) return new Response(null, { status: 404 });
        const image = await loadIcon(issuer, currency);
        if (!image) return new Response(null, { status: 404 });
        const copy = new ArrayBuffer(image.bytes.byteLength);
        new Uint8Array(copy).set(image.bytes);
        return new Response(copy, {
          headers: {
            "content-type": image.type,
            "cache-control": "public, max-age=7200",
          },
        });
      },
    },
  },
});

async function loadIcon(issuer: string, currency: string) {
  const key = `${issuer}:${currency}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < (hit.bytes ? 7_200_000 : 45_000)) return hit.bytes ? { type: hit.type, bytes: hit.bytes } : null;
  const md5 = createHash("md5").update(`${issuer}_${currency}`).digest("hex");
  const image = await xrplIcon(md5);
  if (image === "later") return null;
  if (image) {
    cache.set(key, { at: Date.now(), type: image.type, bytes: image.bytes });
    return image;
  }
  cache.set(key, { at: Date.now(), type: "", bytes: null });
  return null;
}

async function xrplIcon(md5: string) {
  const headers: Record<string, string> = {
    accept: "image/webp,image/png,image/jpeg,image/*",
    referer: "https://xrpl.to/",
    "user-agent": "XRPLJungleDex/1.0",
  };
  const key = process.env.XRPL_TO_API_KEY?.trim();
  if (key) {
    const official = await pullImage(`https://api.xrpl.to/v1/thumb/${md5}?w=64`, { ...headers, "X-Api-Key": key });
    if (official && official !== "later") return official;
  }
  return pullImage(`https://xrpl.to/api/proxy/api/thumb/${md5}?w=64`, headers);
}

async function pullImage(url: string, headers: Record<string, string>) {
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8_000), redirect: "follow" });
    let host = "";
    try {
      host = new URL(res.url).hostname;
    } catch {
      return null;
    }
    if (!HOSTS.has(host)) return null;
    if (res.status === 429 || res.status === 503) return "later" as const;
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!type.startsWith("image/") || type === "image/svg+xml") return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 32 || bytes.byteLength > 1_500_000) return null;
    return { type, bytes };
  } catch {
    return null;
  }
}
