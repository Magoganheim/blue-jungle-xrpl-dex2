import { createHash } from "node:crypto";
import { decodeAccountID, encodeAccountID } from "ripple-address-codec";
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

/** One signature. The 0.1 XRP desk fee is always inside it. */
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
  try {
    return verify(message, sig, pub);
  } catch {
    return false;
  }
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

export const SWAP_MAX_NFTS = 4;
export const SWAP_SIGN_SECONDS = 30 * 60;
export const SWAP_MIN_SIGN_SECONDS = 180;
export const SWAP_MAX_FEE_DROPS = 5000n;

const OUTER_FIELDS = new Set([
  "TransactionType",
  "Account",
  "Flags",
  "Sequence",
  "Fee",
  "LastLedgerSequence",
  "SigningPubKey",
  "TxnSignature",
  "RawTransactions",
  "BatchSigners",
]);
const INNER_BASE = ["TransactionType", "Account", "Flags", "Fee", "Sequence", "SigningPubKey"];
const CREATE_FIELDS = new Set([...INNER_BASE, "NFTokenID", "Amount", "Destination", "Expiration"]);
const ACCEPT_FIELDS = new Set([...INNER_BASE, "NFTokenSellOffer"]);
const PAY_FIELDS = new Set([...INNER_BASE, "Destination", "Amount"]);
const POSITIVE_DROPS = /^[1-9][0-9]{0,17}$/;
const FEE_DROPS = /^[0-9]{1,18}$/;
const TF_TRANSFERABLE = 0x0008;
const TF_MUTABLE = 0x0010;

export type SwapTerms = {
  maker: string;
  taker: string;
  makerNfts: string[];
  takerNfts: string[];
  makerXrpDrops: string | null;
  takerXrpDrops: string | null;
};

export type SwapView = {
  address: string;
  sendsNfts: string[];
  receivesNfts: string[];
  sendsXrpDrops: string;
  receivesXrpDrops: string;
};

export type SwapBatch = {
  submitter: string;
  cosigner: string;
  submitterView: SwapView;
  cosignerView: SwapView;
  innerCount: number;
  feeDrops: string;
  outerSequence: number;
  cosignerFirstSequence: number;
  lastLedgerSequence: number;
  expiration: number;
  cosigned: boolean;
  pub: string;
  sig: string;
};

export function dropsFromXrp(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  const match = /^(\d{1,11})(?:\.(\d{1,6}))?$/.exec(text);
  if (!match) return null;
  const drops = 1_000_000n * BigInt(match[1] ?? "0") + BigInt((match[2] ?? "").padEnd(6, "0") || "0");
  return drops > 0n ? drops.toString() : null;
}

export function readNftId(id: string): { issuer: string; transferable: boolean; royaltyPercent: number; mutable: boolean } | null {
  const hex = id.toUpperCase();
  if (!NFT_ID.test(hex)) return null;
  const buf = Buffer.from(hex, "hex");
  const flags = buf.readUInt16BE(0);
  const fee = buf.readUInt16BE(2);
  if (fee > 50_000) return null;
  try {
    return {
      issuer: encodeAccountID(buf.subarray(4, 24)),
      transferable: (flags & TF_TRANSFERABLE) === TF_TRANSFERABLE,
      royaltyPercent: fee / 1000,
      mutable: (flags & TF_MUTABLE) === TF_MUTABLE,
    };
  } catch {
    return null;
  }
}

function classicOk(address: string) {
  try {
    decodeAccountID(address);
    return true;
  } catch {
    return false;
  }
}

function seqOk(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
}

