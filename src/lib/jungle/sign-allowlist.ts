import { isValidClassicAddress } from "xrpl";
import { assertIouValue, dropsToXrpString } from "./decimal.ts";
import { FEE_CAP_DROPS } from "./fees.ts";
import { DESK_MESSAGES, DeskError } from "./messages.ts";
import type { Quote } from "./quote.ts";
import { saneTrustLimit } from "./trust-limit.ts";
import type { JsonValue, OrderType, SignStep, TradeSide } from "./types.ts";

/** OfferCreate immediate-or-cancel. Same bit as TrustSet tfSetNoRipple. */
export const TF_IMMEDIATE_OR_CANCEL = 131072;
export const TF_SET_NO_RIPPLE = 131072;

const CURRENCY3 = /^[A-Z0-9]{3}$/;
const CURRENCY40 = /^[0-9A-F]{40}$/;
const DROPS = /^[1-9]\d{0,15}$/;

export type AllowlistContext = {
  account: string;
  feeAddress: string;
};

export type OfferSpec = {
  kind: "offerCreate";
  side: TradeSide;
  orderType: OrderType;
  currency: string;
  issuer: string;
  tokenValue: string;
  xrpDrops: string;
};

export type TrustSpec = {
  kind: "trustSet";
  currency: string;
  issuer: string;
  /** Buy size the line must cover. The limit itself is computed here. */
  tokenAmount: string;
};

export type FeeSpec = {
  kind: "feePayment";
  drops: string;
};

export type BuiltTx = { [key: string]: JsonValue };

function assertAccount(address: string, label: "account" | "issuer" | "fee"): string {
  if (!isValidClassicAddress(address)) throw new DeskError(DESK_MESSAGES.amount);
  if (label === "account") return address;
  return address;
}

export function assertCurrency(currency: string): string {
  const trimmed = currency.trim();
  if (CURRENCY3.test(trimmed) && trimmed !== "XRP") return trimmed;
  const hex = trimmed.toUpperCase();
  if (CURRENCY40.test(hex)) return hex;
  throw new DeskError(DESK_MESSAGES.amount);
}

function assertContext(ctx: AllowlistContext): AllowlistContext {
  const account = assertAccount(ctx.account, "account");
  const feeAddress = assertAccount(ctx.feeAddress, "fee");
  if (account === feeAddress) throw new DeskError(DESK_MESSAGES.unconfigured);
  return { account, feeAddress };
}

function iou(currency: string, issuer: string, value: string, account: string) {
  const code = assertCurrency(currency);
  if (!isValidClassicAddress(issuer) || issuer === account) {
    throw new DeskError(DESK_MESSAGES.amount);
  }
  return { currency: code, issuer, value: assertIouValue(value) };
}

function assertDrops(drops: string, cap: bigint): string {
  if (!DROPS.test(drops)) throw new DeskError(DESK_MESSAGES.amount);
  const value = BigInt(drops);
  if (value <= 0n || value > cap) throw new DeskError(DESK_MESSAGES.amount);
  return value.toString();
}

export function buildAllowedTransaction(
  spec: OfferSpec | TrustSpec | FeeSpec,
  ctx: AllowlistContext,
): BuiltTx {
  const safe = assertContext(ctx);
  if (spec.kind === "feePayment") {
    return {
      TransactionType: "Payment",
      Account: safe.account,
      Destination: safe.feeAddress,
      Amount: assertDrops(spec.drops, FEE_CAP_DROPS),
    };
  }
  if (spec.kind === "trustSet") {
    const amount = iou(spec.currency, spec.issuer, "1", safe.account);
    return {
      TransactionType: "TrustSet",
      Account: safe.account,
      Flags: TF_SET_NO_RIPPLE,
      LimitAmount: {
        currency: amount.currency,
        issuer: amount.issuer,
        value: saneTrustLimit(spec.tokenAmount),
      },
    };
  }
  const asset = iou(spec.currency, spec.issuer, spec.tokenValue, safe.account);
  const drops = assertDrops(spec.xrpDrops, 100_000_000n * 1_000_000n);
  const tx: BuiltTx = {
    TransactionType: "OfferCreate",
    Account: safe.account,
    TakerPays: spec.side === "buy" ? { ...asset } : drops,
    TakerGets: spec.side === "buy" ? drops : { ...asset },
  };
  if (spec.orderType === "market") tx.Flags = TF_IMMEDIATE_OR_CANCEL;
  return tx;
}

