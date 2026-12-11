import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getMarkets, searchMarkets } from "@/lib/jungle/desk";
import { changeTone, formatAge, formatLaunchDate, formatPct, formatXrp, shortAddress } from "@/lib/jungle/format";
import { matchesQuery } from "@/lib/jungle/search";
import { FILTERS, type FilterId, type MarketToken, type MarketsPayload } from "@/lib/jungle/types";
import { useDeskSearch } from "@/lib/jungle/wallet-store";
import { TokenLogo } from "./token-logo";
import { useNow } from "./use-now";

const LABELS: Record<FilterId, string> = {
  trending: "Trending",
  new: "New",
  majors: "Majors",
  verified: "Verified",
  mainnet: "Mainnet",
  pools: "Pools",
  all: "All",
};

function Metric({ label, value, prominent = false }: { label: string; value: string; prominent?: boolean }) {
  return (
    <div>
      <div className="text-xs tracking-wide text-muted uppercase">{label}</div>
      <div className={prominent ? "text-lg font-medium text-brass tabular-nums" : "text-sm tabular-nums"}>
        {value}
      </div>
    </div>
  );
}

function TokenIdentity({ token, now }: { token: MarketToken; now: number }) {
  const age = formatAge(token.issuedAt, now);
  const launched = formatLaunchDate(token.issuedAt);
  const label = launched ? `${token.name}, ${age}. ${launched}` : `${token.name}, ${age}`;
  return (
    <span className="flex min-w-0 items-center gap-3">
      <TokenLogo md5={token.md5} ticker={token.ticker} issuer={token.issuer} currency={token.currency} />
      <span className="min-w-0">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{token.name}</span>
          <span
            className="shrink-0 rounded-full border border-accent/40 bg-raised px-2 py-0.5 text-xs text-accent"
            title={launched ?? undefined}
            aria-label={label}
          >
            {age}
          </span>
        </span>
        <span className="block truncate text-sm text-muted">
          {token.ticker}
          <span className="px-1">·</span>
          {shortAddress(token.issuer)}
          {token.verified ? <span className="text-brass"> · Verified</span> : null}
          {token.hasPool ? <span> · Pool</span> : null}
        </span>
      </span>
    </span>
  );
}

