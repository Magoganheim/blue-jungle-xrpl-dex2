import { Link } from "@tanstack/react-router";
import { ArrowLeft, Copy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Ago, Pct, TokenMark, Usd, Verified, WatchButton } from "@/components/dex/bits";
import { FeedList, postsFor } from "@/components/dex/feed";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FEE, LINE, useDesk } from "@/lib/desk";
import { DESK_FEE_CAP_XRP, DESK_FEE_FREE_BUY_XRP, DESK_FEE_RATE, FEE_DEST, crosses, feeDueNow, xrpToDrops } from "@/lib/fees";
import { formatAmt, formatCompactUsd, formatPx, formatXrp, pctClass, shortAddr, tokenAge } from "@/lib/format";
import { beginFeePayment, FeePending, finishFeePayment, presentFee, type FeeAttempt } from "@/lib/wallets";
import { inspectPair } from "@/lib/ledger";
import { aggregate, bookFor, getMeta, useMarket, type Tf } from "@/lib/market";
import { chartId, useLiveChart, useLivePrints, useOfficialMoves, type ChartInterval, type ChartRange } from "@/lib/prints";
import { CandleChart } from "@/components/dex/chart";
import { BananaMark } from "@/components/dex/banana";
import { LiveTrade } from "@/components/dex/live-trade";
import { pnlByToken } from "@/lib/pnl";

const TFS: Tf[] = ["1m", "15m", "1H", "4H", "1D"];
const TAB_LABEL: Record<Tf, string> = {
  "1m": "1 min",
  "15m": "15 min",
  "1H": "1H",
  "4H": "4H",
  "1D": "1D",
};
const SPANS = ["1h", "6h", "12h", "24h"] as const;
type Span = (typeof SPANS)[number];

export function TokenPage({ symbol }: { symbol: string }) {
  const meta = getMeta(symbol);
  const snap = useMarket();
  const [span, setSpan] = useState<Span>("24h");
  const moves = useOfficialMoves(meta?.live && meta.currency ? chartId(meta) : "");
  if (!meta) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-lg font-semibold">No token matches “{symbol}”</p>
        <Link to="/" className="mt-3 inline-block text-sm font-semibold text-azure">
          Back to markets
        </Link>
      </div>
    );
  }
  const q = snap.quotes[meta.symbol];
  const priceUsd = q?.priceUsd ?? meta.priceUsd;
  const change = q?.change24h ?? meta.change24h;
  const priceXrp = priceUsd / snap.xrpUsd;
  const shown =
    span === "24h"
      ? (moves?.change24h ?? change)
      : span === "1h"
        ? moves?.change1h
        : span === "6h"
          ? moves?.change6h
          : moves?.change12h;
  return (
    <div className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
      <Link to="/" className="inline-flex h-9 items-center gap-1 text-sm font-semibold text-mist hover:text-ink">
        <ArrowLeft className="size-4" /> Markets
      </Link>
      {bannerSrc(meta.banner) ? (
        <img src={bannerSrc(meta.banner)} alt="" className="mt-3 h-36 w-full rounded-sm border border-line object-cover sm:h-44" />
      ) : null}
      <div className="mt-2 flex items-center gap-2">
        <TokenMark symbol={meta.symbol} className="size-11 text-sm" />
        <BananaMark issuer={meta.issuer} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h1 className="truncate text-lg font-semibold">{meta.symbol}</h1>
            {tokenAge(meta) ? <span className="shrink-0 text-xs text-mist">{tokenAge(meta)}</span> : null}
            {meta.verified && <Verified />}
          </div>
          <p className="truncate text-xs text-mist">
            {meta.name} · <span className="num">{shortAddr(meta.issuer)}</span>
          </p>
        </div>
        <WatchButton symbol={meta.symbol} />
      </div>
      <div className="mt-3 flex items-end gap-3">
        <p className="text-3xl font-semibold tracking-tight">
          <Usd n={priceUsd} blur={false} />
        </p>
        <div className="mb-1 flex items-center gap-2">
          {shown == null ? <span className="text-sm text-mist">—</span> : <Pct n={shown} className="text-sm font-semibold" />}
          <span className="flex rounded-full bg-canvas p-0.5">
            {SPANS.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setSpan(item)}
                className={cn("h-6 rounded-full px-2 text-2xs font-semibold", span === item ? "bg-ice text-ink" : "text-mist")}
              >
                {item}
              </button>
            ))}
          </span>
        </div>
        <p className="num mb-1 text-sm text-mist">{formatPx(priceXrp)} XRP</p>
      </div>
      <dl className="mt-4 flex gap-4 overflow-x-auto pb-1 text-sm">
        <Stat label="Market cap" value={formatCompactUsd(q?.mcapUsd ?? meta.mcapUsd)} />
        <Stat label="Liquidity" value={formatCompactUsd(q?.liquidityUsd ?? meta.liquidityUsd)} />
        <Stat label="24h volume" value={q?.volumeKnown ? formatCompactUsd(q.volume24hUsd) : "—"} />
        <Stat label="Holders" value={meta.holders > 0 ? meta.holders.toLocaleString("en-US") : "—"} />
        <Stat label="Supply" value={meta.supply > 0 ? formatAmt(meta.supply) : "—"} />
      </dl>
      {meta.live && meta.currency ? <PairWarning currency={meta.currency} issuer={meta.issuer} /> : null}
      {meta.live ? (
        <p className="mt-2 text-xs text-faint">
          {snap.quotedAt > 0 ? "Live mainnet quote" : "Waiting for a live quote"}
          {" · "}
          <a href="https://xrpl.to" className="text-azure" target="_blank" rel="noreferrer">
            Data by xrpl.to
          </a>
        </p>
      ) : null}
      <div className="mt-4 space-y-4">
        <ChartCard symbol={meta.symbol} liveId={meta.live ? chartId(meta) : ""} />
        {meta.live && meta.currency ? (
          <div className="grid items-start gap-8">
            <LiveTrade symbol={meta.symbol} currency={meta.currency} issuer={meta.issuer} />
          </div>
        ) : (
          <p className="border border-line px-4 py-6 text-sm text-mist">This token is not on the live mainnet book.</p>
        )}
        <DetailTabs symbol={meta.symbol} about={meta.about} issuer={meta.issuer} supply={meta.supply} verified={meta.verified} holders={meta.holders} />
      </div>
    </div>
  );
}

