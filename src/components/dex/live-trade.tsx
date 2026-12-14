import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SlipControl } from "@/components/dex/bits";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { deskFeeXrp, FEE_DEST, slipCap, slipKeep } from "@/lib/fees";
import { formatAmt, formatPx, formatUsd, formatXrp, shortAddr } from "@/lib/format";
import { findSwap, liveMarket, tradeSettled } from "@/lib/ledger";
import { useMarket } from "@/lib/market";
import { refreshHoldings, useWalletAssets } from "@/lib/wallet-assets";
import { submitConnectedList, walletName } from "@/lib/wallets";

const IOC = 0x00020000;
const NO_RIPPLE = 0x00020000;

type Mode = "market" | "limit";
type Level = { priceXrp: number; token: number; xrp: number };
type OpenOffer = { seq: number; side: "buy" | "sell"; priceXrp: number; token: number; xrp: number };

export function LiveTrade({
  symbol,
  currency,
  issuer,
}: {
  symbol: string;
  currency: string;
  issuer: string;
}) {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const assets = useWalletAssets();
  const xrpUsd = useMarket().xrpUsd;
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [mode, setMode] = useState<Mode>("market");
  const [spend, setSpend] = useState("");
  const [limit, setLimit] = useState("");
  const [ask, setAsk] = useState(0);
  const [bid, setBid] = useState(0);
  const [bookXrp, setBookXrp] = useState(0);
  const [bookHeld, setBookHeld] = useState(0);
  const [lined, setLined] = useState(false);
  const [asks, setAsks] = useState<Level[]>([]);
  const [bids, setBids] = useState<Level[]>([]);
  const [offers, setOffers] = useState<OpenOffer[]>([]);
  const [slipPct, setSlipPct] = useState(2);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let on = true;
    let warned = false;
    async function load() {
      try {
        const book = await liveMarket({ data: { currency, issuer, account: linked?.address ?? "" } });
        if (!on) return;
        setAsk(book.askXrp);
        setBid(book.bidXrp);
        setBookXrp(book.xrp);
        setAsks(book.asks ?? []);
        setBids(book.bids ?? []);
        setOffers(book.offers ?? []);
        const line = book.lines.find((row) => row.currency.toUpperCase() === currency.toUpperCase() && row.issuer === issuer);
        setBookHeld(line?.balance ?? 0);
        setLined(Boolean(line));
      } catch {
        if (on && !warned) {
          warned = true;
          toast.error("The mainnet book did not answer.");
        }
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => {
      on = false;
      window.clearInterval(timer);
    };
  }, [currency, issuer, linked?.address, busy]);

  const live = assets.at > 0 && assets.address === linked?.address;
  const tokenLine = live ? assets.lines.find((row) => row.currency === currency.toUpperCase() && row.issuer === issuer) : undefined;
  const xrp = live ? assets.xrp : bookXrp;
  const held = tokenLine ? tokenLine.balance : bookHeld;
  const mark = ask > 0 ? ask : bid;
  const heldXrp = held > 0 && mark > 0 ? held * mark : 0;
  const heldUsd = heldXrp > 0 && xrpUsd > 0 ? heldXrp * xrpUsd : 0;
  const heldLine = !linked
    ? ""
    : `Held ${formatAmt(held)} ${symbol}${heldXrp > 0 ? ` · ${formatXrp(heldXrp)} XRP` : ""}${heldUsd > 0 ? ` · ${formatUsd(heldUsd)}` : ""}`;

  const spendN = Number(spend);
  const marketPx = side === "buy" ? ask : bid;
  const limitN = Number(limit) || marketPx;
  const px = mode === "market" ? marketPx : limitN;
  const receive = spendN > 0 && px > 0 ? (side === "buy" ? spendN / px : spendN * px) : 0;
  const notional = side === "buy" ? spendN : receive;
  const fee = spendN > 0 && px > 0 ? deskFeeXrp(notional, side) : 0;

  function setTradePct(p: number) {
    if (side === "sell") {
      setSpend(fieldAmt(held * p));
      return;
    }
    const room = Math.max(0, xrp - 0.02);
    const slice = room * p;
    const headroom = p === 1 ? deskFeeXrp(slice, "buy") : 0;
    setSpend(fieldAmt(Math.max(0, slice - headroom)));
  }

  function pickLevel(bookSide: "ask" | "bid", priceXrp: number, cumXrp: number, cumToken: number) {
    setMode("limit");
    setLimit(fieldAmt(priceXrp));
    if (bookSide === "ask") {
      setSide("buy");
      setSpend(fieldAmt(cumXrp));
      return;
    }
    setSide("sell");
    setSpend(fieldAmt(cumToken));
  }

  async function cancelOffer(seq: number) {
    if (!linked) {
      setSignIn(true);
      return;
    }
    setBusy(true);
    try {
      toast(`Open ${walletName(linked.provider)} and approve the cancel.`);
      await submitConnectedList(
        linked.provider,
        linked.address,
        [{ TransactionType: "OfferCancel", Account: linked.address, OfferSequence: seq }],
        { userToken: linked.userToken, appId: linked.appId, topic: linked.topic },
      );
      toast.success("That order is off the book once the ledger validates it.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The cancel was not submitted.");
    } finally {
      setBusy(false);
    }
  }

  async function trade() {
    if (!linked) {
      setSignIn(true);
      return;
    }
    if (!(spendN > 0) || !(px > 0)) {
      toast.error("Enter an amount. The book has no price yet.");
      return;
    }
    if (side === "buy" && live && spendN + fee > xrp + 1e-8) {
      toast.error("That is more XRP than this wallet can spend.");
      return;
    }
    if (side === "sell" && (live || bookHeld > 0) && spendN > held + 1e-8) {
      toast.error(`This wallet holds ${formatAmt(held)} ${symbol}.`);
      return;
    }
    setBusy(true);
    try {
      const cross = mode === "market" || (side === "buy" ? ask > 0 && limitN >= ask * 0.999 : bid > 0 && limitN <= bid * 1.001);
      const order = mode === "market" ? await marketOrder() : limitOffer(cross);
      const steps: Array<{ TransactionType: string } & Record<string, unknown>> = [];
      const needLine = side === "buy" && !lined && !tokenLine;
      if (needLine) {
        steps.push({
          TransactionType: "TrustSet",
          Account: linked.address,
          Flags: NO_RIPPLE,
          LimitAmount: { currency, issuer, value: "1000000000000000" },
        });
      }
      steps.push(order);
      if (fee > 0) {
        steps.push({
          TransactionType: "Payment",
          Account: linked.address,
          Destination: FEE_DEST,
          Amount: String(Math.round(fee * 1_000_000)),
        });
      }
      const walletNameLabel = walletName(linked.provider);
      toast(
        needLine
          ? `Open ${walletNameLabel} and approve the trust line. There is no desk fee on it.${fee > 0 ? " The trade and desk fee come next." : ""}`
          : `Open ${walletNameLabel} and approve the trade${fee > 0 ? " and the desk fee" : ""}.`,
      );
      const hashes = await submitConnectedList(linked.provider, linked.address, steps, {
        userToken: linked.userToken,
        appId: linked.appId,
        topic: linked.topic,
      });
      const hash = hashes[needLine ? 1 : 0] ?? hashes[0] ?? "";
      let filled = false;
      for (let i = 0; i < 8 && !filled; i++) {
        const checked = await tradeSettled({ data: { hash } });
        filled = checked.ok;
        if (!filled) await new Promise((r) => setTimeout(r, 1500));
      }
      if (!filled) {
        toast.error("The wallet took it, but it is not on the ledger yet. Check the wallet before sending it again.");
        return;
      }
      if (needLine) setLined(true);
      setSpend("");
      refreshHoldings();
      const done = mode === "market" || cross ? `${side === "buy" ? "Bought" : "Sold"} ${symbol}` : "Limit is on the ledger";
      toast.success(fee > 0 ? `${done}. The desk fee was a separate payment.` : done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The trade was not submitted.");
    } finally {
      setBusy(false);
    }
  }

  async function marketOrder() {
    const slip = slipKeep(slipPct);
    const cap = slipCap(slipPct);
    if (side === "buy") {
      const tokens = (spendN / px) * slip;
      const amount = iou(tokens);
      const found = await findSwap({ data: { from: linked!.address, currency, issuer, side: "buy", amount } });
      const need = sourceDrops(found.source);
      if (found.paths.length && need > 0 && need <= Math.round(spendN * 1_000_000 * cap)) {
        return {
          TransactionType: "Payment",
          Account: linked!.address,
          Destination: linked!.address,
          Amount: { currency, issuer, value: amount },
          SendMax: String(Math.round(spendN * 1_000_000)),
          Paths: found.paths,
        };
      }
    } else {
      const drops = Math.max(1, Math.round(spendN * px * slip * 1_000_000));
      const found = await findSwap({ data: { from: linked!.address, currency, issuer, side: "sell", amount: String(drops) } });
      const need = sourceIou(found.source);
      if (found.paths.length && need > 0 && need <= spendN * cap) {
        return {
          TransactionType: "Payment",
          Account: linked!.address,
          Destination: linked!.address,
          Amount: String(drops),
          SendMax: { currency, issuer, value: iou(spendN) },
          Paths: found.paths,
        };
      }
    }
    return limitOffer(true);
  }

  function limitOffer(cross: boolean) {
    const slip = mode === "market" ? slipKeep(slipPct) : 1;
    return side === "buy"
      ? {
          TransactionType: "OfferCreate" as const,
          Account: linked!.address,
          Flags: cross ? IOC : undefined,
          TakerGets: String(Math.round(spendN * 1_000_000)),
          TakerPays: { currency, issuer, value: iou((spendN / px) * slip) },
        }
      : {
          TransactionType: "OfferCreate" as const,
          Account: linked!.address,
          Flags: cross ? IOC : undefined,
          TakerPays: String(Math.round(spendN * px * slip * 1_000_000)),
          TakerGets: { currency, issuer, value: iou(spendN) },
        };
  }

  return (
    <section className="border-t border-line pt-4">
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="order-1 lg:order-2">
      <p className="text-2xs font-semibold tracking-brand text-azure">MAINNET</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Balance label="Spendable XRP" value={xrp > 0 ? formatXrp(xrp, 4) : "—"} />
        <Balance label={`${symbol} held`} value={formatAmt(held)} />
      </div>
      <div className="mt-3 grid grid-cols-2 rounded-full bg-ice p-1">
        {(["buy", "sell"] as const).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setSide(s);
              setSpend("");
            }}
            className={cn("h-10 rounded-full text-sm font-semibold capitalize", side === s ? (s === "buy" ? "bg-azure text-canvas" : "bg-navy text-ink") : "text-mist")}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-4 text-sm font-semibold">
        {(
          [
            ["market", "Market"],
            ["limit", "Limit"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setMode(id);
              setSpend("");
            }}
            className={cn("h-9 shrink-0", mode === id ? "text-azure" : "text-mist")}
          >
            {label}
            {mode === id && <span className="mt-1 block h-0.5 rounded-full bg-azure" />}
          </button>
        ))}
      </div>
      {mode === "limit" && (
        <label className="mt-3 block text-xs text-mist">
          Limit price (XRP)
          <input
            inputMode="decimal"
            value={limit}
            placeholder={formatPx(marketPx)}
            onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))}
            className="num mt-1 h-12 w-full rounded-2xl border border-line bg-canvas px-3 text-base outline-none focus:border-azure"
          />
        </label>
      )}
      <AmountField
        label="You pay"
        aside={side === "buy" ? heldLine : ""}
        value={spend}
        onChange={setSpend}
        unit={side === "buy" ? "XRP" : symbol}
      />
      <div className="mt-2 flex gap-2">
        {[0.25, 0.5, 0.75, 1].map((p) => (
          <button key={p} type="button" onClick={() => setTradePct(p)} className="h-8 flex-1 rounded-full bg-ice text-xs font-semibold text-azure">
            {p === 1 ? "Max" : `${p * 100}%`}
          </button>
        ))}
      </div>
      {mode === "market" ? <SlipControl pct={slipPct} onChange={setSlipPct} /> : null}
      <div className="mt-3 rounded-2xl bg-canvas px-3 py-3">
        <div className="flex items-center justify-between text-xs text-mist">
          <span>You receive</span>
          <span className="num text-sm font-semibold text-ink">
            {receive > 0 ? formatAmt(receive) : "—"} {side === "buy" ? symbol : "XRP"}
          </span>
        </div>
        {mode === "market" && receive > 0 ? (
          <div className="mt-1 flex items-center justify-between text-2xs text-faint">
            <span>Minimum</span>
            <span className="num">
              {formatAmt(receive * slipKeep(slipPct))} {side === "buy" ? symbol : "XRP"}
            </span>
          </div>
        ) : null}
        <p className="mt-1 text-2xs text-faint">
          Ask {ask > 0 ? formatPx(ask) : "—"} · bid {bid > 0 ? formatPx(bid) : "—"}.{" "}
          {mode === "market"
            ? `Market orders take the book, with ${Number.isInteger(slipPct) ? slipPct : slipPct.toFixed(1)}% slippage, and cancel if they do not cross.`
            : "This limit rests until the book reaches your price."}{" "}
          Desk fee {fee > 0 ? formatXrp(fee, 6) : "0"} XRP (0.18%, max 4). Buys under 5 XRP pay none. It is its own payment to {shortAddr(FEE_DEST)}, shown in your wallet next to the trade.{" "}
          {side === "buy" && !lined && !tokenLine ? "The first buy also asks you to set the trust line, which locks 0.2 XRP." : ""}
        </p>
      </div>
      <p className="mt-2 text-xs text-mist">
        {lined || tokenLine ? <span className="text-azure">Trust line open</span> : <span>No trust line</span>}
        {live ? <span> · wallet balances are live</span> : linked ? <span> · reading the wallet…</span> : null}
      </p>
      <Button className="mt-3 w-full" variant={side === "buy" ? "primary" : "navy"} disabled={busy} onClick={() => void trade()}>
        {busy ? "Waiting for your wallet…" : !linked ? "Connect wallet" : `Sign ${side}`}
      </Button>
        </div>
        <div className="order-2 lg:order-1">
          <OrderBook
            symbol={symbol}
            asks={asks}
            bids={bids}
            offers={offers}
            busy={busy}
            onPick={pickLevel}
            onCancel={(seq) => void cancelOffer(seq)}
          />
        </div>
      </div>
    </section>
  );
}

