export type SearchableToken = {
  ticker: string;
  name: string;
  issuer: string;
  currency: string;
};

/** Ticker, issuer, or both (`TICKER.rAddress` / `TICKER rAddress`). */
export function matchesQuery(token: SearchableToken, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const ticker = token.ticker.toLowerCase();
  const name = token.name.toLowerCase();
  const issuer = token.issuer.toLowerCase();
  const currency = token.currency.toLowerCase();
  const parts = q.split(/[\s.]+/).filter(Boolean);
  if (parts.length >= 2) {
    const head = parts[0] ?? "";
    const tail = parts[parts.length - 1] ?? "";
    const tickerHit = ticker.includes(head) || name.includes(head) || currency.includes(head);
    const issuerHit = issuer.startsWith(tail) || issuer.includes(tail);
    return tickerHit && issuerHit;
  }
  return ticker.includes(q) || name.includes(q) || issuer.includes(q) || currency.includes(q);
}
