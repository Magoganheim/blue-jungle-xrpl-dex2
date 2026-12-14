import { createFileRoute } from "@tanstack/react-router";

const NAME = /^[a-z0-9-]+\.webp$/i;
const cache = new Map<string, { at: number; type: string; bytes: Uint8Array | null }>();

export const Route = createFileRoute("/cafe-img")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const name = new URL(request.url).searchParams.get("id")?.trim() ?? "";
        if (!NAME.test(name)) return new Response(null, { status: 404 });
        const image = await load(name);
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

async function load(name: string) {
  const hit = cache.get(name);
  if (hit && Date.now() - hit.at < (hit.bytes ? 7_200_000 : 45_000)) return hit.bytes ? { type: hit.type, bytes: hit.bytes } : null;
  try {
    const res = await fetch(`https://cdn.xrp.cafe/${name}`, {
      headers: { accept: "image/webp,image/*", referer: "https://xrp.cafe/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      cache.set(name, { at: Date.now(), type: "", bytes: null });
      return null;
    }
    const type = (res.headers.get("content-type") ?? "image/webp").split(";")[0]?.trim().toLowerCase() ?? "";
    if (!type.startsWith("image/")) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 32 || bytes.byteLength > 2_000_000) return null;
    cache.set(name, { at: Date.now(), type, bytes });
    return { type, bytes };
  } catch {
    return null;
  }
}