const KINDS = new Set(["offerCreate", "trustSet", "feePayment"]);

/**
 * Client `txJson`, `appId`, `userToken`, `account`, and `destination` are ignored.
 * The transaction is built only from the allowlisted kind and the server context.
 */
export function buildFromUntrusted(body: Record<string, unknown>, ctx: AllowlistContext): BuiltTx {
  const kind = body.kind;
  if (typeof kind !== "string" || !KINDS.has(kind)) throw new DeskError(DESK_MESSAGES.amount);
  if (kind === "feePayment") {
    return buildAllowedTransaction(
      { kind: "feePayment", drops: String(body.drops ?? "") },
      ctx,
    );
  }
  if (kind === "trustSet") {
    return buildAllowedTransaction(
      {
        kind: "trustSet",
        currency: String(body.currency ?? ""),
        issuer: String(body.issuer ?? ""),
        tokenAmount: String(body.tokenAmount ?? ""),
      },
      ctx,
    );
  }
  return buildAllowedTransaction(
    {
      kind: "offerCreate",
      side: body.side === "sell" ? "sell" : "buy",
      orderType: body.orderType === "limit" ? "limit" : "market",
      currency: String(body.currency ?? ""),
      issuer: String(body.issuer ?? ""),
      tokenValue: String(body.tokenValue ?? ""),
      xrpDrops: String(body.xrpDrops ?? ""),
    },
    ctx,
  );
}

export function transactionsFromQuote(
  quote: Quote,
  spec: {
    side: TradeSide;
    orderType: OrderType;
    currency: string;
    issuer: string;
    needsTrust: boolean;
  },
  ctx: AllowlistContext,
): { offer: BuiltTx; trust: BuiltTx | null; fee: BuiltTx | null; steps: SignStep[] } {
  const offer = buildAllowedTransaction(
    {
      kind: "offerCreate",
      side: spec.side,
      orderType: spec.orderType,
      currency: spec.currency,
      issuer: spec.issuer,
      tokenValue: quote.tokenValue,
      xrpDrops: quote.xrpDrops,
    },
    ctx,
  );
  const trust =
    spec.needsTrust && spec.side === "buy"
      ? buildAllowedTransaction(
          {
            kind: "trustSet",
            currency: spec.currency,
            issuer: spec.issuer,
            tokenAmount: quote.tokenValue,
          },
          ctx,
        )
      : null;
  const fee =
    quote.feeDrops > 0n
      ? buildAllowedTransaction(
          { kind: "feePayment", drops: quote.feeDrops.toString() },
          ctx,
        )
      : null;
  const steps: SignStep[] = [];
  if (fee) steps.push("fee");
  if (trust) steps.push("trust");
  steps.push("offer");
  return { offer, trust, fee, steps };
}

export function feeXrpString(drops: bigint): string {
  return dropsToXrpString(drops);
}

const AUTO_FIELDS = new Set([
  "Fee",
  "Sequence",
  "LastLedgerSequence",
  "SigningPubKey",
  "TxnSignature",
  "NetworkID",
]);

/** Autofill may add ledger fields. It may not change the economic payload. */
export function assertAutofillPreserved(before: BuiltTx, after: BuiltTx, ctx: AllowlistContext): void {
  const safe = assertContext(ctx);
  if (after.Account !== safe.account) throw new DeskError();
  if (after.TransactionType !== before.TransactionType) throw new DeskError();
  if (after.TransactionType === "Payment" && after.Destination !== safe.feeAddress) {
    throw new DeskError();
  }
  if (after.NetworkID != null && Number(after.NetworkID) !== 0) throw new DeskError();
  if (after.Fee != null) {
    const fee = String(after.Fee);
    if (!/^\d+$/.test(fee) || BigInt(fee) > 1_000_000n) throw new DeskError();
  }
  for (const key of Object.keys(after)) {
    if (AUTO_FIELDS.has(key)) continue;
    if (JSON.stringify(after[key]) !== JSON.stringify(before[key])) throw new DeskError();
  }
}
