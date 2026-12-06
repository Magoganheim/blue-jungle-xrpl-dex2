/**
 * Clickjacking protection for the trade screen.
 *
 * Modern browsers enforce `frame-ancestors`. `X-Frame-Options: DENY` covers
 * older browsers that ignore that directive. Only the app itself, the Grok
 * preview, and Joey Wallet may frame the page. A hidden frame on any other
 * site cannot capture a signature. This header does not set `script-src` /
 * `default-src`, so it does not block https://grok.com.
 */

const PLATFORM_ANCESTORS = [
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

const DEV_ONLY_ANCESTORS = [
  "http://localhost:*",
  "https://localhost:*",
  "http://127.0.0.1:*",
  "https://127.0.0.1:*",
];

/**
 * @param {string[]} ancestors
 * @returns {string}
 */
export function frameAncestorsDirective(ancestors) {
  return `frame-ancestors ${ancestors.join(" ")}`;
}

/**
 * @param {string[]} ancestors
 * @returns {{ "X-Frame-Options": string, "Content-Security-Policy": string }}
 */
function headersFor(ancestors) {
  return {
    "X-Frame-Options": "DENY",
    "Content-Security-Policy": frameAncestorsDirective(ancestors),
  };
}

/** Deployed app: Grok preview and Joey Wallet only. */
export const CLICKJACKING_HEADERS = headersFor(PLATFORM_ANCESTORS);

/** Dev server: also allow local preview tooling. */
export const CLICKJACKING_HEADERS_DEV = headersFor([
  ...PLATFORM_ANCESTORS,
  ...DEV_ONLY_ANCESTORS,
]);