/** Same limits Seal uses, with no collection allowlist. Any ledger NFT can be named. */
export function checkSwapTerms(input: SwapTerms): { ok: true; nftCount: number; innerCount: number } | { ok: false; reason: string } {
  if (!classicOk(input.maker) || !classicOk(input.taker)) return { ok: false, reason: "A swap needs two valid wallet addresses." };
  if (input.maker === input.taker) return { ok: false, reason: "A swap needs two different wallets." };
  const nfts = [...input.makerNfts, ...input.takerNfts].map((id) => id.toUpperCase());
  if (nfts.length < 1) return { ok: false, reason: "A swap needs at least one NFT." };
  if (nfts.length > SWAP_MAX_NFTS) return { ok: false, reason: `One swap can move at most ${SWAP_MAX_NFTS} NFTs in total. Remove ${nfts.length - SWAP_MAX_NFTS}.` };
  if (new Set(nfts).size !== nfts.length) return { ok: false, reason: "The same NFT is in the swap twice." };
  if (input.makerNfts.length < 1 || input.takerNfts.length < 1) {
    return { ok: false, reason: "Each side has to give at least one NFT. XRP can be added on top, but an NFT for XRP alone is a sale, not a swap." };
  }
  for (const [giver, ids] of [
    [input.maker, input.makerNfts],
    [input.taker, input.takerNfts],
  ] as const) {
    for (const id of ids) {
      const parsed = readNftId(id);
      if (!parsed) return { ok: false, reason: `Not an NFT ID: ${String(id).slice(0, 20)}` };
      if (!parsed.transferable && parsed.issuer !== giver) {
        return { ok: false, reason: `NFT …${id.slice(-6)} can't be traded: its creator made it non-transferable.` };
      }
    }
  }
  for (const drops of [input.makerXrpDrops, input.takerXrpDrops]) {
    if (drops != null && !POSITIVE_DROPS.test(drops)) return { ok: false, reason: "The XRP amount must be a positive whole number of drops." };
  }
  if (input.makerXrpDrops && input.takerXrpDrops) return { ok: false, reason: "Only one side can add XRP. Put the difference on one side." };
  const innerCount = 2 * nfts.length + (input.makerXrpDrops || input.takerXrpDrops ? 1 : 0);
  if (innerCount > 8) return { ok: false, reason: `With ${nfts.length} NFTs there is no room for an XRP leg. Drop an NFT or the XRP.` };
  return { ok: true, nftCount: nfts.length, innerCount };
}

export function buildSwapBatch(input: {
  submitter: string;
  cosigner: string;
  submitterNfts: string[];
  cosignerNfts: string[];
  submitterXrpDrops: string | null;
  cosignerXrpDrops: string | null;
  submitterSequence: number;
  cosignerSequence: number;
  expiration: number;
  fee: string;
  lastLedger: number;
}) {
  const terms = checkSwapTerms({
    maker: input.cosigner,
    taker: input.submitter,
    makerNfts: input.cosignerNfts,
    takerNfts: input.submitterNfts,
    makerXrpDrops: input.cosignerXrpDrops,
    takerXrpDrops: input.submitterXrpDrops,
  });
  if (!terms.ok) throw new Error(terms.reason);
  if (!FEE_DROPS.test(input.fee) || BigInt(input.fee) <= 0n || BigInt(input.fee) > SWAP_MAX_FEE_DROPS) {
    throw new Error("The network fee is too high to start this swap. Nothing was signed.");
  }
  if (!seqOk(input.lastLedger) || input.lastLedger === 0 || !seqOk(input.expiration) || input.expiration === 0) {
    throw new Error("This swap has no deadline.");
  }
  let cosignerSeq = input.cosignerSequence;
  let submitterSeq = input.submitterSequence + 1;
  const inners: Inner[] = [];
  const pushPair = (seller: string, sellerSeq: number, nftId: string, buyer: string, buyerSeq: number) => {
    inners.push(sellInner(seller, sellerSeq, nftId.toUpperCase(), buyer, input.expiration));
    inners.push(acceptInner(buyer, buyerSeq, nftOfferId(seller, sellerSeq)));
  };
  for (const nftId of input.cosignerNfts) {
    pushPair(input.cosigner, cosignerSeq, nftId, input.submitter, submitterSeq);
    cosignerSeq += 1;
    submitterSeq += 1;
  }
  for (const nftId of input.submitterNfts) {
    pushPair(input.submitter, submitterSeq, nftId, input.cosigner, cosignerSeq);
    submitterSeq += 1;
    cosignerSeq += 1;
  }
  if (input.cosignerXrpDrops) {
    inners.push(xrpInner(input.cosigner, cosignerSeq, input.submitter, input.cosignerXrpDrops));
  } else if (input.submitterXrpDrops) {
    inners.push(xrpInner(input.submitter, submitterSeq, input.cosigner, input.submitterXrpDrops));
  }
  if (inners.length !== terms.innerCount) throw new Error("This trade cannot fit in one transaction.");
  return {
    TransactionType: "Batch",
    Account: input.submitter,
    Sequence: input.submitterSequence,
    Flags: TF_ALL,
    Fee: input.fee,
    LastLedgerSequence: input.lastLedger,
    RawTransactions: inners.map((tx) => ({ RawTransaction: tx })),
  };
}

