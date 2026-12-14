import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Modal, SlipControl, TokenMark } from "@/components/dex/bits";
import { BananaMark } from "@/components/dex/banana";
import { Button } from "@/components/ui/button";
import { screenIssuer, useBanana } from "@/lib/banana";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { deskFeeXrp, FEE_DEST, slipCap, slipKeep } from "@/lib/fees";
import { formatCompactUsd, formatXrp, shortAddr } from "@/lib/format";
import { findSwap, liveMarket, tradeSettled } from "@/lib/ledger";
import { useLaunchFeed, type LaunchEvent } from "@/lib/launch-feed";
import { allTokens, useMarket } from "@/lib/market";
import { refreshHoldings } from "@/lib/wallet-assets";
import { submitConnectedList, walletName } from "@/lib/wallets";

const DAY_MS = 24 * 60 * 60 * 1000;
const CLIPS = [5, 25, 100] as const;
const IOC = 0x00020000;
const NO_RIPPLE = 0x00020000;
const JEET = "Jeet Detected, would you trust a cobra chicken?";

export function LaunchWatch() {
  const on = useDesk((s) => s.launchWatch);
  const setOn = useDesk((s) => s.setLaunchWatch);
  const hydrated = useDesk((s) => s.hydrated);
  useMarket();
  const feed = useLaunchFeed();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const fresh = launchRows(feed, now);
  const watchKey = fresh.map((token) => token.issuer).join(",");

  useEffect(() => {
    if (!on) return;
    for (const issuer of watchKey.split(",")) screenIssuer(issuer);
  }, [on, watchKey]);

  return (
    <section className="mt-4 border border-line bg-paper">
      <div className="flex items-start gap-3 px-3 py-3 sm:px-4">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={on ? "Turn off launch watch" : "Turn on launch watch"}
          disabled={!hydrated}
          onClick={() => setOn(!on)}
          className="mt-0.5 flex h-11 shrink-0 items-center"
        >
          <span className={cn("relative h-6 w-11 border", on ? "border-azure bg-azure" : "border-line bg-canvas")}>
            <span
              className={cn(
                "absolute top-0.5 size-5 bg-ink transition-transform duration-150",
                on ? "translate-x-5" : "translate-x-0.5",
              )}
            />
          </span>
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold">Launch watch</h2>
            {on && (
              <span className="inline-flex items-center gap-1.5 text-2xs font-medium tracking-brand text-azure">
                <span className="live-dot inline-block size-1.5 bg-azure" />
                LIVE
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-mist">
            {on
              ? "On. Only the last 24 hours. A new LP or a new issuer address shows up here as soon as the ledger records it. Buy is your tap, not the desk's."
              : "Alerts are off. New LPs and new issuer addresses from the last 24 hours still list here. Turn this on for a notice."}
          </p>
        </div>
      </div>
      <ul className="border-t border-line">
        {fresh.length === 0 ? (
          <li className="px-4 py-6 text-sm text-mist">No new LPs or issuers in the last 24 hours. The next one shows up here.</li>
        ) : (
          fresh.map((token) => {
            return <LaunchRow key={`${token.kind}:${token.currency}:${token.issuer}`} token={token} now={now} />;
          })
        )}
      </ul>
    </section>
  );
}

function LaunchRow({ token, now }: { token: LaunchRowModel; now: number }) {
  const [open, setOpen] = useState(false);
  const age = Math.max(0, now - token.born);
  const body = (
    <>
      <TokenMark symbol={token.symbol} />
      <BananaMark issuer={token.issuer} />
      <span className="min-w-0">
        <span className="flex items-center gap-1.5">
          <span className="truncate font-semibold">{token.symbol === "NEW" ? shortAddr(token.issuer) : token.symbol}</span>
          <span className="shrink-0 text-2xs font-medium tracking-brand text-azure">{token.kind === "lp" ? "LP" : token.kind === "issuer" ? "ISSUER" : "NEW"}</span>
          <span className="shrink-0 text-2xs font-medium text-up">{issuedLabel(age)}</span>
        </span>
        <span className="num block truncate text-2xs text-mist">
          {shortAddr(token.issuer)}
          {token.liquidityUsd > 0 ? ` · liq ${formatCompactUsd(token.liquidityUsd)}` : ""}
        </span>
      </span>
    </>
  );
  return (
    <li className="border-b border-line last:border-b-0">
      <div className="flex items-center gap-3 px-3 py-3 sm:px-4">
        {token.currency ? (
          <Link to="/token/$symbol" params={{ symbol: token.symbol }} className="flex min-w-0 flex-1 items-center gap-2">
            {body}
          </Link>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">{body}</div>
        )}
        {token.currency ? (
          <Button className="shrink-0" onClick={() => setOpen(true)}>
            Buy
          </Button>
        ) : null}
      </div>
      {token.currency ? <BuyNow open={open} token={token} onClose={() => setOpen(false)} /> : null}
    </li>
  );
}

type LaunchRowModel = {
  kind: "lp" | "issuer" | "new";
  currency: string;
  issuer: string;
  symbol: string;
  born: number;
  liquidityUsd: number;
};

function launchRows(feed: LaunchEvent[], now: number): LaunchRowModel[] {
  const out = new Map<string, LaunchRowModel>();
  for (const token of allTokens()) {
    if (!token.live || token.born == null || now - token.born >= DAY_MS || now < token.born) continue;
    out.set(`${token.currency ?? ""}:${token.issuer}`, {
      kind: "new",
      currency: token.currency ?? "",
      issuer: token.issuer,
      symbol: token.symbol,
      born: token.born,
      liquidityUsd: token.liquidityUsd,
    });
  }
  for (const row of feed) {
    if (row.kind !== "lp" && row.kind !== "issuer") continue;
    if (now - row.born >= DAY_MS || now < row.born) continue;
    const key = `${row.currency}:${row.issuer}`;
    const prev = out.get(key);
    out.set(key, {
      kind: row.kind,
      currency: row.currency,
      issuer: row.issuer,
      symbol: prev?.symbol && prev.symbol !== "NEW" ? prev.symbol : row.symbol,
      born: row.born,
      liquidityUsd: prev?.liquidityUsd ?? 0,
    });
  }
  return [...out.values()].sort((a, b) => b.born - a.born).slice(0, 20);
}

function BuyNow({ open, token, onClose }: { open: boolean; token: LaunchRowModel; onClose: () => void }) {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const report = useBanana(token.issuer);
  const [clip, setClip] = useState<(typeof CLIPS)[number]>(25);
  const [slipPct, setSlipPct] = useState(2);
  const [busy, setBusy] = useState(false);
  const fee = deskFeeXrp(clip, "buy");

  async function buy() {
    if (!linked) {
      setSignIn(true);
      return;
    }
    if (!token.currency) {
      toast.error("This token has no currency code yet.");
      return;
    }
    setBusy(true);
    try {
      const book = await liveMarket({ data: { currency: token.currency, issuer: token.issuer, account: linked.address } });
      const px = book.askXrp;
      if (!(px > 0)) {
        toast.error("The book has no ask yet.");
        return;
      }
      const lined = book.lines.some((row) => row.currency.toUpperCase() === token.currency!.toUpperCase() && row.issuer === token.issuer);
      const steps: Array<{ TransactionType: string } & Record<string, unknown>> = [];
      if (!lined) {
        steps.push({
          TransactionType: "TrustSet",
          Account: linked.address,
          Flags: NO_RIPPLE,
          LimitAmount: { currency: token.currency, issuer: token.issuer, value: "1000000000000000" },
        });
      }
      steps.push(await marketBuy(linked.address, token.currency, token.issuer, clip, px, slipPct));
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
        lined
          ? `Open ${walletNameLabel} and approve the buy${fee > 0 ? " and the desk fee" : ""}.`
          : `Open ${walletNameLabel} and approve the trust line. There is no desk fee on it.${fee > 0 ? " The buy and desk fee come next." : ""}`,
      );
      const hashes = await submitConnectedList(linked.provider, linked.address, steps, {
        userToken: linked.userToken,
        appId: linked.appId,
        topic: linked.topic,
      });
      const hash = hashes[lined ? 0 : 1] ?? hashes[0] ?? "";
      let filled = false;
      for (let i = 0; i < 8 && !filled; i++) {
        filled = (await tradeSettled({ data: { hash } })).ok;
        if (!filled) await new Promise((r) => setTimeout(r, 1500));
      }
      if (!filled) {
        toast.error("The wallet took it, but it is not on the ledger yet. Check the wallet before sending it again.");
        return;
      }
      refreshHoldings();
      toast.success(fee > 0 ? `Bought ${token.symbol}. The desk fee was a separate payment.` : `Bought ${token.symbol}`);
      onClose();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The buy was not submitted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} title={`Buy ${token.symbol}`} onClose={onClose}>
      <p className="text-sm text-mist">Market buy on the live book. You still approve it in your wallet. Nothing is sent until you do.</p>
      {report?.flagged ? <p className="mt-2 text-sm font-semibold text-down">{JEET}</p> : null}
      <div className="mt-3 grid grid-cols-3 gap-2">
        {CLIPS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setClip(n)}
            className={cn("h-11 border text-sm font-semibold", clip === n ? "border-azure bg-ice text-ink" : "border-line text-mist")}
          >
            {n} XRP
          </button>
        ))}
      </div>
      <SlipControl pct={slipPct} onChange={setSlipPct} />
      <p className="mt-3 text-sm text-mist">
        Desk fee {formatXrp(fee, 6)} XRP (0.18%, max 4). Buys under 5 XRP pay none. The buy cancels if the price moves more than {Number.isInteger(slipPct) ? slipPct : slipPct.toFixed(1)}%.
      </p>
      <Button className="mt-4 w-full" disabled={busy} onClick={() => void buy()}>
        {busy ? "Waiting for your wallet…" : linked ? `Buy ${clip} XRP of ${token.symbol}` : "Connect to buy"}
      </Button>
    </Modal>
  );
}