function bannerSrc(url: string | undefined) {
  if (!url || !url.startsWith("https://") || url.length > 400) return "";
  const stamp = Math.floor(Date.now() / 30_000);
  return `${url}${url.includes("?") ? "&" : "?"}v=${stamp}`;
}

function roomForFee(liquid: number) {
  if (liquid <= 0) return 0;
  const priced = liquid / (1 + DESK_FEE_RATE);
  const capped = priced * DESK_FEE_RATE >= DESK_FEE_CAP_XRP ? liquid - DESK_FEE_CAP_XRP : priced;
  const candidate = Math.max(0, capped);
  if (candidate < DESK_FEE_FREE_BUY_XRP) return Math.min(liquid, DESK_FEE_FREE_BUY_XRP - 1e-9);
  return candidate;
}

function PairWarning({ currency, issuer }: { currency: string; issuer: string }) {
  const [warning, setWarning] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    void inspectPair({ data: { currency, issuer } })
      .then((res) => {
        if (on && res.ok && res.warning) setWarning(res.warning);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [currency, issuer]);
  if (!warning) return null;
  return <p className="mt-1 text-xs text-down">{warning} You can still sign the trade.</p>;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="shrink-0">
      <dt className="text-2xs text-mist">{label}</dt>
      <dd className="num font-semibold">{value}</dd>
    </div>
  );
}

const TF_QUERY: Record<Tf, { range: ChartRange; interval: ChartInterval; window: string }> = {
  "1m": { range: "1D", interval: "1m", window: "90 min" },
  "15m": { range: "1D", interval: "15m", window: "Today" },
  "1H": { range: "7D", interval: "1h", window: "7 days" },
  "4H": { range: "1M", interval: "4h", window: "30 days" },
  "1D": { range: "3M", interval: "1d", window: "90 days" },
};

