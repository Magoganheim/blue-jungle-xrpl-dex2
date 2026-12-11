import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  beginXamanSign,
  getDeskConfig,
  pollXamanSign,
  prepareTrade,
  quoteDesk,
} from "@/lib/jungle/desk";
import { formatXrp } from "@/lib/jungle/format";
import { DESK_MESSAGES, publicError } from "@/lib/jungle/messages";
import type { SignStep, TokenDetail, XamanPrompt } from "@/lib/jungle/types";
import { sanitizeHttpUrl } from "@/lib/jungle/urls";
import { submitWithWallet } from "@/lib/jungle/wallet-client";
import { useWalletDialog, useWalletStore } from "@/lib/jungle/wallet-store";

const SLIPPAGE = [
  { label: "1%", bps: 100 },
  { label: "3%", bps: 300 },
  { label: "5%", bps: 500 },
] as const;

async function waitForSign(uuid: string) {
  const started = Date.now();
  for (;;) {
    const result = await pollXamanSign({ data: { uuid } });
    if (result.status !== "pending") return result;
    if (Date.now() - started > 3 * 60 * 1000) throw new Error(DESK_MESSAGES.rejected);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export function TradeTicket({ token }: { token: TokenDetail }) {
  const address = useWalletStore((state) => state.address);
  const provider = useWalletStore((state) => state.provider);
  const setSession = useWalletStore((state) => state.setSession);
  const setOpen = useWalletDialog((state) => state.setOpen);
  const config = useQuery({ queryKey: ["desk-config"], queryFn: () => getDeskConfig() });
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amountMode, setAmountMode] = useState<"token" | "xrp">("token");
  const [orderType, setOrderType] = useState<"market" | "limit">("market");
  const [amount, setAmount] = useState("");
  const [limitPrice, setLimitPrice] = useState("");
  const [slippageBps, setSlippageBps] = useState(300);
  const [phase, setPhase] = useState<"idle" | "working" | "done">("idle");
  const [notice, setNotice] = useState<string | null>(null);
  const [xaman, setXaman] = useState<XamanPrompt | null>(null);

  const amountOk = /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(amount) && Number(amount) > 0;
  const limitOk = orderType === "market" || (/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(limitPrice) && Number(limitPrice) > 0);
  const form = {
    md5: token.md5,
    side,
    amountMode,
    amount,
    orderType,
    limitPriceXrp: orderType === "limit" ? limitPrice : undefined,
    slippageBps,
  };
  const quote = useQuery({
    queryKey: ["quote", form],
    queryFn: () => quoteDesk({ data: form }),
    enabled: amountOk && limitOk && token.priceXrp > 0,
    retry: false,
  });

  async function onSubmit() {
    setNotice(null);
    setXaman(null);
    if (!address || !provider) {
      setOpen(true);
      return;
    }
    if (!config.data?.tradingConfigured) {
      setNotice(DESK_MESSAGES.unconfigured);
      return;
    }
    setPhase("working");
    try {
      if (provider === "xaman") {
        const steps = quote.data?.steps ?? (["offer"] as SignStep[]);
        for (const step of steps) {
          const prompt = await beginXamanSign({ data: { ...form, step } });
          if (!prompt.needed || !prompt.uuid) continue;
          setXaman(prompt);
          const result = await waitForSign(prompt.uuid);
          if (result.status !== "signed") throw new Error(DESK_MESSAGES.rejected);
        }
        setXaman(null);
        setPhase("done");
        setNotice("Signed in Xaman and sent to mainnet.");
        return;
      }
      const prepared = await prepareTrade({ data: { ...form, account: address } });
      if (prepared.summary && address) setSession(provider, address);
      const txs = [prepared.fee, prepared.trust, prepared.offer].filter(
        (tx): tx is NonNullable<typeof tx> => tx != null,
      );
      for (const tx of txs) {
        await submitWithWallet(provider, config.data.walletConnectProjectId, tx);
      }
      setPhase("done");
      setNotice("Submitted to XRPL mainnet.");
    } catch (error) {
      setPhase("idle");
      setNotice(publicError(error));
    }
  }

  const xamanLink = sanitizeHttpUrl(xaman?.nextUrl ?? "");

  return (
    <section className="glow-card rounded-desk border border-border bg-surface p-4">
      <h2 className="font-display text-3xl leading-none">Trade</h2>
      <p className="mt-2 text-sm text-muted">
        Market orders are immediate-or-cancel with a slippage bound. Limit orders rest on the book.
        The first buy sets a trust line. You keep the keys.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {(["buy", "sell"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setSide(value)}
            className={`min-h-11 rounded-desk text-sm font-medium ${side === value ? (value === "buy" ? "btn-buy" : "btn-sell") : "bg-raised text-fg"}`}
          >
            {value === "buy" ? "Buy" : "Sell"}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["market", "limit"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setOrderType(value)}
            className={`min-h-11 rounded-desk border text-sm ${orderType === value ? "border-brass text-brass" : "border-border text-muted"}`}
          >
            {value === "market" ? "Market" : "Limit"}
          </button>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {(["token", "xrp"] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setAmountMode(value)}
            className={`min-h-11 flex-1 rounded-desk text-sm ${amountMode === value ? "bg-raised text-fg" : "text-muted"}`}
          >
            {value === "token" ? `${token.ticker} amount` : "XRP amount"}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-sm text-muted" htmlFor="trade-amount">
        Amount
      </label>
      <input
        id="trade-amount"
        inputMode="decimal"
        value={amount}
        onChange={(event) => setAmount(event.target.value.slice(0, 40))}
        className="mt-1 min-h-11 w-full rounded-desk border border-border bg-bg px-3 tabular-nums"
      />
      {orderType === "limit" ? (
        <>
          <label className="mt-3 block text-sm text-muted" htmlFor="limit-price">
            Limit price, XRP per token
          </label>
          <input
            id="limit-price"
            inputMode="decimal"
            value={limitPrice}
            onChange={(event) => setLimitPrice(event.target.value.slice(0, 40))}
            className="mt-1 min-h-11 w-full rounded-desk border border-border bg-bg px-3 tabular-nums"
          />
        </>
      ) : (
        <div className="mt-3 flex gap-2">
          {SLIPPAGE.map((choice) => (
            <button
              key={choice.bps}
              type="button"
              onClick={() => setSlippageBps(choice.bps)}
              className={`min-h-11 flex-1 rounded-desk border text-sm ${slippageBps === choice.bps ? "border-brass text-brass" : "border-border text-muted"}`}
            >
              Slip {choice.label}
            </button>
          ))}
        </div>
      )}
      <dl className="mt-4 grid gap-2 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Quoted price</dt>
          <dd className="tabular-nums">{formatXrp(token.priceXrp)} XRP</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted">Desk fee</dt>
          <dd className="tabular-nums text-brass">
            {quote.isFetching && !quote.data ? "…" : quote.data ? `${quote.data.feeXrp} XRP` : "—"}
          </dd>
        </div>
        {quote.data ? (
          <div className="flex justify-between gap-3">
            <dt className="text-muted">Order</dt>
            <dd className="text-right tabular-nums">
              {quote.data.tokenValue} {token.ticker}
              <span className="text-muted"> · </span>
              {quote.data.xrp} XRP
            </dd>
          </div>
        ) : null}
      </dl>
      <p className="mt-3 text-sm text-muted">
        {quote.data
          ? quote.data.steps.includes("fee")
            ? "The desk fee is signed before the order."
            : "Trades under 5 XRP have no desk fee."
          : "The desk fee is calculated when you enter an amount."}{" "}
        {side === "buy" ? "A trust line is created only if you do not already have one." : null}
      </p>
      {config.data?.deskFeeAddress ? (
        <p className="mt-1 break-all text-sm text-muted">Fee address {config.data.deskFeeAddress}</p>
      ) : null}
      <Button className="mt-4 w-full" disabled={phase === "working" || !amountOk || !limitOk} onClick={() => void onSubmit()}>
        {phase === "working" ? "Waiting for signature" : address ? `Sign ${side}` : "Connect wallet"}
      </Button>
      {xaman?.qrPng ? (
        <div className="mt-4 flex flex-col items-center gap-2">
          <img src={xaman.qrPng} alt="Xaman transaction code" className="size-44 rounded-desk bg-fg" />
          {xamanLink ? (
            <a href={xamanLink} target="_blank" rel="noopener noreferrer" className="text-sm text-brass">
              Open in Xaman
            </a>
          ) : null}
        </div>
      ) : null}
      {notice ? <p className="mt-3 text-sm text-fg">{notice}</p> : null}
      {quote.isError ? <p className="mt-2 text-sm text-clay">{publicError(quote.error)}</p> : null}
    </section>
  );
}
