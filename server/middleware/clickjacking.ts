import { setResponseHeaders } from "h3";
import { CLICKJACKING_HEADERS } from "../clickjacking-policy.mjs";

function stamp(headers: Headers): void {
  for (const [name, value] of Object.entries(CLICKJACKING_HEADERS)) {
    headers.set(name, value);
  }
}

/**
 * Sets clickjacking headers on every response. Stamping `event.res` covers
 * successful responses h3 merges automatically; copying onto a returned
 * `Response` also covers error statuses, which skip that merge.
 */
export default async function clickjackingMiddleware(
  event: Parameters<typeof setResponseHeaders>[0],
  next: () => Promise<unknown>,
): Promise<unknown> {
  setResponseHeaders(event, CLICKJACKING_HEADERS);
  const result = await next();
  if (!(result instanceof Response)) return result;
  try {
    stamp(result.headers);
    return result;
  } catch {
    const headers = new Headers(result.headers);
    stamp(headers);
    return new Response(result.body, {
      status: result.status,
      statusText: result.statusText,
      headers,
    });
  }
}
