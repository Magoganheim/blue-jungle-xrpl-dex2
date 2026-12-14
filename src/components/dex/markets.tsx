import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Pct, TokenMark, Usd, WatchButton } from "@/components/dex/bits";
import { Sparkline } from "@/components/dex/chart";
import { FeedList, postsFor } from "@/components/dex/feed";
import { BananaMark } from "@/components/dex/banana";
import { LaunchWatch } from "@/components/dex/launches";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { ageLabel, formatCompactUsd, tokenAge } from "@/lib/format";
import { allTokens, useMarket, type TokenMeta } from "@/lib/market";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { useSpark } from "@/lib/prints";
import { PoolBoard } from "@/components/dex/pools";

type View = "board" | "watch" | "wire";
type Chip = "trending" | "new" | "majors" | "verified" | "pools" | "all";
type SortKey = "token" | "price" | "change" | "mcap" | "liq" | "volume" | "age";

const SORTS: { key: SortKey; label: string; dir: 1 | -1 }[] = [
  { key: "change", label: "24h movers", dir: -1 },
  { key: "age", label: "Age", dir: 1 },
  { key: "mcap", label: "Market cap", dir: -1 },
];

const CHIPS: { id: Chip; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "new", label: "New" },
  { id: "majors", label: "Majors" },
  { id: "verified", label: "Verified" },
  { id: "pools", label: "Pools" },
  { id: "all", label: "All" },
];