function ChartCard({ symbol, liveId }: { symbol: string; liveId: string }) {
  const [tf, setTf] = useState<Tf>("1H");
  const query = TF_QUERY[tf];
  const live = useLiveChart(liveId, query.range, query.interval);
  const version = useMarket().version;
  const synthetic = useMemo(() => {
    if (liveId) return [];
    return aggregate(symbol, tf).map((c) => ({ t: c.t, o: c.o, h: c.h, l: c.l, c: c.c }));
  }, [symbol, tf, version, liveId]);
  const candles = liveId ? (live?.candles ?? []) : synthetic;
  const waiting = Boolean(liveId) && !live;
  return (
    <section className="overflow-hidden border-t border-line pt-4">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="shrink-0 text-xs text-mist">{liveId ? `${query.window} · live USD candles` : "Price in USD"}</p>
        <div className="flex min-w-0 max-w-full overflow-x-auto rounded-full bg-canvas p-1">
          {TFS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTf(t)}
              className={cn("h-8 shrink-0 border-b-2 px-2.5 text-xs font-semibold", tf === t ? "border-azure text-ink" : "border-transparent text-mist")}
            >
              {TAB_LABEL[t]}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2 min-h-64">
        {waiting && <p className="px-1 py-16 text-sm text-mist">Pulling the live chart…</p>}
        {!waiting && candles.length === 0 && (
          <p className="px-1 py-16 text-sm text-mist">{live?.error ? "The live chart didn't load. It will retry." : "No trades in this window yet."}</p>
        )}
        {candles.length > 0 && <CandleChart candles={candles} />}
      </div>
    </section>
  );
}

