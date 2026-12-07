export function createRateLimiter(limit: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return function allow(key: string, now = Date.now()): boolean {
    const hits = (buckets.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
    if (hits.length >= limit) {
      buckets.set(key, hits);
      return false;
    }
    hits.push(now);
    buckets.set(key, hits);
    return true;
  };
}

export function clientIpFromHeaders(headers: { get(name: string): string | null | undefined }): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const real = headers.get("x-real-ip");
  if (real) return real.trim().slice(0, 64);
  return "unknown";
}