function xrpInner(account: string, sequence: number, destination: string, drops: string): Inner {
  return {
    ...innerBase(account, sequence, TF_INNER),
    TransactionType: "Payment",
    Destination: destination,
    Amount: drops,
  };
}

function sameIds(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const a = left.map((id) => id.toUpperCase()).sort();
  const b = right.map((id) => id.toUpperCase()).sort();
  return a.every((id, index) => id === b[index]);
}

export function swapMatchesTerms(
  swap: SwapBatch,
  input: { maker: string; taker: string; makerNfts: string[]; takerNfts: string[]; makerXrp: string; takerXrp: string },
) {
  const view = (address: string) => (address === swap.submitter ? swap.submitterView : address === swap.cosigner ? swap.cosignerView : null);
  const maker = view(input.maker);
  const taker = view(input.taker);
  if (!maker || !taker) return false;
  return (
    sameIds(maker.sendsNfts, input.makerNfts) &&
    sameIds(taker.sendsNfts, input.takerNfts) &&
    maker.sendsXrpDrops === (input.makerXrp || "0") &&
    taker.sendsXrpDrops === (input.takerXrp || "0")
  );
}

/** Byte-exact fill-or-kill swap. Any unexpected field, price, destination, or deadline fails. */
export function explainSwapBatch(tx: unknown): { ok: true; swap: SwapBatch } | { ok: false; reason: string } {
  const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason });
  if (!tx || typeof tx !== "object" || Array.isArray(tx)) return fail("Not a batch.");
  const row = tx as Record<string, unknown>;
  if (row.TransactionType !== "Batch") return fail("Not a batch.");
  for (const key of Object.keys(row)) if (!OUTER_FIELDS.has(key)) return fail(`Unexpected field on the batch: ${key}.`);
  if (row.Flags !== TF_ALL) return fail("A swap must be all-or-nothing.");
  const submitter = row.Account;
  if (typeof submitter !== "string" || !classicOk(submitter)) return fail("No submitting account.");
  if (!seqOk(row.Sequence) || row.Sequence === 0) return fail("The batch has no sequence.");
  if (!seqOk(row.LastLedgerSequence) || row.LastLedgerSequence === 0) return fail("The batch has no deadline.");
  if (typeof row.Fee !== "string" || !FEE_DROPS.test(row.Fee)) return fail("The batch has no fee.");
  const fee = BigInt(row.Fee);
  if (fee <= 0n || fee > SWAP_MAX_FEE_DROPS) return fail(`The network fee (${row.Fee} drops) is above the limit.`);
  const inners = rawInners(row);
  if (!inners || inners.length < 2 || inners.length > 8) return fail("The batch must hold 2 to 8 steps.");
  const accounts = new Set<string>([submitter]);
  for (const inner of inners) if (typeof inner.Account === "string") accounts.add(inner.Account);
  if (accounts.size !== 2) return fail("A swap is between exactly two wallets.");
  const cosigner = [...accounts].find((address) => address !== submitter) ?? "";
  if (!classicOk(cosigner)) return fail("Second wallet address is not valid.");
  const other = (address: string) => (address === submitter ? cosigner : submitter);
  let signerPub = "";
  let signerSig = "";
  if (row.BatchSigners !== undefined) {
    const signer = readSigner(row, cosigner);
    if (!signer) return fail("A swap carries exactly one co-signature, from the other wallet.");
    signerPub = signer.pub;
    signerSig = signer.sig;
  }
  const blank = (address: string): SwapView => ({
    address,
    sendsNfts: [],
    receivesNfts: [],
    sendsXrpDrops: "0",
    receivesXrpDrops: "0",
  });
  const views: Record<string, SwapView> = { [submitter]: blank(submitter), [cosigner]: blank(cosigner) };
  const nextSeq: Record<string, number | null> = { [submitter]: row.Sequence + 1, [cosigner]: null };
  let cosignerFirst = 0;
  let expiration: number | null = null;
  let payments = 0;
  const seen = new Set<string>();
  for (let index = 0; index < inners.length; index += 1) {
    const inner = inners[index];
    if (!inner) return fail("Malformed batch step.");
    const step = index + 1;
    const type = String(inner.TransactionType ?? "");
    const allowed = type === "NFTokenCreateOffer" ? CREATE_FIELDS : type === "NFTokenAcceptOffer" ? ACCEPT_FIELDS : type === "Payment" ? PAY_FIELDS : null;
    if (!allowed) return fail(`Step ${step} is a ${type}, which a swap never contains.`);
    for (const key of Object.keys(inner)) if (!allowed.has(key)) return fail(`Step ${step} has an unexpected field: ${key}.`);
    if (inner.Fee !== "0" || inner.SigningPubKey !== "") return fail(`Step ${step} is not a proper batch step.`);
    const account = String(inner.Account ?? "");
    if (account !== submitter && account !== cosigner) return fail(`Step ${step} is for a third wallet.`);
    if (!seqOk(inner.Sequence)) return fail(`Step ${step} has no sequence.`);
    const expect = nextSeq[account];
    if (expect == null) {
      if (account === cosigner) cosignerFirst = inner.Sequence;
      nextSeq[account] = inner.Sequence + 1;
    } else if (inner.Sequence !== expect) {
      return fail(`Step ${step} is out of order for its wallet.`);
    } else {
      nextSeq[account] = expect + 1;
    }
    if (type === "NFTokenCreateOffer") {
      if (Number(inner.Flags) !== (TF_SELL | TF_INNER)) return fail(`Step ${step} is not a plain sell offer.`);
      if (inner.Amount !== "0") return fail(`Step ${step} puts a price on an NFT; swap offers are free.`);
      if (inner.Destination !== other(account)) return fail(`Step ${step} offers the NFT to someone else.`);
      if (!seqOk(inner.Expiration) || inner.Expiration === 0) {
        return fail(`Step ${step} has no deadline. Without one the other side could take this swap at any time.`);
      }
      if (expiration == null) expiration = inner.Expiration;
      else if (inner.Expiration !== expiration) return fail(`Step ${step} has a different deadline from the rest of the swap.`);
      const nftId = String(inner.NFTokenID ?? "").toUpperCase();
      const parsed = readNftId(nftId);
      if (!parsed) return fail(`Step ${step} has no valid NFT ID.`);
      if (!parsed.transferable && parsed.issuer !== account) return fail(`Step ${step} moves a non-transferable NFT its creator is not giving.`);
      if (seen.has(nftId)) return fail("The same NFT is in the swap twice.");
      seen.add(nftId);
      const accept = inners[index + 1];
      if (!accept || accept.TransactionType !== "NFTokenAcceptOffer") return fail(`Step ${step + 1} must accept the offer made in step ${step}.`);
      if (accept.Account !== other(account)) return fail(`Step ${step + 1} is accepted by the wrong wallet.`);
      if (accept.NFTokenSellOffer !== nftOfferId(account, inner.Sequence)) return fail(`Step ${step + 1} accepts a different offer than step ${step} makes.`);
      if (Number(accept.Flags) !== TF_INNER) return fail(`Step ${step + 1} has unexpected flags.`);
      views[account]?.sendsNfts.push(nftId);
      views[other(account)]?.receivesNfts.push(nftId);
    } else if (type === "NFTokenAcceptOffer") {
      const previous = inners[index - 1];
      if (!previous || previous.TransactionType !== "NFTokenCreateOffer") return fail(`Step ${step} accepts an offer the swap did not make.`);
    } else {
      if (Number(inner.Flags) !== TF_INNER) return fail(`Step ${step} has unexpected flags.`);
      if (typeof inner.Amount !== "string" || !POSITIVE_DROPS.test(inner.Amount)) return fail(`Step ${step} pays something other than XRP.`);
      if (inner.Destination !== other(account)) return fail(`Step ${step} pays someone else.`);
      payments += 1;
      if (payments > 1) return fail("Only one side can add XRP.");
      const paying = views[account];
      const paid = views[other(account)];
      if (!paying || !paid) return fail(`Step ${step} pays someone else.`);
      paying.sendsXrpDrops = (BigInt(paying.sendsXrpDrops) + BigInt(inner.Amount)).toString();
      paid.receivesXrpDrops = (BigInt(paid.receivesXrpDrops) + BigInt(inner.Amount)).toString();
    }
  }
  for (const view of Object.values(views)) {
    if (view.receivesNfts.length === 0 && view.receivesXrpDrops === "0") return fail("Both sides have to receive something.");
  }
  if (!cosignerFirst || expiration == null) return fail("The swap has no deadline.");
  const submitterView = views[submitter];
  const cosignerView = views[cosigner];
  if (!submitterView || !cosignerView) return fail("A swap is between exactly two wallets.");
  return {
    ok: true,
    swap: {
      submitter,
      cosigner,
      submitterView,
      cosignerView,
      innerCount: inners.length,
      feeDrops: fee.toString(),
      outerSequence: row.Sequence,
      cosignerFirstSequence: cosignerFirst,
      lastLedgerSequence: row.LastLedgerSequence,
      expiration,
      cosigned: row.BatchSigners !== undefined,
      pub: signerPub,
      sig: signerSig,
    },
  };
}