async function marketBuy(account: string, currency: string, issuer: string, spend: number, px: number, slipPct: number) {
  const keep = slipKeep(slipPct);
  const tokens = (spend / px) * keep;
  const amount = iou(tokens);
  const found = await findSwap({ data: { from: account, currency, issuer, side: "buy", amount } });
  const need = typeof found.source === "string" && /^\d+$/.test(found.source) ? Number(found.source) : 0;
  if (found.paths.length && need > 0 && need <= Math.round(spend * 1_000_000 * slipCap(slipPct))) {
    return {
      TransactionType: "Payment" as const,
      Account: account,
      Destination: account,
      Amount: { currency, issuer, value: amount },
      SendMax: String(Math.round(spend * 1_000_000)),
      Paths: found.paths,
    };
  }
  return {
    TransactionType: "OfferCreate" as const,
    Account: account,
    Flags: IOC,
    TakerGets: String(Math.round(spend * 1_000_000)),
    TakerPays: { currency, issuer, value: amount },
  };
}

function iou(n: number) {
  if (!(n > 0) || !Number.isFinite(n)) throw new Error("Amount is too small.");
  const text = n.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  if (!/^\d+(\.\d+)?$/.test(text) || text === "0") throw new Error("Amount is too small.");
  return text;
}

function issuedLabel(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "JUST ISSUED";
  if (s < 60) return `${s}s AGO`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m AGO`;
  return `${Math.floor(m / 60)}h AGO`;
}
