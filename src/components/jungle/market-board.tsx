import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { getMarkets, searchMarkets } from "@/lib/jungle/desk";
import { changeTone, formatAge, formatLaunchDate, formatPct, formatXrp, shortAddress } from "@/lib/jungle/format";
import { matchesQuery } from "@/lib/jungle/search";
import { FILTERS, type FilterId, type MarketToken, type MarketsPayload } from "@/lib/jungle/types";
import { useDeskSearch, useWatchStore } from "@/lib/jungle/wallet-store";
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

const SORTS = [
  { key: "change", label: "24h movers" },
  { key: "age", label: "Age" },
  { key: "mcap", label: "Market cap" },
] as const;

type SortKey = (typeof SORTS)[number]["key"];
type View = "board" | "watch" | "wire";

function sortTokens(tokens: MarketToken[], sort: SortKey | null, view: View, filter: FilterId) {
  const copy = [...tokens];
  copy.sort((a, b) => {
    if (sort === "change") return Math.abs(b.change24hPct) - Math.abs(a.change24hPct);
    if (sort === "age") return (a.issuedAt ?? 0) - (b.issuedAt ?? 0);
    if (sort === "mcap") return b.marketcapXrp - a.marketcapXrp;
    if (view === "watch") return b.marketcapXrp - a.marketcapXrp;
    if (filter === "trending") return (b.volumeXrp ?? 0) - (a.volumeXrp ?? 0);
    if (filter === "new") return (b.issuedAt ?? 0) - (a.issuedAt ?? 0);
    if (filter === "majors") return b.liquidityXrp - a.liquidityXrp;
    return b.marketcapXrp - a.marketcapXrp;
  });
  return copy;
}

