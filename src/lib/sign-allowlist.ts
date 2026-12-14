import { FEE_DEST } from "@/lib/fees";

const ACCOUNT = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const DROPS = /^[0-9]{1,16}$/;
const IOC = 131072;
const NO_RIPPLE = 131072;
const FEE_CAP = 4_000_000n;
const XRP_CAP = 100_000_000n * 1_000_000n;
const TRUST_FLOOR = 1_000_000_000n;
const TRUST_CAP = 1_000_000_000_000n;
const TF_LP = 0x00010000;
const TF_WITHDRAW_ALL = 0x00020000;
const TF_SINGLE = 0x00080000;
const TF_TWO = 0x00100000;

export class AllowError extends Error {
  constructor() {
    super("That transaction is not one this desk can ask a wallet to sign.");
    this.name = "AllowError";
  }
}

function fail(): never {
  throw new AllowError();
}

function account(value: unknown) {
  if (typeof value !== "string" || !ACCOUNT.test(value)) fail();
  return value;
}

function currency(value: unknown) {
  if (typeof value !== "string") fail();
  const text = value.trim();
  if (text.toUpperCase() === "XRP") return "XRP";
  if (/^[A-F0-9]{40}$/i.test(text)) return text.toUpperCase();
  if (/^[A-Za-z0-9]{3}$/.test(text)) return text;
  fail();
}

function drops(value: unknown, cap: bigint) {
  if (typeof value !== "string" || !DROPS.test(value)) fail();
  const n = BigInt(value);
  if (n <= 0n || n > cap) fail();
  return n.toString();
}

function iouValue(value: unknown) {
  if (typeof value !== "string" || value.length < 1 || value.length > 40) fail();
  if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) fail();
  const [whole, frac = ""] = value.split(".");
  if (whole.length > 17 || frac.length > 30) fail();
  const sig = (whole.replace(/^0+/, "") + frac.replace(/0+$/, "")).replace(/^0+/, "");
  if (sig.length < 1 || sig.length > 16) fail();
  return value;
}

function iou(value: unknown, expect?: { currency: string; issuer: string }) {
  if (!value || typeof value !== "object") fail();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).some((key) => key !== "currency" && key !== "issuer" && key !== "value")) fail();
  const code = currency(row.currency);
  if (code === "XRP") fail();
  const issuer = account(row.issuer);
  if (expect && (expect.currency !== code || expect.issuer !== issuer)) fail();
  return { currency: code, issuer, value: iouValue(row.value) };
}

function asset(value: unknown) {
  if (!value || typeof value !== "object") fail();
  const row = value as Record<string, unknown>;
  const code = currency(row.currency);
  if (code === "XRP") {
    if (Object.keys(row).some((key) => key !== "currency")) fail();
    return { currency: "XRP" as const };
  }
  if (Object.keys(row).some((key) => key !== "currency" && key !== "issuer")) fail();
  return { currency: code, issuer: account(row.issuer) };
}

function amountFor(value: unknown, kind: ReturnType<typeof asset>) {
  if (kind.currency === "XRP") return drops(value, XRP_CAP);
  const issuer = "issuer" in kind ? kind.issuer : undefined;
  if (!issuer) fail();
  return iou(value, { currency: kind.currency, issuer });
}

function tag(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 0xffffffff) fail();
  return value;
}

function trustLimit(raw: string) {
  const whole = iouValue(raw).split(".")[0]?.replace(/^0+/, "") || "0";
  let limit = BigInt(whole);
  if (limit < TRUST_FLOOR) limit = TRUST_FLOOR;
  if (limit > TRUST_CAP) limit = TRUST_CAP;
  return limit.toString();
}

function hop(value: unknown) {
  if (!value || typeof value !== "object") fail();
  const row = value as Record<string, unknown>;
  const keys = Object.keys(row);
  if (!keys.length || keys.some((key) => key !== "account" && key !== "currency" && key !== "issuer")) fail();
  const next: { account?: string; currency?: string; issuer?: string } = {};
  if ("account" in row) next.account = account(row.account);
  if ("currency" in row) {
    next.currency = currency(row.currency);
    if (next.currency !== "XRP") {
      if (!("issuer" in row)) fail();
      next.issuer = account(row.issuer);
    } else if ("issuer" in row) fail();
  } else if ("issuer" in row) fail();
  return next;
}

