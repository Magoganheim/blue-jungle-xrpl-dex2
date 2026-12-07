import { adjustBps, assertPositiveDecimal, divDecimal, mulDecimal, xrpToDrops } from "./decimal.ts";
import { deskFeeDrops } from "./fees.ts";
import { DESK_MESSAGES, DeskError } from "./messages.ts";
import type { AmountMode, OrderType, TradeSide } from "./types.ts";

export type QuoteInput = {
  side: TradeSide;
  amountMode: AmountMode;
  amount: string;
  orderType: OrderType;
  limitPriceXrp?: string;
  slippageBps?: number;
  /** xrpl.to `exch` — XRP per token. */
  priceXrp: string;
};

export type Quote = {
  tokenValue: string;
  xrpDrops: string;
  notionalDrops: bigint;
  feeDrops: bigint;
  priceUsed: string;
};

export const DEFAULT_SLIPPAGE_BPS = 300;

export function quoteTrade(input: QuoteInput): Quote {
  const slippage = input.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  if (!Number.isInteger(slippage) || slippage < 100 || slippage > 500) {
    throw new DeskError(DESK_MESSAGES.amount);
  }
  const quoted = assertPositiveDecimal(input.priceXrp);
  const priceUsed =
    input.orderType === "market"
      ? adjustBps(
          quoted,
          input.side === "buy" ? BigInt(10_000 + slippage) : BigInt(10_000 - slippage),
          10_000n,
        )
      : assertPositiveDecimal(input.limitPriceXrp ?? "");
  const amount = assertPositiveDecimal(input.amount);
  const tokenValue = input.amountMode === "token" ? amount : divDecimal(amount, priceUsed);
  const xrp = input.amountMode === "token" ? mulDecimal(tokenValue, priceUsed) : amount;
  const notionalDrops = xrpToDrops(xrp);
  return {
    tokenValue,
    xrpDrops: notionalDrops.toString(),
    notionalDrops,
    feeDrops: deskFeeDrops(notionalDrops),
    priceUsed,
  };
}