export function Markets() {
  const [view, setView] = useState<View>("board");
  const [chip, setChip] = useState<Chip>("trending");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 } | null>(null);
  const watch = useDesk((s) => s.watch);
  const snap = useMarket();

  const rows = useMemo(() => {
    let list = allTokens()
      .filter((t) => t.live)
      .map((t) => {
      const q = snap.quotes[t.symbol];
      return {
        ...t,
        priceUsd: q?.priceUsd ?? t.priceUsd,
        change24h: q?.change24h ?? t.change24h,
        volume24hUsd: q?.volume24hUsd ?? t.volume24hUsd,
        mcapUsd: q?.mcapUsd ?? t.mcapUsd,
        liquidityUsd: q?.liquidityUsd ?? t.liquidityUsd,
      };
    });
    if (view === "watch") {
      list = list.filter((t) => watch.includes(t.symbol));
    } else if (chip === "trending") {
      list = list.filter((t) => t.volume24hUsd > 0);
    } else if (chip === "new") {
      list = list.filter((t) => t.ageHours >= 0 && t.ageHours < 24);
    } else if (chip === "majors") {
      list = list.filter((t) => t.major);
    } else if (chip === "verified") {
      list = list.filter((t) => t.verified);
    }
    const key = sort?.key;
    const dir = sort?.dir ?? -1;
    const cmp = (a: (typeof list)[number], b: (typeof list)[number]) => {
      if (!key) {
        if (view === "watch") return b.mcapUsd - a.mcapUsd;
        if (chip === "trending") return b.volume24hUsd - a.volume24hUsd;
        if (chip === "new") return a.ageHours - b.ageHours;
        if (chip === "majors") return b.liquidityUsd - a.liquidityUsd;
        return b.volume24hUsd - a.volume24hUsd;
      }
      if (key === "token") return a.symbol.localeCompare(b.symbol) * dir;
      if (key === "price") return (a.priceUsd - b.priceUsd) * dir;
      if (key === "change") return (Math.abs(a.change24h) - Math.abs(b.change24h)) * dir;
      if (key === "age") {
        const aa = a.ageHours >= 0 ? a.ageHours : Number.POSITIVE_INFINITY;
        const bb = b.ageHours >= 0 ? b.ageHours : Number.POSITIVE_INFINITY;
        return (aa - bb) * dir;
      }
      if (key === "mcap") return (a.mcapUsd - b.mcapUsd) * dir;
      if (key === "liq") return (a.liquidityUsd - b.liquidityUsd) * dir;
      return (a.volume24hUsd - b.volume24hUsd) * dir;
    };
    return [...list].sort(cmp);
  }, [snap, view, chip, sort, watch]);

  const title =
    view === "watch" ? "Watchlist" : view === "wire" ? "Wire" : (CHIPS.find((c) => c.id === chip)?.label ?? "Markets");

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold tracking-tight text-azure">trade without monkey business</p>
          <h1 className="mt-1 text-lg font-semibold tracking-tight">{title}</h1>
          <p className="mt-1 max-w-xl text-sm text-mist">
            Live XRPL mainnet quotes. Market cap, liquidity, volume, and age stay on the live feed.
          </p>
          <p className="mt-1 text-xs text-faint">
            {snap.quotedAt > 0 ? `Updated ${Date.now() - snap.quotedAt < 60_000 ? "just now" : freshAge(snap.quotedAt)}` : "Pulling live quotes…"}
            {" · "}
            <a href="https://xrpl.to" className="text-azure" target="_blank" rel="noreferrer">
              Data by xrpl.to
            </a>
            {" · "}
            <a href={projectZipHref()} className="text-azure" download>
              Download project zip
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
              className={cn(
                "h-9 shrink-0 border px-3 text-sm font-medium",
                view === id ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {view === "board" && <LaunchWatch />}
      {view === "board" && (
        <div className="mt-3 flex gap-1 overflow-x-auto">
          {CHIPS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setChip(c.id);
                setSort(null);
              }}
              className={cn(
                "h-8 shrink-0 px-2.5 text-sm",
                chip === c.id ? "bg-azure text-ink" : "text-mist hover:text-ink",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {(view === "watch" || (view === "board" && chip !== "pools" && chip !== "trending")) && (
        <div className="mt-2 flex gap-1 overflow-x-auto">
          {SORTS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSort(sort?.key === s.key ? null : { key: s.key, dir: s.dir })}
              className={cn(
                "h-8 shrink-0 border px-2.5 text-sm",
                sort?.key === s.key ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {view === "wire" ? (
        <div className="mt-4 border border-line bg-paper p-4">
          <FeedList posts={postsFor()} empty="The wire is quiet." />
        </div>
      ) : view === "board" && chip === "pools" ? (
        <PoolBoard />
      ) : view === "board" && chip === "trending" ? (
        <TrendingTape />
      ) : snap.quotedAt === 0 && rows.length === 0 ? (
        <p className="mt-4 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
          Pulling live market cap, liquidity, and volume…
        </p>
      ) : rows.length === 0 ? (
        <Empty view={view} chip={chip} onBrowse={() => setView("board")} />
      ) : (
        <div className="mt-4 overflow-hidden border border-line bg-paper">
          <div className="hidden grid-cols-[minmax(0,1.5fr)_0.65fr_0.5fr_0.75fr_0.75fr_0.75fr_36px] border-b border-line px-2 text-2xs font-medium tracking-wide text-faint md:grid">
            <span className="px-2 py-2">Token</span>
            <span className="px-2 py-2 text-right">Price</span>
            <span className="px-2 py-2 text-right">24h</span>
            <span className="px-2 py-2 text-right">Market cap</span>
            <span className="px-2 py-2 text-right">Liquidity</span>
            <span className="px-2 py-2 text-right">24h volume</span>
            <span />
          </div>
          <ul>
            {rows.map((t) => (
              <li key={t.symbol} className="border-b border-line last:border-b-0">
                <Slip token={t} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function projectZipHref() {
  if (typeof window === "undefined") return "/blue-jungle-xrpl-dex.zip";
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return `${prefix ?? ""}/blue-jungle-xrpl-dex.zip`;
}

function TrendingTape() {
  const snap = useMarket();
  const tokens = useMemo(() => {
    return allTokens()
      .filter((t) => t.live)
      .map((t) => {
        const q = snap.quotes[t.symbol];
        return {
          symbol: t.symbol,
          priceUsd: q?.priceUsd ?? t.priceUsd,
          change24h: q?.change24h ?? t.change24h,
          volume24hUsd: q?.volume24hUsd ?? t.volume24hUsd,
          mcapUsd: q?.mcapUsd ?? t.mcapUsd,
          liquidityUsd: q?.liquidityUsd ?? t.liquidityUsd,
        };
      })
      .sort((a, b) => b.volume24hUsd - a.volume24hUsd || b.mcapUsd - a.mcapUsd || b.liquidityUsd - a.liquidityUsd)
      .slice(0, 16);
  }, [snap]);
  if (!tokens.length) return <p className="mt-4 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Pulling top trending…</p>;
  let row = tokens;
  while (row.length < 8) row = [...row, ...tokens];
  const loop = [...row, ...row];
  return (
    <div className="mt-4 flex items-stretch overflow-hidden border border-line bg-paper">
      <div className="z-10 flex shrink-0 items-center border-r border-line bg-ice px-3 text-xs font-semibold text-azure">
        Top trending
      </div>
      <div className="trend-tape min-w-0 flex-1">
        <div className="trend-track flex w-max">
          {loop.map((token, index) => {
            const copy = index >= row.length;
            return (
              <Link
                key={`${token.symbol}-${index}`}
                to="/token/$symbol"
                params={{ symbol: token.symbol }}
                tabIndex={copy ? -1 : undefined}
                aria-hidden={copy || undefined}
                className="flex w-40 shrink-0 flex-col gap-1.5 border-r border-line px-3 py-3 hover:bg-ice sm:w-48"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <TokenMark symbol={token.symbol} className="size-8 text-[10px]" />
                  <span className="truncate text-sm font-semibold">{token.symbol}</span>
                </span>
                <Usd n={token.priceUsd} blur={false} className="text-sm" />
                <span className="flex items-center justify-between gap-2">
                  <Pct n={token.change24h} className="text-xs" />
                  <span className="num truncate text-2xs text-faint">{formatCompactUsd(token.volume24hUsd)} 24h</span>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Slip({ token }: { token: TokenMeta & { priceUsd: number; change24h: number; volume24hUsd: number } }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto_auto_36px] items-center md:grid-cols-[minmax(0,1.5fr)_0.65fr_0.5fr_0.75fr_0.75fr_0.75fr_36px]">
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="flex min-w-0 items-center gap-2 px-3 py-2.5">
        <TokenMark symbol={token.symbol} />
        <BananaMark issuer={token.issuer} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate font-semibold">{token.symbol}</span>
            {tokenAge(token) ? <span className="shrink-0 text-2xs font-medium text-mist">{tokenAge(token)}</span> : null}
            {token.verified ? <span className="shrink-0 text-2xs font-medium tracking-brand text-azure">VERIFIED</span> : null}
          </span>
          <span className="num mt-0.5 block truncate text-2xs text-mist md:hidden">
            {formatCompactUsd(token.mcapUsd)} mcap · {formatCompactUsd(token.liquidityUsd)} liq · {formatCompactUsd(token.volume24hUsd)} 24h
          </span>
        </span>
        {token.live ? <RowSpark symbol={token.symbol} /> : null}
      </Link>
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="px-2 text-right text-sm font-medium">
        <Usd n={token.priceUsd} blur={false} />
      </Link>
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="px-2 text-right text-sm">
        <Pct n={token.change24h} />
      </Link>
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="num hidden px-2 text-right text-sm text-mist md:block">
        {formatCompactUsd(token.mcapUsd)}
      </Link>
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="num hidden px-2 text-right text-sm text-mist md:block">
        {formatCompactUsd(token.liquidityUsd)}
      </Link>
      <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="num hidden px-2 text-right text-sm text-mist md:block">
        {formatCompactUsd(token.volume24hUsd)}
      </Link>
      <WatchButton symbol={token.symbol} />
    </div>
  );
}

function RowSpark({ symbol }: { symbol: string }) {
  const prices = useSpark(symbol);
  if (!prices || prices.length < 2) return <span className="hidden h-[26px] w-[68px] shrink-0 sm:block" aria-hidden />;
  return (
    <span className="hidden shrink-0 sm:block">
      <Sparkline prices={prices} />
    </span>
  );
}

function freshAge(born: number) {
  const s = Math.max(0, Math.round((Date.now() - born) / 1000));
  if (s < 60) return "just issued";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return ageLabel(m / 60);
}

function Empty({ view, chip, onBrowse }: { view: View; chip: Chip; onBrowse: () => void }) {
  const title = view === "watch" ? "Nothing starred" : chip === "new" ? "No new names in the last 24 hours" : "Nothing in this cut";
  const reason = view === "watch" ? "Star a token and it stays on the watch cut." : chip === "new" ? "A project issued in the last day, or a new pool, will land here." : "Try another cut.";
  return (
    <div className="px-6 py-12 text-center">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-mist">{reason}</p>
      {view === "watch" && (
        <button type="button" onClick={onBrowse} className="mt-3 text-sm font-semibold text-azure">
          Browse tokens
        </button>
      )}
    </div>
  );
}