export function swapSignatureOk(tx: unknown) {
  const read = explainSwapBatch(tx);
  if (!read.ok || !read.swap.cosigned) return false;
  return signatureOk(tx, read.swap.cosigner, read.swap.sig, read.swap.pub);
}

type LooseSig = { account: string; pub: string; sig: string };

function walkSigs(value: unknown, out: LooseSig[], depth: number) {
  if (!value || typeof value !== "object" || depth > 6) return;
  if (Array.isArray(value)) {
    for (const item of value) walkSigs(item, out, depth + 1);
    return;
  }
  const row = value as Record<string, unknown>;
  if (row.BatchSigner && typeof row.BatchSigner === "object") walkSigs(row.BatchSigner, out, depth + 1);
  if (row.Signer && typeof row.Signer === "object") walkSigs(row.Signer, out, depth + 1);
  const pub = String(row.SigningPubKey ?? "").trim().toUpperCase();
  const sig = String(row.TxnSignature ?? "").trim().toUpperCase();
  const account = typeof row.Account === "string" ? row.Account : "";
  if (account && HEX_KEY.test(pub) && HEX_KEY.test(sig) && pub.length >= 66 && sig.length >= 10) out.push({ account, pub, sig });
  for (const key of ["tx_json", "result", "BatchSigners", "Signers"]) {
    if (row[key] !== undefined) walkSigs(row[key], out, depth + 1);
  }
}

/** Joey may return only the co-signature. Attach it to the batch this desk built, and keep it only if it verifies. */
export function absorbCosign(prepared: unknown, returned: unknown): Record<string, unknown> | null {
  const base = explainSwapBatch(prepared);
  if (!base.ok || base.swap.cosigned || !prepared || typeof prepared !== "object" || Array.isArray(prepared)) return null;
  const sigs: LooseSig[] = [];
  walkSigs(returned, sigs, 0);
  const seen = new Set<string>();
  for (const sig of sigs) {
    if (sig.account !== base.swap.cosigner) continue;
    const key = `${sig.pub}:${sig.sig}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const batch = {
      ...(prepared as Record<string, unknown>),
      BatchSigners: [{ BatchSigner: { Account: sig.account, SigningPubKey: sig.pub, TxnSignature: sig.sig } }],
    };
    if (swapSignatureOk(batch)) return batch;
  }
  return null;
}

