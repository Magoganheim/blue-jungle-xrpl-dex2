import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createLogoLoader, firstLedgerIconUrl, initialsSvg } from "./logo.server.ts";

const MD5 = "6121b309116937a9aa56c4828a6e02c9";
const ISSUER = "r4RyVdi2HTRM255khUszqnCNDA7CpfpexV";
const CURRENCY = "424C554500000000000000000000000000000000";
const ICON = "https://token-cdn.firstledger.net/t/384cb49f0d63bd55ea6a927ea42bd1c8763bb0f0.webp";

function bytes(size: number, fill = 7): ArrayBuffer {
  const body = new Uint8Array(size);
  body.fill(fill);
  return body.buffer;
}

function image(size: number, type = "image/png"): Response {
  return new Response(bytes(size), { status: 200, headers: { "content-type": type } });
}

describe("firstLedgerIconUrl", () => {
  it("keeps only an https image on the First Ledger CDN", () => {
    assert.equal(firstLedgerIconUrl({ image_ref: ICON, price_xrp: 99 }), ICON);
    assert.equal(firstLedgerIconUrl({ image_ref: "http://token-cdn.firstledger.net/t/a.webp" }), null);
    assert.equal(firstLedgerIconUrl({ image_ref: "https://evil.example/t/a.webp" }), null);
    assert.equal(firstLedgerIconUrl({ volume_24h: 300_000_000_000 }), null);
  });
});

describe("logo fallback order", () => {
  it("serves xrpl.to and does not ask First Ledger", async () => {
    const calls: string[] = [];
    const load = createLogoLoader(async (url) => {
      calls.push(String(url));
      return image(200);
    });
    const response = await load({ md5: MD5, ticker: "BLUE", issuer: ISSUER, currency: CURRENCY });
    assert.equal(response.headers.get("content-type"), "image/png");
    assert.equal((await response.arrayBuffer()).byteLength, 200);
    assert.deepEqual(calls, [`https://s1.xrpl.to/token/${MD5}`]);
  });

  it("uses First Ledger when xrpl.to has no real image", async () => {
    const calls: string[] = [];
    const load = createLogoLoader(async (url) => {
      const href = String(url);
      calls.push(href);
      if (href.includes("s1.xrpl.to")) return image(10);
      if (href.includes("api.firstledger.net")) {
        return new Response(JSON.stringify({ image_ref: ICON, volume_24h: 1e12 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (href === ICON) return image(180, "image/webp");
      return new Response("no", { status: 404 });
    });
    const response = await load({ md5: MD5, ticker: "BLUE", issuer: ISSUER, currency: CURRENCY });
    assert.equal(response.headers.get("content-type"), "image/webp");
    assert.equal((await response.arrayBuffer()).byteLength, 180);
    assert.deepEqual(calls, [`https://s1.xrpl.to/token/${MD5}`, "https://api.firstledger.net/api/token", ICON]);
    const again = await load({ md5: MD5, ticker: "BLUE", issuer: ISSUER, currency: CURRENCY });
    assert.equal(again.headers.get("content-type"), "image/webp");
    assert.equal(calls.length, 3);
  });

  it("falls back to initials when both sources fail", async () => {
    const load = createLogoLoader(async () => new Response("<html>challenge</html>", { status: 403, headers: { "content-type": "text/html" } }));
    const response = await load({ md5: MD5, ticker: "BLUE", issuer: ISSUER, currency: CURRENCY });
    assert.match(response.headers.get("content-type") ?? "", /image\/svg\+xml/);
    assert.equal(await response.text(), initialsSvg("BLUE"));
  });
});