function paths(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > 8) fail();
  return value.map((path) => {
    if (!Array.isArray(path) || path.length < 1 || path.length > 8) fail();
    return path.map(hop);
  });
}

function flags(value: unknown, allowed: number) {
  if (value !== allowed) fail();
  return allowed;
}

/**
 * Rebuilds a transaction from the shapes this desk creates.
 * Account is forced to the signed-in wallet. Destination, memos, and any other field the client adds are dropped.
 */
export function allowXamanTx(input: unknown, signer: string): Record<string, unknown> {
  const owner = account(signer);
  if (!input || typeof input !== "object" || Array.isArray(input)) fail();
  const tx = input as Record<string, unknown>;
  if (account(tx.Account) !== owner) fail();
  const type = tx.TransactionType;

  if (type === "Payment" && !tx.Paths && !tx.SendMax) {
    return {
      TransactionType: "Payment",
      Account: owner,
      Destination: account(FEE_DEST),
      Amount: drops(tx.Amount, FEE_CAP),
      ...(tx.DestinationTag == null ? {} : { DestinationTag: tag(tx.DestinationTag) }),
    };
  }

  if (type === "Payment" && tx.Paths && tx.SendMax != null) {
    const delivered = tx.Amount;
    const max = tx.SendMax;
    const deliveredDrops = typeof delivered === "string";
    const maxDrops = typeof max === "string";
    if (deliveredDrops && maxDrops) fail();
    const amount = deliveredDrops ? drops(delivered, XRP_CAP) : iou(delivered);
    const sendMax = maxDrops ? drops(max, XRP_CAP) : iou(max);
    if (typeof amount !== "string" && typeof sendMax !== "string" && amount.currency === sendMax.currency && amount.issuer === sendMax.issuer) fail();
    return {
      TransactionType: "Payment",
      Account: owner,
      Destination: owner,
      Amount: amount,
      SendMax: sendMax,
      Paths: paths(tx.Paths),
    };
  }

  if (type === "TrustSet") {
    flags(tx.Flags, NO_RIPPLE);
    const limit = iou(tx.LimitAmount);
    if (limit.issuer === owner) fail();
    return {
      TransactionType: "TrustSet",
      Account: owner,
      Flags: NO_RIPPLE,
      LimitAmount: { currency: limit.currency, issuer: limit.issuer, value: trustLimit(limit.value) },
    };
  }

  if (type === "OfferCreate") {
    const pays = tx.TakerPays;
    const gets = tx.TakerGets;
    const paysDrops = typeof pays === "string";
    const getsDrops = typeof gets === "string";
    if (paysDrops === getsDrops) fail();
    const built: Record<string, unknown> = {
      TransactionType: "OfferCreate",
      Account: owner,
      TakerPays: paysDrops ? drops(pays, XRP_CAP) : iou(pays),
      TakerGets: getsDrops ? drops(gets, XRP_CAP) : iou(gets),
    };
    if (tx.Flags != null) built.Flags = flags(tx.Flags, IOC);
    return built;
  }

  if (type === "OfferCancel") {
    if (typeof tx.OfferSequence !== "number" || !Number.isInteger(tx.OfferSequence) || tx.OfferSequence <= 0 || tx.OfferSequence > 0xffffffff) {
      fail();
    }
    return { TransactionType: "OfferCancel", Account: owner, OfferSequence: tx.OfferSequence };
  }

  if (type === "AMMDeposit" || type === "AMMWithdraw" || type === "AMMVote") {
    const one = asset(tx.Asset);
    const two = asset(tx.Asset2);
    if (one.currency === "XRP" && two.currency === "XRP") fail();
    const base = { Account: owner, Asset: one, Asset2: two };
    if (type === "AMMVote") {
      if (typeof tx.TradingFee !== "number" || !Number.isInteger(tx.TradingFee) || tx.TradingFee < 0 || tx.TradingFee > 1000) fail();
      return { TransactionType: "AMMVote", ...base, TradingFee: tx.TradingFee };
    }
    if (type === "AMMDeposit" && tx.Flags === TF_TWO) {
      return { TransactionType: "AMMDeposit", ...base, Amount: amountFor(tx.Amount, one), Amount2: amountFor(tx.Amount2, two), Flags: TF_TWO };
    }
    if (type === "AMMDeposit" && tx.Flags === TF_SINGLE) {
      if (typeof tx.Amount === "string") {
        if (one.currency !== "XRP" && two.currency !== "XRP") fail();
        return { TransactionType: "AMMDeposit", ...base, Amount: drops(tx.Amount, XRP_CAP), Flags: TF_SINGLE };
      }
      const row = iou(tx.Amount);
      const matches =
        ("issuer" in one && one.currency === row.currency && one.issuer === row.issuer) ||
        ("issuer" in two && two.currency === row.currency && two.issuer === row.issuer);
      if (!matches) fail();
      return { TransactionType: "AMMDeposit", ...base, Amount: row, Flags: TF_SINGLE };
    }
    if (type === "AMMWithdraw" && tx.Flags === TF_LP) {
      return { TransactionType: "AMMWithdraw", ...base, LPTokenIn: iou(tx.LPTokenIn), Flags: TF_LP };
    }
    if (type === "AMMWithdraw" && tx.Flags === TF_WITHDRAW_ALL) {
      return { TransactionType: "AMMWithdraw", ...base, Flags: TF_WITHDRAW_ALL };
    }
  }

  if (type === "NFTokenCreateOffer") return nftCreate(tx, owner);
  if (type === "NFTokenAcceptOffer") return nftAccept(tx, owner);
  if (type === "NFTokenCancelOffer") return nftCancel(tx, owner);

  fail();
}