function TradeCard({ symbol, priceXrp }: { symbol: string; priceXrp: number }) {
  const wallet = useDesk((s) => s.wallet);
  const holding = useDesk((s) => s.holdings[symbol]?.amount ?? 0);
  const fills = useDesk((s) => s.fills);
  const trust = useDesk((s) => s.trust.includes(symbol));
  const allOrders = useDesk((s) => s.orders);
  const orders = useMemo(() => allOrders.filter((o) => o.symbol === symbol), [allOrders, symbol]);
  const place = useDesk((s) => s.place);
  const linked = useDesk((s) => s.linked);
  const cancel = useDesk((s) => s.cancel);
  const settle = useDesk((s) => s.settle);
  const setSignIn = useDesk((s) => s.setSignIn);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [mode, setMode] = useState<"market" | "limit">("market");
  const [spend, setSpend] = useState("");
  const [limit, setLimit] = useState("");
  const [review, setReview] = useState<null | Review>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<FeeAttempt | null>(null);
  const [paid, setPaid] = useState<{ hash: string; drops: string } | null>(null);

  const tokenPnl = useMemo(
    () => pnlByToken(fills.filter((f) => f.symbol === symbol), { [symbol]: priceXrp })[0],
    [fills, symbol, priceXrp],
  );

  const spendN = Number(spend);
  const limitN = Number(limit) || priceXrp;
  const needLine = side === "buy" && !trust && holding <= 0;
  const liquid = Math.max(0, (wallet?.xrp ?? 0) - FEE - (needLine ? LINE : 0));
  const available =
    side === "buy"
      ? crosses({ mode, side, limitXrp: limitN, marketPrice: priceXrp })
        ? roomForFee(liquid)
        : liquid
      : holding;
  const exec = mode === "market" ? (side === "buy" ? priceXrp * 1.003 : priceXrp * 0.997) : limitN;
  const receive = spendN > 0 && exec > 0 ? (side === "buy" ? spendN / exec : spendN * exec) : 0;
  const deskFee =
    spendN > 0
      ? feeDueNow({
          mode,
          side,
          spend: spendN,
          execPrice: exec,
          limitXrp: limitN,
          marketPrice: priceXrp,
        })
      : 0;
  const resting = mode === "limit" && deskFee === 0 && spendN > 0;

  function setPct(p: number) {
    const v = available * p;
    setSpend(v > 0 ? String(Number(v.toPrecision(6))) : "");
  }

  function openReview() {
    if (!wallet || !linked) {
      setSignIn(true);
      return;
    }
    if (!(spendN > 0)) return;
    if (mode === "limit" && !(Number(limit) > 0)) {
      toast.error("Enter a limit price.");
      return;
    }
    setReview({
      side,
      mode,
      spend: spendN,
      exec,
      limit: mode === "limit" ? Number(limit) : priceXrp,
      market: priceXrp,
      receive,
      needLine,
    });
  }

  const reviewFee = review
    ? feeDueNow({
        mode: review.mode,
        side: review.side,
        spend: review.spend,
        execPrice: review.exec,
        limitXrp: review.limit,
        marketPrice: review.market,
      })
    : 0;

  async function payAmount(xrp: number) {
    if (!linked) throw new Error("Connect a wallet first.");
    const next =
      attempt && attempt.from === linked.address && attempt.drops === xrpToDrops(xrp)
        ? attempt
        : await beginFeePayment({ provider: linked.provider, from: linked.address, xrp });
    if (attempt?.url) presentFee(attempt);
    setAttempt(next);
    const hash = await finishFeePayment(next);
    setAttempt(null);
    return hash;
  }

  async function confirmReview() {
    if (!review || !linked) {
      setSignIn(true);
      return;
    }
    setBusy(true);
    try {
      if (review.side === "buy") {
        const reserve = review.needLine ? LINE : 0;
        if ((wallet?.xrp ?? 0) < review.spend + FEE + reserve + reviewFee) {
          toast.error("Not enough paper XRP for this order and the desk fee.");
          return;
        }
      } else if ((holding ?? 0) < review.spend) {
        toast.error("Nothing to sell beyond what's free in this wallet.");
        return;
      } else if (reviewFee > 0 && (wallet?.xrp ?? 0) + review.spend * review.exec < FEE + reviewFee) {
        toast.error("Not enough paper XRP to cover the desk fee.");
        return;
      }
      const drops = xrpToDrops(reviewFee);
      let feeHash = paid && paid.drops === drops ? paid.hash : undefined;
      if (reviewFee > 0 && !feeHash) {
        feeHash = await payAmount(reviewFee);
        setPaid({ hash: feeHash, drops });
      }
      const res = place({
        symbol,
        side: review.side,
        mode: review.mode,
        spend: review.spend,
        execPrice: review.exec,
        limitXrp: review.limit,
        marketPrice: review.market,
        deskFee: reviewFee,
        feeHash,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setReview(null);
      setSpend("");
      setPaid(null);
      toast.success(res.fill ? `${review.side === "buy" ? "Bought" : "Sold"} ${symbol}` : "Limit is working");
    } catch (error) {
      if (error instanceof FeePending) setAttempt(error.attempt);
      toast.error(error instanceof Error ? error.message : "Trade was not placed.");
    } finally {
      setBusy(false);
    }
  }

  async function payWorking(order: (typeof orders)[number]) {
    if (!linked) {
      setSignIn(true);
      return;
    }
    const fee = feeDueNow({
      mode: "limit",
      side: order.side,
      spend: order.side === "buy" ? order.escrowXrp : order.tokenAmount,
      execPrice: order.limitXrp,
      limitXrp: order.limitXrp,
      marketPrice: order.limitXrp,
    });
    setBusy(true);
    try {
      const hash = await payAmount(fee);
      const res = settle(order.id, hash);
      if (!res.ok) toast.error(res.error);
      else toast.success(`${order.symbol} settled.`);
    } catch (error) {
      if (error instanceof FeePending) setAttempt(error.attempt);
      toast.error(error instanceof Error ? error.message : "Desk fee was not paid.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="border-t border-line pt-4">
      <div className="grid grid-cols-2 rounded-full bg-ice p-1">
        {(["buy", "sell"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setSide(s);
              setSpend("");
            }}
            className={cn(
              "h-10 rounded-full text-sm font-semibold capitalize",
              side === s ? (s === "buy" ? "bg-azure text-canvas" : "bg-navy text-ink") : "text-mist",
            )}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-sm font-semibold">
        {(["market", "limit"] as const).map((m) => (
          <button key={m} type="button" onClick={() => setMode(m)} className={cn("h-9 capitalize", mode === m ? "text-azure" : "text-mist")}>
            {m}
            {mode === m && <span className="mt-1 block h-0.5 rounded-full bg-azure" />}
          </button>
        ))}
      </div>
      {mode === "limit" && (
        <label className="mt-3 block text-xs text-mist">
          Limit price (XRP)
          <input
            inputMode="decimal"
            value={limit}
            placeholder={formatPx(priceXrp)}
            onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))}
            className="num mt-1 h-12 w-full rounded-2xl border border-line bg-canvas px-3 text-base outline-none focus:border-azure"
          />
        </label>
      )}
      <label className="mt-3 block text-xs text-mist">
        You pay
        <div className="mt-1 flex h-12 items-center rounded-2xl border border-line bg-canvas px-3 focus-within:border-azure">
          <input
            inputMode="decimal"
            value={spend}
            onChange={(e) => setSpend(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="0"
            className="num h-full min-w-0 flex-1 bg-transparent text-base outline-none"
          />
          <span className="text-sm font-semibold text-ink">{side === "buy" ? "XRP" : symbol}</span>
        </div>
      </label>
      <div className="mt-2 flex gap-2">
        {[0.25, 0.5, 0.75, 1].map((p) => (
          <button key={p} type="button" onClick={() => setPct(p)} className="h-8 flex-1 rounded-full bg-ice text-xs font-semibold text-azure">
            {p === 1 ? "Max" : `${p * 100}%`}
          </button>
        ))}
      </div>
      <div className="mt-3 rounded-2xl bg-canvas px-3 py-3">
        <div className="flex items-center justify-between text-xs text-mist">
          <span>You receive</span>
          <span className="num text-sm font-semibold text-ink">
            {receive > 0 ? formatAmt(receive) : "—"} {side === "buy" ? symbol : "XRP"}
          </span>
        </div>
        <p className="mt-1 text-2xs text-faint">
          {resting
            ? "Rests until the market crosses. The 0.18% desk fee, capped at 4 XRP, is signed then. Buys under 5 XRP pay none."
            : mode === "market"
              ? `Desk fee ${deskFee > 0 ? formatXrp(deskFee, 6) : "0"} XRP (0.18%, max 4). Buys under 5 XRP pay none, plus a 0.30% cushion.`
              : `Desk fee ${deskFee > 0 ? formatXrp(deskFee, 6) : "0"} XRP now, because this limit crosses. Buys under 5 XRP pay none.`}{" "}
          Network {FEE} XRP.
          {needLine ? " First buy reserves 0.2 XRP." : ""}
        </p>
      </div>
      {tokenPnl ? (
        <p className="mt-3 text-xs text-mist">
          Your {symbol}{" "}
          <span className={cn("num font-semibold", pctClass(tokenPnl.totalXrp))}>
            {tokenPnl.totalXrp > 0.0000005 ? "+" : ""}
            {formatXrp(tokenPnl.totalXrp)} XRP
          </span>
          <span className="text-faint">
            {" "}
            · {formatXrp(tokenPnl.unrealizedXrp)} open · {formatXrp(tokenPnl.realizedXrp)} realized
          </span>
        </p>
      ) : null}
      <p className="mt-2 text-xs text-mist">
        Available{" "}
        <span className="num font-semibold text-ink">
          {wallet ? (side === "buy" ? `${formatXrp(wallet.xrp, 4)} XRP` : `${formatAmt(holding)} ${symbol}`) : "—"}
        </span>
        {trust ? <span className="ml-2 text-azure">Trust line open</span> : <span className="ml-2">No trust line</span>}
      </p>
      <Button className="mt-3 w-full" variant={side === "buy" ? "primary" : "navy"} disabled={!!wallet && !(spendN > 0)} onClick={openReview}>
        {wallet && linked ? `Review ${side}` : "Connect to trade"}
      </Button>
      {orders.length > 0 && (
        <ul className="mt-4 divide-y divide-line text-sm">
          {orders.map((o) => (
            <li key={o.id} className="flex items-center gap-2 py-2">
              <span className={cn("font-semibold capitalize", o.side === "buy" ? "text-azure" : "text-down")}>{o.side}</span>
              <span className="num text-mist">
                {formatAmt(o.tokenAmount)} @ {formatPx(o.limitXrp)}
              </span>
              {o.awaitingFee ? (
                <button type="button" onClick={() => void payWorking(o)} className="ml-auto text-xs font-semibold text-azure">
                  Pay fee
                </button>
              ) : (
                <button type="button" onClick={() => cancel(o.id)} className="ml-auto text-xs font-semibold text-mist hover:text-ink">
                  Cancel
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {review && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
          <button type="button" className="absolute inset-0 bg-navy/40" aria-label="Close review" onClick={() => !busy && setReview(null)} />
          <div role="dialog" aria-label="Confirm order" className="relative w-full max-w-md rounded-t-3xl bg-paper p-5 sm:rounded-3xl">
            <p className="text-xs font-semibold tracking-brand text-azure">EVERY ORDER WAITS FOR YOUR OK</p>
            <h3 className="mt-1 text-lg font-semibold capitalize">
              {review.mode} {review.side} {symbol}
            </h3>
            <dl className="mt-4 space-y-2 rounded-2xl bg-canvas px-4 py-3 text-sm">
              <Row2 k="You pay" v={`${formatAmt(review.spend)} ${review.side === "buy" ? "XRP" : symbol}`} />
              <Row2 k="You receive" v={`≈ ${formatAmt(review.receive)} ${review.side === "buy" ? symbol : "XRP"}`} />
              <Row2 k="Price" v={`${formatPx(review.exec)} XRP`} />
              <Row2 k="Desk fee" v={reviewFee > 0 ? `${formatXrp(reviewFee, 6)} XRP` : "When it fills"} />
              <Row2 k="Network fee" v={`${FEE} XRP paper`} />
              {review.needLine && <Row2 k="Trust line" v={`${LINE} XRP reserved`} />}
            </dl>
            <p className="mt-3 text-xs leading-relaxed text-mist">
              {reviewFee > 0
                ? `You will sign a real payment of ${formatXrp(reviewFee, 6)} XRP to ${shortAddr(FEE_DEST)}. The token fill itself stays on this paper book. Declining cancels the trade.`
                : "This limit rests. The desk fee is signed only if it fills."}
            </p>
            <Button
              className="mt-4 w-full"
              variant={review.side === "buy" ? "primary" : "navy"}
              disabled={busy}
              onClick={() => void confirmReview()}
            >
              {busy ? "Waiting on the ledger…" : attempt ? "Check fee payment" : `Confirm ${review.side}`}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

type Review = {
  side: "buy" | "sell";
  mode: "market" | "limit";
  spend: number;
  exec: number;
  limit: number;
  market: number;
  receive: number;
  needLine: boolean;
};

function Row2({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-mist">{k}</dt>
      <dd className="num font-semibold">{v}</dd>
    </div>
  );
}

function BookCard({ symbol, priceXrp }: { symbol: string; priceXrp: number }) {
  const book = useMemo(() => bookFor(symbol, priceXrp), [symbol, priceXrp]);
  const max = Math.max(...book.asks.map((l) => l.size), ...book.bids.map((l) => l.size), 1);
  return (
    <section className="border-t border-line pt-4">
      <div className="flex items-center justify-between text-xs text-mist">
        <h2 className="font-semibold tracking-brand">ORDER BOOK</h2>
        <span>Size · XRP price</span>
      </div>
      <ul className="mt-2 space-y-0.5">
        {book.asks.map((l) => (
          <Level key={`a-${l.price}`} price={l.price} size={l.size} max={max} side="ask" />
        ))}
      </ul>
      <div className="my-2 flex items-center justify-between rounded-xl bg-ice px-2 py-1.5">
        <span className="num text-sm font-semibold text-azure">{formatPx(priceXrp)}</span>
        <span className="text-2xs text-mist">mid</span>
      </div>
      <ul className="space-y-0.5">
        {book.bids.map((l) => (
          <Level key={`b-${l.price}`} price={l.price} size={l.size} max={max} side="bid" />
        ))}
      </ul>
    </section>
  );
}

function Level({ price, size, max, side }: { price: number; size: number; max: number; side: "ask" | "bid" }) {
  const width = `${Math.max(6, (size / max) * 100)}%`;
  return (
    <li className="relative h-6 overflow-hidden rounded-md">
      <span
        className={cn("absolute inset-y-0 right-0", side === "ask" ? "bg-ice" : "bg-canvas")}
        style={{ width }}
      />
      <span className="relative flex h-full items-center justify-between px-1 text-xs">
        <span className="num text-mist">{formatAmt(size)}</span>
        <span className={cn("num font-medium", side === "ask" ? "text-down" : "text-azure")}>{formatPx(price)}</span>
      </span>
    </li>
  );
}

function DetailTabs({
  symbol,
  about,
  issuer,
  supply,
  verified,
  holders,
}: {
  symbol: string;
  about: string;
  issuer: string;
  supply: number;
  verified: boolean;
  holders: number;
}) {
  const [tab, setTab] = useState<"trades" | "holders" | "feed" | "about">("trades");
  const tape = useMarket().tape.filter((t) => t.symbol === symbol).slice(0, 12);
  const meta = getMeta(symbol);
  const liveId = meta?.live ? chartId(meta) : "";
  const liveTape = useLivePrints(liveId, meta?.currency ?? "");
  return (
    <section className="border-t border-line pt-2">
      <div className="flex gap-1 overflow-x-auto border-b border-line">
        {(
          [
            ["trades", "Trades"],
            ["holders", "Holders"],
            ["feed", "Feed"],
            ["about", "About"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn("h-11 shrink-0 px-3 text-sm font-semibold", tab === id ? "border-b-2 border-azure text-ink" : "text-mist")}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === "trades" &&
        (liveId ? (
          <div>
            <p className="pt-3 text-xs text-mist">Recent buys and sells against XRP. A taker who paid XRP bought.</p>
            <ul className="divide-y divide-line">
              {!liveTape && <li className="py-6 text-sm text-mist">Pulling recent buys and sells…</li>}
              {liveTape && liveTape.prints.length === 0 && (
                <li className="py-6 text-sm text-mist">{liveTape.error ? "The tape didn't load. It will retry." : "No recent XRP trades yet."}</li>
              )}
              {liveTape?.prints.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3 text-sm">
                  <span className={cn("w-10 font-semibold capitalize", t.side === "buy" ? "text-up" : "text-down")}>{t.side}</span>
                  <span className="num">{formatAmt(t.tokenAmt)}</span>
                  <span className="num text-mist">{formatXrp(t.xrp)} XRP</span>
                  <span className="num text-xs text-faint">{t.who ? shortAddr(t.who) : "—"}</span>
                  {t.hash ? (
                    <a
                      href={`https://livenet.xrpl.org/transactions/${t.hash}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs font-semibold text-azure"
                    >
                      tx
                    </a>
                  ) : null}
                  <span className="ml-auto text-xs text-faint">
                    <Ago ts={t.ts} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {tape.length === 0 && <li className="py-6 text-sm text-mist">No prints yet.</li>}
            {tape.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-3 text-sm">
                <span className={cn("w-10 font-semibold capitalize", t.side === "buy" ? "text-azure" : "text-down")}>{t.side}</span>
                <span className="num">{formatAmt(t.tokenAmt)}</span>
                <span className="num text-mist">{formatXrp(t.xrp)} XRP</span>
                <span className="ml-auto text-xs text-faint">
                  <Ago ts={t.ts} />
                </span>
              </li>
            ))}
          </ul>
        ))}
      {tab === "holders" && (
        <p className="py-6 text-sm text-mist">
          {holders > 0 ? `${holders.toLocaleString("en-US")} holders on this token.` : "Holder count updates with the live market."}
        </p>
      )}
      {tab === "feed" && <FeedList posts={postsFor({ symbol })} empty="No posts on this token yet." />}
      {tab === "about" && (
        <div className="py-4 text-sm leading-relaxed">
          <p>{meta?.about || about}</p>
          {meta?.links && meta.links.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {meta.links.map((link) => (
                <li key={link.url}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center rounded-full border border-line px-3 text-xs font-semibold text-azure"
                  >
                    {link.title || link.type}
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl bg-canvas px-3 py-3">
            <div>
              <p className="text-xs text-mist">Issuer {verified ? "· verified" : ""}</p>
              <p className="num text-xs">{issuer}</p>
            </div>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-full hover:bg-paper"
              aria-label="Copy issuer"
              onClick={() => {
                void navigator.clipboard.writeText(issuer);
                toast.success("Issuer copied");
              }}
            >
              <Copy className="size-4" />
            </button>
          </div>
          <p className="mt-3 text-xs text-mist">
            Logo, name, and description refresh from the token file the issuer published. First Ledger writes that same file when a creator saves their token page.
          </p>
        </div>
      )}
    </section>
  );
}
