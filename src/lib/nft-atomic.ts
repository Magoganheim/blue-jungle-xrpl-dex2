import { createHash } from "node:crypto";
import { decodeAccountID } from "ripple-address-codec";
import { encode, encodeForSigningBatch } from "ripple-binary-codec";
import { deriveAddress, verify } from "ripple-keypairs";
import { FEE_DEST, TRADE_FEE_DROPS } from "./fees.ts";

/** One settlement holds at most two NFTs on a side. Allowed shapes are 1 for 1, 2 for 1, and 1 for 2. */
export const ATOMIC_MAX = 2;

export function tradeShapeOk(give: number, want: number) {
  return (want === 1 && (give === 1 || give === 2)) || (give === 1 && want === 2);
}

export const LOCK_SECONDS = 20 * 60;
const TF_ALL = 0x00010000;
const TF_INNER = 0x40000000;
const TF_SELL = 1;
const NFT_ID = /^[A-F0-9]{64}$/;
const HEX_KEY = /^[A-F0-9]+$/;

type Inner = Record<string, unknown>;

/** Offer index of an NFTokenCreateOffer: sha512Half(0x0071 || account || sequence). */
export function nftOfferId(account: string, sequence: number) {
  const id = decodeAccountID(account);
  const buf = Buffer.alloc(26);
  buf.writeUInt16BE(0x0071, 0);
  Buffer.from(id).copy(buf, 2);
  buf.writeUInt32BE(sequence >>> 0, 22);
  return createHash("sha512").update(buf).digest().subarray(0, 32).toString("hex").toUpperCase();
}

function innerBase(account: string, sequence: number, flags: number): Inner {
  return {
    TransactionType: "",
    Account: account,
    Sequence: sequence,
    Fee: "0",
    SigningPubKey: "",
    Flags: flags,
  };
}

function sellInner(account: string, sequence: number, nftId: string, destination: string, expiration: number): Inner {
  return {
    ...innerBase(account, sequence, TF_INNER | TF_SELL),
    TransactionType: "NFTokenCreateOffer",
    NFTokenID: nftId,
    Amount: "0",
    Destination: destination,
    Expiration: expiration,
  };
}

function acceptInner(account: string, sequence: number, offerId: string): Inner {
  return {
    ...innerBase(account, sequence, TF_INNER),
    TransactionType: "NFTokenAcceptOffer",
    NFTokenSellOffer: offerId,
  };
}

function payInner(account: string, sequence: number): Inner {
  return {
    ...innerBase(account, sequence, TF_INNER),
    TransactionType: "Payment",
    Destination: FEE_DEST,
    Amount: TRADE_FEE_DROPS,
  };
}

export function buildAtomicBatch(input: {
  initiator: string;
  holder: string;
  giveIds: string[];
  wantIds: string[];
  initiatorSequence: number;
  holderSequence: number;
  expiration: number;
}) {
  const giveIds = input.giveIds.map((id) => id.toUpperCase());
  const wantIds = input.wantIds.map((id) => id.toUpperCase());
  if (!tradeShapeOk(giveIds.length, wantIds.length)) {
    throw new Error("Only 1 for 1, 2 for 1, and 1 for 2 trades are allowed.");
  }
  const all = [...giveIds, ...wantIds];
  if (new Set(all).size !== all.length) throw new Error("Bad trade.");
  if (wantIds.some((id) => !NFT_ID.test(id)) || giveIds.some((id) => !NFT_ID.test(id))) throw new Error("Bad trade.");
  let iSeq = input.initiatorSequence;
  let hSeq = input.holderSequence + 1;
  const inners: Inner[] = [];
  for (const nftId of giveIds) {
    inners.push(sellInner(input.initiator, iSeq, nftId, input.holder, input.expiration));
    iSeq += 1;
  }
  for (let n = 0; n < giveIds.length; n += 1) {
    inners.push(acceptInner(input.holder, hSeq, nftOfferId(input.initiator, input.initiatorSequence + n)));
    hSeq += 1;
  }
  const wantSeqs: number[] = [];
  for (const nftId of wantIds) {
    wantSeqs.push(hSeq);
    inners.push(sellInner(input.holder, hSeq, nftId, input.initiator, input.expiration));
    hSeq += 1;
  }
  for (const seq of wantSeqs) {
    inners.push(acceptInner(input.initiator, iSeq, nftOfferId(input.holder, seq)));
    iSeq += 1;
  }
  inners.push(payInner(input.initiator, iSeq));
  if (inners.length < 2 || inners.length > 8) throw new Error("This trade cannot fit in one transaction.");
  return {
    TransactionType: "Batch",
    Account: input.holder,
    Sequence: input.holderSequence,
    Flags: TF_ALL,
    RawTransactions: inners.map((tx) => ({ RawTransaction: tx })),
  };
}

