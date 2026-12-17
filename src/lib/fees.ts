export const DESK_FEE_RATE = 0.0018;
export const DESK_FEE_CAP_XRP = 4;
export const DESK_FEE_FREE_BUY_XRP = 5;
export const FEE_DEST = "rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB";
export const TRADE_FEE_DROPS = "100000";
export const DEFAULT_SLIP_PCT = 2;

/** 0.1% to 50%, one decimal. Bad input falls back to 2%. */
export function clampSlipPct(value: number) {
  if (!Number.isFinite(value) || !(value > 0)) return DEFAULT_SLIP_PCT;
  const clamped = Math.min(50, Math.max(0.1, value));
  return Math.round(clamped * 10) / 10;
}

/** Share of the quoted amount a market order will still accept. 2% → 0.98. */
export function slipKeep(pct: number) {
  return 1 - clampSlipPct(pct) / 100;
}

/** How far a path quote may sit past the amount you typed. 2% → 1.02. */
export function slipCap(pct: number) {
  return 1 + clampSlipPct(pct) / 100;
}

export function deskFeeXrp(notionalXrp: number, side?: "buy" | "sell") {
  if (!(notionalXrp > 0) || !Number.isFinite(notionalXrp)) return 0;
  if (side === "buy" && notionalXrp < DESK_FEE_FREE_BUY_XRP) return 0;
  const capped = Math.min(DESK_FEE_CAP_XRP, notionalXrp * DESK_FEE_RATE);
  const drops = Math.round(capped * 1_000_000);
  if (drops <= 0) return 0;
  return Math.min(DESK_FEE_CAP_XRP, drops / 1_000_000);
}

export function xrpToDrops(xrp: number) {
  return String(Math.round(xrp * 1_000_000));
}

/** Desk fee on an NFT marketplace sale: 0.18% of the XRP price, capped at 4 XRP. */
export function nftSaleFeeDrops(priceDrops: string) {
  if (!/^\d+$/.test(priceDrops) || priceDrops === "0") return "0";
  const fee = deskFeeXrp(Number(priceDrops) / 1_000_000, "sell");
  if (!(fee > 0)) return "0";
  return xrpToDrops(fee);
}

export function crosses(input: {
  mode: "market" | "limit";
  side: "buy" | "sell";
  limitXrp: number;
  marketPrice: number;
}) {
  return (
    input.mode === "market" ||
    (input.side === "buy" ? input.limitXrp >= input.marketPrice - 1e-12 : input.limitXrp <= input.marketPrice + 1e-12)
  );
}

export function feeDueNow(input: {
  mode: "market" | "limit";
  side: "buy" | "sell";
  spend: number;
  execPrice: number;
  limitXrp: number;
  marketPrice: number;
}) {
  if (!crosses(input)) return 0;
  const notional = input.side === "buy" ? input.spend : input.spend * input.execPrice;
  return deskFeeXrp(notional, input.side);
}

export function orderFeeXrp(order: { side: "buy" | "sell"; escrowXrp: number; tokenAmount: number; limitXrp: number }) {
  const notional = order.side === "buy" ? order.escrowXrp : order.tokenAmount * order.limitXrp;
  return deskFeeXrp(notional, order.side);
}

const TF_ALL_OR_NOTHING = 0x00010000;
const TF_INNER_BATCH = 0x40000000;

type TxJson = { TransactionType: string } & Record<string, unknown>;

/** One outer Batch: the trade (and a trust line, if needed) plus a separate fee payment. All apply, or none do. */
export function batchTrade(input: {
  account: string;
  sequence: number;
  trades: TxJson[];
  feeDrops: string;
}): TxJson {
  if (!Number.isInteger(input.sequence) || input.sequence <= 0) throw new Error("Could not read the wallet sequence.");
  if (!/^\d+$/.test(input.feeDrops) || input.feeDrops === "0") throw new Error("Desk fee is too small to batch.");
  const inners: TxJson[] = [
    ...input.trades,
    {
      TransactionType: "Payment",
      Destination: FEE_DEST,
      Amount: input.feeDrops,
    },
  ];
  if (inners.length < 2 || inners.length > 8) throw new Error("Could not build the trade batch.");
  return {
    TransactionType: "Batch",
    Account: input.account,
    Flags: TF_ALL_OR_NOTHING,
    Sequence: input.sequence,
    RawTransactions: inners.map((tx, index) => {
      const flags = (typeof tx.Flags === "number" ? tx.Flags : 0) | TF_INNER_BATCH;
      return {
        RawTransaction: {
          ...tx,
          Account: input.account,
          Flags: flags,
          Sequence: input.sequence + 1 + index,
          Fee: "0",
          SigningPubKey: "",
        },
      };
    }),
  };
}

/** Batch Joey can number itself. Sequence is left out so the wallet fills it and still opens the approval. */
export function walletBatch(account: string, trades: TxJson[]): TxJson {
  if (trades.length < 2 || trades.length > 8) throw new Error("Could not build the trade batch.");
  return {
    TransactionType: "Batch",
    Account: account,
    Flags: TF_ALL_OR_NOTHING,
    RawTransactions: trades.map((tx) => ({
      RawTransaction: {
        ...tx,
        Account: account,
        Flags: (typeof tx.Flags === "number" ? tx.Flags : 0) | TF_INNER_BATCH,
        Fee: "0",
        SigningPubKey: "",
      },
    })),
  };
}