function Balance({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-line bg-canvas px-2 py-2">
      <p className="truncate text-2xs text-faint">{label}</p>
      <p className="num mt-0.5 truncate text-sm font-semibold">{value}</p>
    </div>
  );
}

function OrderBook({
  symbol,
  asks,
  bids,
  offers,
  busy,
  onPick,
  onCancel,
}: {
  symbol: string;
  asks: Level[];
  bids: Level[];
  offers: OpenOffer[];
  busy: boolean;
  onPick: (bookSide: "ask" | "bid", priceXrp: number, cumXrp: number, cumToken: number) => void;
  onCancel: (seq: number) => void;
}) {
  const askCum = running(asks);
  const bidCum = running(bids);
  const askRows = [...asks].map((level, index) => ({ level, cum: askCum[index] })).reverse();
  const max = Math.max(askCum.at(-1)?.xrp ?? 0, bidCum.at(-1)?.xrp ?? 0, 1);
  const spread = asks[0] && bids[0] && asks[0].priceXrp > 0 ? ((asks[0].priceXrp - bids[0].priceXrp) / asks[0].priceXrp) * 100 : 0;
  return (
    <div className="border border-line bg-paper">
      <div className="flex items-baseline justify-between gap-2 px-3 py-2">
        <p className="text-sm font-semibold">Order book</p>
        <p className="text-2xs text-faint">Tap a row to set the limit</p>
      </div>
      <div className="grid grid-cols-[1.15fr_1fr_1fr] px-3 pb-1 text-2xs text-faint">
        <span>Price</span>
        <span className="text-right">{symbol}</span>
        <span className="text-right">Total XRP</span>
      </div>
      {asks.length === 0 && bids.length === 0 ? (
        <p className="px-3 py-6 text-sm text-mist">No resting orders on this book yet.</p>
      ) : (
        <div className="max-h-80 overflow-y-auto">
          {askRows.map(({ level, cum }) => (
            <BookRow key={`a-${level.priceXrp}-${level.token}`} tone="down" level={level} cumXrp={cum.xrp} width={(cum.xrp / max) * 100} onClick={() => onPick("ask", level.priceXrp, level.xrp, level.token)} />
          ))}
          <p className="num border-y border-line bg-canvas px-3 py-1.5 text-center text-xs text-mist">
            {asks[0] && bids[0] ? `Spread ${formatPx(asks[0].priceXrp - bids[0].priceXrp)} · ${spread.toFixed(2)}%` : "Spread —"}
          </p>
          {bids.map((level, index) => (
            <BookRow
              key={`b-${level.priceXrp}-${level.token}`}
              tone="up"
              level={level}
              cumXrp={bidCum[index].xrp}
              width={(bidCum[index].xrp / max) * 100}
              onClick={() => onPick("bid", level.priceXrp, level.xrp, level.token)}
            />
          ))}
        </div>
      )}
      <div className="border-t border-line px-3 py-2">
        <p className="text-xs font-semibold">Your orders</p>
        {offers.length === 0 ? (
          <p className="mt-1 text-xs text-mist">None on this book. A limit that does not cross rests here until it fills or you cancel it.</p>
        ) : (
          <ul className="mt-1">
            {offers.map((offer) => (
              <li key={offer.seq} className="flex items-center justify-between gap-2 py-1 text-xs">
                <span className={offer.side === "buy" ? "text-up" : "text-down"}>{offer.side}</span>
                <span className="num">{formatPx(offer.priceXrp)}</span>
                <span className="num text-mist">
                  {formatAmt(offer.token)} · {formatXrp(offer.xrp, 4)} XRP
                </span>
                <button type="button" disabled={busy} onClick={() => onCancel(offer.seq)} className="font-semibold text-azure disabled:opacity-40">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function BookRow({
  tone,
  level,
  cumXrp,
  width,
  onClick,
}: {
  tone: "up" | "down";
  level: Level;
  cumXrp: number;
  width: number;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="relative grid w-full grid-cols-[1.15fr_1fr_1fr] px-3 py-1 text-left text-xs hover:bg-ice">
      <span className={cn("absolute inset-y-0 right-0", tone === "down" ? "bg-down/10" : "bg-up/10")} style={{ width: `${Math.min(100, width)}%` }} />
      <span className={cn("num relative", tone === "down" ? "text-down" : "text-up")}>{formatPx(level.priceXrp)}</span>
      <span className="num relative text-right">{formatAmt(level.token)}</span>
      <span className="num relative text-right text-mist">{formatXrp(cumXrp, 2)}</span>
    </button>
  );
}

function running(levels: Level[]) {
  let token = 0;
  let xrp = 0;
  return levels.map((level) => {
    token += level.token;
    xrp += level.xrp;
    return { token, xrp };
  });
}

function AmountField({
  label,
  aside,
  value,
  onChange,
  unit,
  hint,
}: {
  label: string;
  aside?: string;
  value: string;
  onChange: (value: string) => void;
  unit: string;
  hint?: string;
}) {
  return (
    <label className="mt-3 block text-xs text-mist">
      <span className="flex items-baseline justify-between gap-3">
        <span>{label}</span>
        {aside ? <span className="num truncate text-right text-2xs text-faint">{aside}</span> : null}
      </span>
      <div className="mt-1 flex h-12 items-center rounded-2xl border border-line bg-canvas px-3 focus-within:border-azure">
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
          placeholder="0"
          className="num h-full min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <span className="text-sm font-semibold text-ink">{unit}</span>
      </div>
      {hint ? <span className="mt-1 block text-2xs text-faint">{hint}</span> : null}
    </label>
  );
}

function fieldAmt(n: number) {
  if (!(n > 0) || !Number.isFinite(n)) return "";
  const text = n.toPrecision(8);
  if (!text.includes("e") && !text.includes("E")) return text.replace(/\.?0+$/, "");
  return trimRaw(iou(n));
}

function sourceDrops(source: unknown) {
  return typeof source === "string" && /^\d+$/.test(source) ? Number(source) : 0;
}

function sourceIou(source: unknown) {
  if (!source || typeof source !== "object") return 0;
  const n = Number((source as { value?: string }).value);
  return Number.isFinite(n) ? n : 0;
}

function trimRaw(raw: string) {
  return raw.replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

function iou(n: number) {
  if (!(n > 0) || !Number.isFinite(n)) throw new Error("Amount is too small.");
  const raw = n.toPrecision(12);
  const match = /^(\d+(?:\.\d+)?)e([+-]?\d+)$/i.exec(raw);
  let text = raw;
  if (match) {
    const digits = match[1].replace(".", "");
    const exp = Number(match[2]);
    const dot = match[1].includes(".") ? match[1].indexOf(".") : match[1].length;
    const shift = exp + dot - 1;
    if (shift >= digits.length - 1) text = digits + "0".repeat(shift - (digits.length - 1));
    else if (shift < 0) text = `0.${"0".repeat(-shift - 1)}${digits}`;
    else text = `${digits.slice(0, shift + 1)}.${digits.slice(shift + 1)}`;
  }
  text = text.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  if (!/^\d+(\.\d+)?$/.test(text) || text === "0") throw new Error("Amount is too small.");
  return text;
}