const NFT_ID = /^[A-F0-9]{64}$/;
const TF_SELL_NFT = 1;
const RIPPLE_EPOCH = 946684800;

function nftId(value: unknown) {
  if (typeof value !== "string" || !NFT_ID.test(value.toUpperCase())) fail();
  return value.toUpperCase();
}

function xrpPrice(value: unknown, allowZero: boolean) {
  if (typeof value !== "string" || !DROPS.test(value)) fail();
  const n = BigInt(value);
  if (n < 0n || n > XRP_CAP) fail();
  if (n === 0n && !allowZero) fail();
  return n.toString();
}

function rippleExpiry(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value)) fail();
  const now = Math.floor(Date.now() / 1000) - RIPPLE_EPOCH;
  if (value <= now + 30 || value > now + 366 * 24 * 3600) fail();
  return value;
}

function nftCreate(tx: Record<string, unknown>, owner: string) {
  const sell = tx.Flags === TF_SELL_NFT;
  if (tx.Flags != null && tx.Flags !== TF_SELL_NFT && tx.Flags !== 0) fail();
  const destination = tx.Destination == null ? "" : account(tx.Destination);
  if (destination && destination === owner) fail();
  const built: Record<string, unknown> = {
    TransactionType: "NFTokenCreateOffer",
    Account: owner,
    NFTokenID: nftId(tx.NFTokenID),
    Amount: xrpPrice(tx.Amount, sell && destination !== ""),
  };
  if (sell) built.Flags = TF_SELL_NFT;
  else {
    const holder = account(tx.Owner);
    if (holder === owner) fail();
    if (destination && destination !== holder) fail();
    built.Owner = holder;
  }
  if (destination) built.Destination = destination;
  if (tx.Expiration != null) built.Expiration = rippleExpiry(tx.Expiration);
  return built;
}

function nftAccept(tx: Record<string, unknown>, owner: string) {
  const sell = tx.NFTokenSellOffer;
  const buy = tx.NFTokenBuyOffer;
  if ((sell == null) === (buy == null)) fail();
  if (sell != null && buy != null) fail();
  return {
    TransactionType: "NFTokenAcceptOffer",
    Account: owner,
    ...(sell != null ? { NFTokenSellOffer: nftId(sell) } : { NFTokenBuyOffer: nftId(buy) }),
  };
}

function nftCancel(tx: Record<string, unknown>, owner: string) {
  if (!Array.isArray(tx.NFTokenOffers) || tx.NFTokenOffers.length < 1 || tx.NFTokenOffers.length > 8) fail();
  return { TransactionType: "NFTokenCancelOffer", Account: owner, NFTokenOffers: tx.NFTokenOffers.map(nftId) };
}