/** One signature. The 0.2 XRP desk fee is always inside it. */
export function buildAtomicTrade(input: {
  initiator: string;
  holder: string;
  giveIds: string[];
  wantIds: string[];
  initiatorSequence: number;
  holderSequence: number;
  expiration: number;
}) {
  const giveIds = input.giveIds.map((id) => id.toUpperCase());
  const wantIds = input.wantIds.map((id) => id.toUpperCase());
  const batch = buildAtomicBatch({ ...input, giveIds, wantIds });
  return {
    initiator: input.initiator,
    holder: input.holder,
    giveIds,
    wantIds,
    initiatorSequence: input.initiatorSequence,
    holderSequence: input.holderSequence,
    expiration: input.expiration,
    batches: [batch],
  };
}

function rawInners(tx: Record<string, unknown>) {
  const raw = tx.RawTransactions;
  if (!Array.isArray(raw)) return null;
  const inners: Inner[] = [];
  for (const row of raw) {
    if (!row || typeof row !== "object") return null;
    const body = (row as { RawTransaction?: unknown }).RawTransaction;
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    inners.push(body as Inner);
  }
  return inners;
}

function readSigner(row: Record<string, unknown>, initiator: string) {
  const signers = row.BatchSigners;
  if (!Array.isArray(signers) || signers.length !== 1) return null;
  const signer = (signers[0] as { BatchSigner?: Record<string, unknown> })?.BatchSigner;
  if (!signer || signer.Account !== initiator || signer.Signers != null) return null;
  const pub = String(signer.SigningPubKey ?? "").toUpperCase();
  const sig = String(signer.TxnSignature ?? "").toUpperCase();
  if (!HEX_KEY.test(pub) || !HEX_KEY.test(sig) || pub.length < 66 || sig.length < 10) return null;
  return { pub, sig };
}

export type AtomicParts = {
  initiator: string;
  holder: string;
  giveIds: string[];
  wantIds: string[];
  initiatorSequence: number;
  holderSequence: number;
  expiration: number;
  pub: string;
  sig: string;
};

/** The batch the initiator signed, or null when the shape is not an atomic NFT trade with the desk fee. */
export function readAtomicBatch(tx: unknown): AtomicParts | null {
  if (!tx || typeof tx !== "object" || Array.isArray(tx)) return null;
  const row = tx as Record<string, unknown>;
  if (row.TransactionType !== "Batch" || row.Flags !== TF_ALL) return null;
  if (typeof row.Account !== "string" || typeof row.Sequence !== "number") return null;
  const inners = rawInners(row);
  if (!inners) return null;
  const sells = inners.filter((inner) => inner.TransactionType === "NFTokenCreateOffer" && inner.Account !== row.Account);
  const wants = inners.filter((inner) => inner.TransactionType === "NFTokenCreateOffer" && inner.Account === row.Account);
  const pay = inners.find((inner) => inner.TransactionType === "Payment");
  if (!pay || !tradeShapeOk(sells.length, wants.length)) return null;
  const initiator = String(sells[0]?.Account ?? "");
  if (!initiator || sells.some((inner) => inner.Account !== initiator) || pay.Account !== initiator) return null;
  const giveIds = sells.map((inner) => String(inner.NFTokenID ?? "").toUpperCase());
  const wantIds = wants.map((inner) => String(inner.NFTokenID ?? "").toUpperCase());
  const expiration = Number(sells[0]?.Expiration);
  const initiatorSequence = Number(sells[0]?.Sequence);
  if (!Number.isInteger(initiatorSequence) || !Number.isInteger(expiration)) return null;
  if (wantIds.some((id) => !NFT_ID.test(id)) || giveIds.some((id) => !NFT_ID.test(id))) return null;
  let built: ReturnType<typeof buildAtomicBatch>;
  try {
    built = buildAtomicBatch({
      initiator,
      holder: row.Account,
      giveIds,
      wantIds,
      initiatorSequence,
      holderSequence: row.Sequence,
      expiration,
    });
  } catch {
    return null;
  }
  const got = inners.map((inner) => encode(inner)).join(":");
  const expect = (built.RawTransactions as { RawTransaction: Inner }[]).map((inner) => encode(inner.RawTransaction)).join(":");
  if (got !== expect) return null;
  const signer = readSigner(row, initiator);
  if (!signer) return null;
  return {
    initiator,
    holder: row.Account,
    giveIds,
    wantIds,
    initiatorSequence,
    holderSequence: row.Sequence,
    expiration,
    pub: signer.pub,
    sig: signer.sig,
  };
}

