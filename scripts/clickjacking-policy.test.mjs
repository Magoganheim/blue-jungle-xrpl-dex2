import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { CLICKJACKING_HEADERS, CLICKJACKING_HEADERS_DEV } from "../server/clickjacking-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const REQUIRED_ANCESTORS = [
  "'self'",
  "https://grok.com",
  "https://*.grok.com",
  "https://grok-sandbox.com",
  "https://*.grok-sandbox.com",
  "https://preview.grok.genai.mil",
  "https://preview.grok.mil",
  "https://preview.grokgsac.com",
  "https://joeywallet.xyz",
  "https://*.joeywallet.xyz",
];

test("production policy blocks arbitrary framing and still allows Grok and Joey", () => {
  const csp = CLICKJACKING_HEADERS["Content-Security-Policy"];
  assert.equal(CLICKJACKING_HEADERS["X-Frame-Options"], "DENY");
  assert.match(csp, /^frame-ancestors /);
  for (const ancestor of REQUIRED_ANCESTORS) {
    assert.ok(csp.includes(ancestor), `missing allowlist entry ${ancestor}`);
  }
  assert.equal(
    csp,
    `frame-ancestors ${REQUIRED_ANCESTORS.join(" ")}`,
    "production allowlist must be exactly the platform and Joey Wallet hosts",
  );
  assert.doesNotMatch(csp, /localhost/);
  assert.doesNotMatch(csp, /https: \*|http: \*/);
  assert.doesNotMatch(csp, /default-src|script-src|style-src/);
});

test("dev policy additionally allows local preview hosts", () => {
  const csp = CLICKJACKING_HEADERS_DEV["Content-Security-Policy"];
  assert.match(csp, /http:\/\/localhost:\*/);
  assert.match(csp, /http:\/\/127\.0\.0\.1:\*/);
  assert.match(csp, /https:\/\/grok\.com/);
});

test("vercel.json headers match the production policy", () => {
  const vercel = JSON.parse(readFileSync(join(root, "vercel.json"), "utf8"));
  assert.equal(vercel.headers?.length, 1);
  assert.equal(vercel.headers[0].source, "/(.*)");
  const headers = vercel.headers[0].headers ?? [];
  const byKey = Object.fromEntries(headers.map((h) => [h.key, h.value]));
  assert.equal(byKey["X-Frame-Options"], CLICKJACKING_HEADERS["X-Frame-Options"]);
  assert.equal(byKey["Content-Security-Policy"], CLICKJACKING_HEADERS["Content-Security-Policy"]);
  assert.doesNotMatch(byKey["Content-Security-Policy"], /default-src|script-src|style-src/);
});

test("nitro middleware and the dev server both register the policy", () => {
  const middleware = readFileSync(join(root, "server/middleware/clickjacking.ts"), "utf8");
  assert.match(middleware, /from ["']\.\.\/clickjacking-policy\.mjs["']/);
  assert.match(middleware, /CLICKJACKING_HEADERS\b/);
  assert.doesNotMatch(middleware, /CLICKJACKING_HEADERS_DEV/);
  assert.match(middleware, /export default async function clickjackingMiddleware/);
  assert.match(middleware, /setResponseHeaders\(event, CLICKJACKING_HEADERS\)/);

  const viteConfig = readFileSync(join(root, "vite.config.ts"), "utf8");
  assert.match(viteConfig, /CLICKJACKING_HEADERS_DEV/);
  assert.match(viteConfig, /clickjackingDevPlugin\(\)/);
  assert.match(viteConfig, /serverDir:\s*"\.\/server"/);
});
