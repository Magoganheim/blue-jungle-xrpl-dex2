import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { BananaMark } from "@/components/dex/banana";
import { Button } from "@/components/ui/button";
import { useDiscover } from "@/lib/discover";
import { shortAddr, tokenAge } from "@/lib/format";
import { findIssued } from "@/lib/ledger";
import { allTokens, registerLiveToken, useMarket } from "@/lib/market";

type Hit = { symbol: string; code: string; issuer: string; currency?: string };

export function AnyToken() {
  const navigate = useNavigate();
  const { hidden, launches } = useDiscover();
  const version = useMarket().version;
  const [ticker, setTicker] = useState("");
  const [issuer, setIssuer] = useState("");
  const [busy, setBusy] = useState(false);
  const [hits, setHits] = useState<Hit[]>([]);

  async function openHit(hit: Hit) {
    if (hit.currency) {
      const token = registerLiveToken({ code: hit.code, currency: hit.currency, issuer: hit.issuer, launch: false });
      await navigate({ to: "/token/$symbol", params: { symbol: token.symbol } });
      return;
    }
    await navigate({ to: "/token/$symbol", params: { symbol: hit.symbol } });
  }

  async function search() {
    const query = ticker.trim();
    const who = issuer.trim();
    if (!query && !who) return;
    setBusy(true);
    try {
      const q = query.toLowerCase();
      const local = allTokens().filter((token) => {
        if (!token.issuer) return false;
        if (who && token.issuer !== who) return false;
        if (!q) return true;
        const symbol = token.symbol.toLowerCase();
        const name = token.name.toLowerCase();
        return symbol === q || name === q || symbol.startsWith(q);
      });
      const exact = local.filter((token) => !q || token.symbol.toLowerCase() === q || token.name.toLowerCase() === q);
      const shown = (exact.length ? exact : local).slice(0, 8);
      if (shown.length) {
        setHits(shown.map((token) => ({ symbol: token.symbol, code: token.symbol, issuer: token.issuer })));
        return;
      }
      if (!who) {
        setHits([]);
        toast.error("No board token uses that ticker. Add the issuer address.");
        return;
      }
      const res = await findIssued({ data: { ticker: query, issuer: who } });
      if (!res.ok) {
        setHits([]);
        toast.error(res.reason);
        return;
      }
      const next = res.tokens.map((token) => ({
        symbol: token.code,
        code: token.code,
        issuer: token.issuer,
        currency: token.currency,
      }));
      setHits(next);
      if (next.length === 1 && next[0].currency) {
        const token = registerLiveToken({ code: next[0].code, currency: next[0].currency, issuer: next[0].issuer, launch: false });
        if (res.tokens[0]?.warning) toast.error(res.tokens[0].warning);
        await navigate({ to: "/token/$symbol", params: { symbol: token.symbol } });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That token cannot be opened.");
    } finally {
      setBusy(false);
    }
  }

  void version;

  return (
    <section className="mt-4 border border-line bg-paper p-3 sm:p-4">
      <h2 className="text-sm font-semibold">Search a ticker or CA</h2>
      <p className="mt-1 text-xs text-mist">
        Ticker, issuer, or both.
        {hidden > 0 ? ` ${hidden} hidden.` : ""} {launches > 0 ? ` ${launches} new launch${launches === 1 ? "" : "es"}.` : ""}
      </p>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-[8rem_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          void search();
        }}
      >
        <input
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          placeholder="ticker"
          aria-label="ticker"
          className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
        />
        <input
          value={issuer}
          onChange={(e) => setIssuer(e.target.value.trim())}
          placeholder="Issuer Address"
          aria-label="Issuer Address"
          className="num h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
        />
        <Button type="submit" disabled={busy || (!ticker.trim() && !issuer.trim())}>
          {busy ? "Searching…" : "Search"}
        </Button>
      </form>
      {hits.length > 0 ? (
        <ul className="mt-3 divide-y divide-line border-t border-line">
          {hits.map((hit) => (
            <li key={`${hit.symbol}:${hit.issuer}`}>
              <button type="button" onClick={() => void openHit(hit)} className="flex w-full items-center gap-2 py-2 text-left text-sm">
                <BananaMark issuer={hit.issuer} />
                <span className="font-semibold">{hit.symbol}</span>
                <TokenAge symbol={hit.symbol} issuer={hit.issuer} />
                <span className="num truncate text-xs text-mist">{shortAddr(hit.issuer)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <FreshLaunches />
    </section>
  );
}

function TokenAge({ symbol, issuer }: { symbol: string; issuer: string }) {
  const version = useMarket().version;
  void version;
  const token = allTokens().find((item) => item.symbol === symbol && item.issuer === issuer);
  const age = token ? tokenAge(token) : "";
  if (!age) return null;
  return <span className="text-2xs font-medium text-mist">{age}</span>;
}

function FreshLaunches() {
  const version = useMarket().version;
  const rows = allTokens()
    .filter((token) => token.live && token.born != null && Date.now() - token.born < 24 * 60 * 60 * 1000)
    .sort((a, b) => (b.born ?? 0) - (a.born ?? 0))
    .slice(0, 8);
  void version;
  if (!rows.length) {
    return <p className="mt-3 text-xs text-mist">Watching the ledger. A new token from the last 24 hours shows up here as soon as it is issued.</p>;
  }
  return (
    <ul className="mt-3 divide-y divide-line border-t border-line">
      {rows.map((token) => (
        <li key={token.symbol}>
          <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="flex items-center gap-2 py-2 text-sm">
            <BananaMark issuer={token.issuer} />
            <span className="font-semibold">{token.symbol}</span>
            {tokenAge(token) ? <span className="text-2xs font-medium text-mist">{tokenAge(token)}</span> : null}
            <span className="num truncate text-xs text-mist">{shortAddr(token.issuer)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}