export function MarketBoard({ initial }: { initial: MarketsPayload }) {
  const [view, setView] = useState<View>("board");
  const [filter, setFilter] = useState<FilterId>("trending");
  const [sort, setSort] = useState<SortKey | null>(null);
  const [more, setMore] = useState<MarketToken[]>([]);
  const [loadingMore, setLoadingMore] = useState(false);
  const [left, setLeft] = useState("");
  const [right, setRight] = useState("");
  const q = useDeskSearch((state) => state.q);
  const watch = useWatchStore((state) => state.md5s);
  const toggleWatch = useWatchStore((state) => state.toggle);
  const launchOn = useWatchStore((state) => state.launch);
  const setLaunch = useWatchStore((state) => state.setLaunch);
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
    initialData: filter === "trending" ? initial : undefined,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });

  const search = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchMarkets({ data: { q: debounced } }),
    enabled: debounced.length >= 2,
    staleTime: 30_000,
  });

  const base = useMemo(() => board.data?.tokens ?? [], [board.data?.tokens]);
  const local = useMemo(() => base.filter((token) => matchesQuery(token, q)), [base, q]);
  const searching = debounced.length >= 2;
  const remote = useMemo(() => (search.isSuccess ? search.data.tokens : []), [search.isSuccess, search.data]);
  const merged = useMemo(
    () => (searching && remote.length > 0 ? remote : q.trim() ? local : [...base, ...more]),
    [searching, remote, q, local, base, more],
  );
  const tokens = useMemo(() => {
    const rows = view === "watch" ? merged.filter((token) => watch.includes(token.md5)) : merged;
    return sortTokens(rows, sort, view, filter);
  }, [merged, view, watch, sort, filter]);
  const launch = (board.data?.launch ?? []).filter((token) => token.issuedAt != null && now - token.issuedAt < 86_400_000);
  const title = view === "watch" ? "Watchlist" : view === "wire" ? "Wire" : LABELS[filter];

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
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-tight text-azure">trade without monkey business</p>
          <h1 className="mt-1 text-lg font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-xl text-sm text-mist">
            Live XRPL mainnet quotes. Market cap, liquidity, volume, and age stay on the live feed. Figures are XRP.
          </p>
          <p className="mt-1 text-xs text-faint">
            {board.data?.fetchedAt ? "Updated just now" : "Pulling live quotes…"}
            {" · "}
            <a href="https://xrpl.to" className="text-azure" target="_blank" rel="noreferrer">
              Data by xrpl.to
            </a>
          </p>
        </div>
        <div className="flex gap-1 overflow-x-auto">
          {(
            [
              ["board", "Board"],
              ["watch", "Watch"],
              ["wire", "Wire"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setView(id)}
              className={`h-9 shrink-0 border px-3 text-sm font-medium ${view === id ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "board" ? (
        <LaunchWatch on={launchOn} setOn={setLaunch} tokens={launch} now={now} />
      ) : null}

      {view === "board" ? (
        <div className="mt-3 flex gap-1 overflow-x-auto" role="tablist" aria-label="Market filters">
          {FILTERS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              onClick={() => {
                setFilter(id);
                setSort(null);
              }}
              className={`h-8 shrink-0 px-2.5 text-sm ${filter === id ? "bg-azure text-ink" : "text-mist hover:text-ink"}`}
            >
              {LABELS[id]}
            </button>
          ))}
        </div>
      ) : null}

      {view === "watch" || (view === "board" && filter !== "pools") ? (
        <div className="mt-2 flex gap-1 overflow-x-auto">
          {SORTS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setSort(sort === item.key ? null : item.key)}
              className={`h-8 shrink-0 border px-2.5 text-sm ${sort === item.key ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {board.data?.stale ? <p className="mt-3 text-sm text-azure">Showing the last saved board.</p> : null}
      {board.data?.error || (searching && search.isError) ? (
        <p className="mt-4 text-sm text-down">Market data is temporarily unavailable.</p>
      ) : null}

      {view === "wire" ? (
        <div className="mt-4 border border-line bg-paper p-4">
          <p className="px-1 py-8 text-sm text-mist">The wire is quiet.</p>
        </div>
      ) : view === "board" && filter === "pools" ? (
        <PoolFinder left={left} right={right} setLeft={setLeft} setRight={setRight} />
      ) : board.isLoading && tokens.length === 0 ? (
        <p className="mt-4 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
          Pulling live market cap, liquidity, and volume…
        </p>
      ) : tokens.length === 0 ? (
        <div className="px-6 py-12 text-center">
          <p className="font-semibold">{view === "watch" ? "Nothing starred" : filter === "new" ? "No new names this week" : "Nothing in this cut"}</p>
          <p className="mt-1 text-sm text-mist">{view === "watch" ? "Star a token and it stays on the watch cut." : "Try another cut."}</p>
        </div>
      ) : (
        <div className="mt-4 overflow-hidden border border-line bg-paper">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_0.65fr_0.5fr_0.75fr_0.75fr_0.75fr_36px] border-b border-line px-2 text-2xs font-medium tracking-wide text-faint md:grid">
            <span className="px-2 py-2">Token</span>
            <span className="px-2 py-2 text-right">Price</span>
            <span className="px-2 py-2 text-right">24h</span>
            <span className="px-2 py-2 text-right">Market cap</span>
            <span className="px-2 py-2 text-right">Liquidity</span>
            <span className="px-2 py-2 text-right">Volume</span>
            <span />
          </div>
          <ul>
            {tokens.map((token) => (
              <li key={token.md5} className="border-b border-line last:border-b-0">
                <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_36px] items-center md:grid-cols-[minmax(0,1.5fr)_0.65fr_0.5fr_0.75fr_0.75fr_0.75fr_36px]">
                  <Link to="/token/$md5" params={{ md5: token.md5 }} className="flex min-w-0 items-center gap-2 px-3 py-2.5">
                    <TokenLogo md5={token.md5} ticker={token.ticker} issuer={token.issuer} currency={token.currency} size="sm" />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate font-semibold">{token.ticker}</span>
                        <span className="shrink-0 text-2xs font-medium text-mist" title={formatLaunchDate(token.issuedAt) ?? undefined}>
                          {formatAge(token.issuedAt, now)}
                        </span>
                        {token.verified ? <span className="shrink-0 text-2xs font-medium tracking-brand text-azure">VERIFIED</span> : null}
                      </span>
                      <span className="num mt-0.5 block truncate text-2xs text-mist md:hidden">
                        {formatXrp(token.marketcapXrp)} mcap · {formatXrp(token.liquidityXrp)} liq · {formatXrp(token.volumeXrp)} vol
                      </span>
                    </span>
                  </Link>
                  <Link to="/token/$md5" params={{ md5: token.md5 }} className="num px-2 text-right text-sm font-medium">
                    {formatXrp(token.priceXrp)}
                  </Link>
                  <Link to="/token/$md5" params={{ md5: token.md5 }} className={`num px-2 text-right text-sm ${changeTone(token.change24hPct)}`}>
                    {formatPct(token.change24hPct)}
                  </Link>
                  <span className="num hidden px-2 text-right text-sm text-mist md:block">{formatXrp(token.marketcapXrp)}</span>
                  <span className="num hidden px-2 text-right text-sm text-mist md:block">{formatXrp(token.liquidityXrp)}</span>
                  <span className="num hidden px-2 text-right text-sm text-mist md:block">{formatXrp(token.volumeXrp)}</span>
                  <button
                    type="button"
                    aria-label={watch.includes(token.md5) ? `Unstar ${token.ticker}` : `Star ${token.ticker}`}
                    aria-pressed={watch.includes(token.md5)}
                    onClick={() => toggleWatch(token.md5)}
                    className={`grid size-9 place-items-center ${watch.includes(token.md5) ? "text-azure" : "text-faint"}`}
                  >
                    {watch.includes(token.md5) ? "★" : "☆"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {view === "board" && filter !== "pools" && !searching && !q.trim() && filter !== "majors" && base.length >= 100 && more.length < 200 ? (
        <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="mt-4 h-11 border border-line px-4 text-sm text-mist">
          {loadingMore ? "Loading" : "More markets"}
        </button>
      ) : null}
      <p className="mt-3 text-2xs text-faint">Volume is 24h volume in XRP.</p>
    </div>
  );
}

function LaunchWatch({
  on,
  setOn,
  tokens,
  now,
}: {
  on: boolean;
  setOn: (on: boolean) => void;
  tokens: MarketToken[];
  now: number;
}) {
  return (
    <section className="mt-4 border border-line bg-paper">
      <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={on ? "Turn off launch watch" : "Turn on launch watch"}
          onClick={() => setOn(!on)}
          className="mt-0.5 flex h-11 shrink-0 items-center"
        >
          <span className={`relative h-6 w-11 border ${on ? "border-azure bg-azure" : "border-line bg-canvas"}`}>
            <span className={`absolute top-0.5 size-5 bg-ink ${on ? "translate-x-5" : "translate-x-0.5"}`} />
          </span>
        </button>
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Launch watch</h2>
            {on ? (
              <span className="inline-flex items-center gap-1.5 text-2xs font-medium tracking-brand text-azure">
                <span className="live-dot inline-block size-1.5 bg-azure" />
                LIVE
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-mist">
            {on
              ? "On. A notice pops up when a new issuer shows up. Buy is your tap, not the desk's."
              : "Off. Turn it on to get a notice when a token is issued, then buy it yourself."}
          </p>
        </div>
      </div>
      {on ? (
        <ul className="border-t border-line">
          {tokens.length === 0 ? (
            <li className="px-4 py-6 text-sm text-mist">No new issuers in the last day. Leave this on and a notice will show up with the next one.</li>
          ) : (
            tokens.slice(0, 20).map((token) => (
              <li key={token.md5} className="flex items-center gap-3 border-b border-line px-3 py-3 last:border-b-0 sm:px-4">
                <Link to="/token/$md5" params={{ md5: token.md5 }} className="flex min-w-0 flex-1 items-center gap-2">
                  <TokenLogo md5={token.md5} ticker={token.ticker} issuer={token.issuer} currency={token.currency} size="sm" />
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5">
                      <span className="truncate font-semibold">{token.ticker}</span>
                      <span className="shrink-0 text-2xs font-medium text-up">{formatAge(token.issuedAt, now)}</span>
                    </span>
                    <span className="num block truncate text-2xs text-mist">
                      {shortAddress(token.issuer)} · liq {formatXrp(token.liquidityXrp)} XRP
                    </span>
                  </span>
                </Link>
                <Link to="/token/$md5" params={{ md5: token.md5 }} className="inline-flex h-11 items-center bg-azure px-3 text-sm font-semibold text-ink">
                  Buy
                </Link>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </section>
  );
}

function PoolFinder({
  left,
  right,
  setLeft,
  setRight,
}: {
  left: string;
  right: string;
  setLeft: (value: string) => void;
  setRight: (value: string) => void;
}) {
  const [submitted, setSubmitted] = useState("");
  const query = useQuery({
    queryKey: ["pair", submitted],
    enabled: submitted.length > 3,
    queryFn: async () => {
      const [a, b] = submitted.split("|");
      const [leftRows, rightRows] = await Promise.all([
        searchMarkets({ data: { q: a ?? "" } }),
        searchMarkets({ data: { q: b ?? "" } }),
      ]);
      return { left: leftRows.tokens[0] ?? null, right: rightRows.tokens[0] ?? null };
    },
  });
  return (
    <div className="mt-4">
      <form
        className="grid gap-2 border border-line bg-paper p-3 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(event) => {
          event.preventDefault();
          if (left.trim().length < 2 || right.trim().length < 2) return;
          setSubmitted(`${left.trim()}|${right.trim()}`);
        }}
      >
        <input value={left} onChange={(event) => setLeft(event.target.value)} placeholder="ticker or CA" aria-label="First ticker or CA" className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure" />
        <input value={right} onChange={(event) => setRight(event.target.value)} placeholder="ticker or CA" aria-label="Second ticker or CA" className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure" />
        <button type="submit" className="h-10 bg-azure px-3 text-sm font-semibold text-ink">
          Find pair
        </button>
      </form>
      <p className="mt-2 text-xs text-faint">Pair search uses xrpl.to token matches. It does not invent an AMM account.</p>
      {query.data ? (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {[query.data.left, query.data.right].map((token) =>
            token ? (
              <Link key={token.md5} to="/token/$md5" params={{ md5: token.md5 }} className="border border-line bg-paper px-3 py-3">
                <span className="font-semibold">{token.ticker}</span>
                <span className="num mt-1 block text-xs text-mist">liq {formatXrp(token.liquidityXrp)} XRP</span>
              </Link>
            ) : (
              <p key="miss" className="border border-line bg-paper px-3 py-3 text-sm text-mist">
                No pool matches those two tokens.
              </p>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