export function MarketBoard({ initial }: { initial: MarketsPayload }) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [more, setMore] = useState<MarketToken[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const q = useDeskSearch((state) => state.q);
  const now = useNow();
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(q.trim()), 400);
    return () => window.clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    setMore([]);
  }, [filter]);

  const board = useQuery({
    queryKey: ["markets", filter],
    queryFn: () => getMarkets({ data: { filter, offset: 0 } }),
    initialData: filter === "all" ? initial : undefined,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const search = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchMarkets({ data: { q: debounced } }),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const base = useMemo(() => board.data?.tokens ?? [], [board.data?.tokens]);
  const local = useMemo(() => base.filter((token) => matchesQuery(token, q)), [base, q]);
  const searching = debounced.length >= 2;
  const remote = search.isSuccess ? search.data.tokens : [];
  const tokens =
    searching && remote.length > 0 ? remote : q.trim() ? local : [...base, ...more];
  const launch = searching || q.trim() ? [] : (board.data?.launch ?? []);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const offset = base.length + more.length;
      const next = await getMarkets({ data: { filter, offset } });
      setMore((prev) => {
        const seen = new Set([...base, ...prev].map((token) => token.md5));
        return [...prev, ...next.tokens.filter((token) => !seen.has(token.md5))];
      });
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl leading-none sm:text-5xl">Markets</h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">
            XRPL mainnet only. Market cap, in XRP, leads every row. Nothing here is a test coin or a paper market.
          </p>
        </div>
      </div>
      <div className="mt-4 flex w-full min-w-0 gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Market filters">
        {FILTERS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={filter === id}
            onClick={() => setFilter(id)}
            className={`min-h-11 shrink-0 rounded-desk px-3 text-sm ${filter === id ? "bg-brass text-bg" : "bg-raised text-muted"}`}
          >
            {LABELS[id]}
          </button>
        ))}
      </div>
      {launch.length > 0 ? (
        <section className="mt-4" aria-label="Launch watch">
          <h2 className="text-sm text-muted">Launch watch</h2>
          <ul className="mt-2 flex w-full min-w-0 gap-2 overflow-x-auto pb-1">
            {launch.map((token) => (
              <li key={token.md5}>
                <Link
                  to="/token/$md5"
                  params={{ md5: token.md5 }}
                  className="flex min-h-11 min-w-44 items-center gap-2 rounded-desk border border-border bg-surface px-3 py-2"
                >
                  <TokenLogo md5={token.md5} ticker={token.ticker} issuer={token.issuer} currency={token.currency} size="sm" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium">{token.ticker}</span>
                      <span
                        className="shrink-0 text-xs text-muted"
                        title={formatLaunchDate(token.issuedAt) ?? undefined}
                        aria-label={
                          formatLaunchDate(token.issuedAt)
                            ? `${formatAge(token.issuedAt, now)}. ${formatLaunchDate(token.issuedAt)}`
                            : formatAge(token.issuedAt, now)
                        }
                      >
                        {formatAge(token.issuedAt, now)}
                      </span>
                    </span>
                    <span className="block truncate text-sm text-brass tabular-nums">
                      {formatXrp(token.marketcapXrp)} XRP
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {board.data?.stale ? <p className="mt-3 text-sm text-brass">Showing the last saved board.</p> : null}
      {board.data?.error || (searching && search.isError) ? (
        <p className="mt-4 text-sm text-clay">Market data is temporarily unavailable.</p>
      ) : null}
      {board.isLoading ? <p className="mt-6 text-sm text-muted">Loading live markets…</p> : null}
      {!board.isLoading && tokens.length === 0 && !board.data?.error ? (
        <p className="mt-6 text-sm text-muted">No live mainnet tokens match this view.</p>
      ) : null}
      <div className="mt-4 hidden md:block">
        <table className="w-full border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-xs tracking-wide text-muted uppercase">
              <th className="px-3 font-medium">Token</th>
              <th className="px-3 font-medium">Price</th>
              <th className="px-3 font-medium">24h</th>
              <th className="px-3 font-medium text-brass">Market cap</th>
              <th className="px-3 font-medium">Liquidity</th>
              <th className="px-3 font-medium">Volume (XRP)</th>
            </tr>
          </thead>
          <tbody>
            {tokens.map((token) => (
              <tr key={token.md5} className="bg-surface glow-card motion-safe:transition-colors hover:bg-raised">
                <td className="rounded-l-desk px-3 py-3">
                  <Link to="/token/$md5" params={{ md5: token.md5 }} className="block min-h-11">
                    <TokenIdentity token={token} now={now} />
                  </Link>
                </td>
                <td className="px-3 tabular-nums">{formatXrp(token.priceXrp)}</td>
                <td className={`px-3 tabular-nums ${changeTone(token.change24hPct)}`}>{formatPct(token.change24hPct)}</td>
                <td className="px-3 text-lg font-medium text-brass tabular-nums">{formatXrp(token.marketcapXrp)}</td>
                <td className="px-3 text-sm tabular-nums text-muted">{formatXrp(token.liquidityXrp)}</td>
                <td className="rounded-r-desk px-3 text-sm tabular-nums text-muted">{formatXrp(token.volumeXrp)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-4 grid gap-2 md:hidden">
        {tokens.map((token) => (
          <li key={token.md5}>
            <Link
              to="/token/$md5"
              params={{ md5: token.md5 }}
              className="glow-card block rounded-desk border border-border bg-surface p-3"
            >
              <TokenIdentity token={token} now={now} />
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Metric label="Market cap" value={`${formatXrp(token.marketcapXrp)} XRP`} prominent />
                <Metric label="Price" value={formatXrp(token.priceXrp)} />
                <div>
                  <div className="text-xs tracking-wide text-muted uppercase">24h</div>
                  <div className={`text-sm tabular-nums ${changeTone(token.change24hPct)}`}>
                    {formatPct(token.change24hPct)}
                  </div>
                </div>
                <Metric label="Liquidity" value={formatXrp(token.liquidityXrp)} />
                <Metric label="Volume (XRP)" value={formatXrp(token.volumeXrp)} />
              </div>
            </Link>
          </li>
        ))}
      </ul>
      {!searching && !q.trim() && filter !== "majors" && base.length >= 100 && more.length < 200 ? (
        <button
          type="button"
          onClick={() => void loadMore()}
          disabled={loadingMore}
          className="mt-4 min-h-11 rounded-desk border border-border px-4 text-sm text-muted hover:text-fg"
        >
          {loadingMore ? "Loading" : "More markets"}
        </button>
      ) : null}
    </div>
  );
}