function signatureOk(tx: unknown, initiator: string, sig: string, pub: string) {
  const row = tx as { RawTransactions?: { RawTransaction: Inner }[]; Flags?: number; Account?: string; Sequence?: number };
  if (!Array.isArray(row.RawTransactions) || typeof row.Account !== "string" || typeof row.Sequence !== "number" || typeof row.Flags !== "number") {
    return false;
  }
  const message = encodeForSigningBatch({
    account: row.Account,
    sequence: row.Sequence,
    flags: row.Flags,
    txIDs: row.RawTransactions.map((inner) => innerHash(inner.RawTransaction)),
    batchAccount: initiator,
  });
  return verify(message, sig, pub);
}

export function atomicSignatureOk(tx: unknown) {
  const parts = readAtomicBatch(tx);
  if (!parts) return false;
  return signatureOk(tx, parts.initiator, parts.sig, parts.pub);
}

export type SignedTrade = {
  initiator: string;
  holder: string;
  giveIds: string[];
  wantIds: string[];
  initiatorSequence: number;
  holderSequence: number;
  expiration: number;
  pub: string;
};

/** The one signed batch, or null when it is not a 1 for 1, 2 for 1, or 1 for 2 trade with the desk fee. */
export function readAtomicTrade(batches: unknown[]): SignedTrade | null {
  if (!Array.isArray(batches) || batches.length !== 1) return null;
  const first = readAtomicBatch(batches[0]);
  if (!first || !atomicSignatureOk(batches[0])) return null;
  return {
    initiator: first.initiator,
    holder: first.holder,
    giveIds: first.giveIds,
    wantIds: first.wantIds,
    initiatorSequence: first.initiatorSequence,
    holderSequence: first.holderSequence,
    expiration: first.expiration,
    pub: first.pub,
  };
}

export type TradeBatch = {
  kind: "settlement";
  initiator: string;
  holder: string;
  giveIds: string[];
  wantIds: string[];
  initiatorSequence: number;
  holderSequence: number;
  expiration: number;
};

export function describeTradeBatch(tx: unknown): TradeBatch | null {
  const atomic = readAtomicBatch(tx);
  if (!atomic) return null;
  return {
    kind: "settlement",
    initiator: atomic.initiator,
    holder: atomic.holder,
    giveIds: atomic.giveIds,
    wantIds: atomic.wantIds,
    initiatorSequence: atomic.initiatorSequence,
    holderSequence: atomic.holderSequence,
    expiration: atomic.expiration,
  };
}

export function signerOwnsKey(pub: string, account: string, regularKey: string, masterDisabled: boolean) {
  let derived = "";
  try {
    derived = deriveAddress(pub);
  } catch {
    return false;
  }
  if (masterDisabled) return regularKey !== "" && derived === regularKey;
  if (derived === account) return true;
  return regularKey !== "" && derived === regularKey;
}

function innerHash(tx: Inner) {
  const blob = encode(tx);
  const prefix = Buffer.from("54584E00", "hex");
  return createHash("sha512").update(Buffer.concat([prefix, Buffer.from(blob, "hex")])).digest().subarray(0, 32).toString("hex").toUpperCase();
}

export function withSubmitFields(tx: Record<string, unknown>, fee: string, lastLedger: number): Record<string, unknown> {
  return { ...tx, Fee: fee, LastLedgerSequence: lastLedger };
}
