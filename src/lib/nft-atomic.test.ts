import assert from "node:assert/strict";
import test from "node:test";
import xrpl from "xrpl";
import { decodeAccountID } from "ripple-address-codec";
import {
  atomicSignatureOk,
  buildAtomicBatch,
  buildAtomicTrade,
  buildSwapBatch,
  checkSwapTerms,
  dropsFromXrp,
  explainSwapBatch,
  absorbCosign,
  nftOfferId,
  readAtomicBatch,
  readAtomicTrade,
  swapSignatureOk,
  withSubmitFields,
} from "./nft-atomic.ts";

const { hashes, signMultiBatch, Wallet } = xrpl;

function token(n: number) {
  return n.toString(16).padStart(64, "0").toUpperCase();
}

test("nft offer id matches a mainnet create", () => {
  assert.equal(
    nftOfferId("rB1QDAD6DDocKZEAsGeauAkZo4Aqx7Ts2A", 108772894),
    "94009E0975DA5CFE107B7E1B2A0348812327B866D449E6C3D8B1C7E7CE40B7FB",
  );
});

test("initiator signature covers every inner and the holder cannot drop one", () => {
  const initiator = Wallet.generate();
  const holder = Wallet.generate();
  const want = "AA".repeat(32);
  const give = ["BB".repeat(32), "CC".repeat(32)];
  const batch = buildAtomicBatch({
    initiator: initiator.address,
    holder: holder.address,
    giveIds: give,
    wantIds: [want],
    initiatorSequence: 40,
    holderSequence: 90,
    expiration: 860000000,
  });
  for (const raw of batch.RawTransactions) {
    assert.equal(hashes.hashSignedTx(raw.RawTransaction as never).length, 64);
  }
  signMultiBatch(initiator, batch as never, { batchAccount: initiator.address });
  assert.equal(atomicSignatureOk(batch), true);
  assert.equal(atomicSignatureOk(withSubmitFields(batch, "120", 99_000_000)), true);
  const parts = readAtomicBatch(batch);
  assert.ok(parts);
  assert.deepEqual(parts.giveIds, give);
  assert.deepEqual(parts.wantIds, [want]);
  assert.equal(batch.RawTransactions.length, 7);
  assert.equal(batch.RawTransactions.some((row) => row.RawTransaction.TransactionType === "Payment"), true);
  const broken = structuredClone(batch);
  const first = broken.RawTransactions[0]?.RawTransaction as { Destination?: string };
  first.Destination = Wallet.generate().address;
  assert.equal(readAtomicBatch(broken), null);
  assert.equal(atomicSignatureOk(broken), false);
});

test("one or two for one stays one batch and keeps the desk fee", () => {
  const initiator = Wallet.generate();
  const holder = Wallet.generate();
  const give = [token(1), token(2)];
  const input = {
    initiator: initiator.address,
    holder: holder.address,
    giveIds: give,
    wantIds: [token(99)],
    initiatorSequence: 40,
    holderSequence: 90,
    expiration: 860000000,
  };
  const trade = buildAtomicTrade(input);
  const classic = buildAtomicBatch(input);
  assert.equal(trade.batches.length, 1);
  assert.equal(JSON.stringify(trade.batches[0]), JSON.stringify(classic));
  assert.equal((trade.batches[0] as { RawTransactions: { RawTransaction: { TransactionType?: string } }[] }).RawTransactions.some((row) => row.RawTransaction.TransactionType === "Payment"), true);
});

test("1 for 2 charges the desk fee and 2 for 2 is refused", () => {
  const initiator = Wallet.generate();
  const holder = Wallet.generate();
  const batch = buildAtomicBatch({
    initiator: initiator.address,
    holder: holder.address,
    giveIds: [token(1)],
    wantIds: [token(2), token(3)],
    initiatorSequence: 7,
    holderSequence: 9,
    expiration: 860000000,
  });
  assert.equal(batch.RawTransactions.length, 7);
  assert.equal(batch.RawTransactions.some((row) => row.RawTransaction.TransactionType === "Payment"), true);
  signMultiBatch(initiator, batch as never, { batchAccount: initiator.address });
  const parts = readAtomicBatch(batch);
  assert.ok(parts);
  assert.deepEqual(parts.wantIds, [token(2), token(3)]);
  assert.equal(atomicSignatureOk(batch), true);
  const signed = readAtomicTrade([batch]);
  assert.ok(signed);
  assert.deepEqual(signed.giveIds, [token(1)]);
  const stripped = structuredClone(batch);
  stripped.RawTransactions.pop();
  assert.equal(readAtomicBatch(stripped), null);
  assert.throws(
    () =>
      buildAtomicBatch({
        initiator: initiator.address,
        holder: holder.address,
        giveIds: [token(1), token(4)],
        wantIds: [token(2), token(3)],
        initiatorSequence: 7,
        holderSequence: 9,
        expiration: 860000000,
      }),
    /1 for 1, 2 for 1, and 1 for 2/,
  );
  assert.equal(readAtomicTrade([batch, batch]), null);
});

function nft(issuer: string, n: number, flags = 0x0008) {
  const buf = Buffer.alloc(32);
  buf.writeUInt16BE(flags, 0);
  Buffer.from(decodeAccountID(issuer)).copy(buf, 4);
  buf.writeUInt32BE(n, 28);
  return buf.toString("hex").toUpperCase();
}

test("a swap is fill-or-kill for any NFTs, with XRP on only one side", () => {
  const maker = Wallet.generate();
  const taker = Wallet.generate();
  const give = [nft(maker.address, 1), nft(maker.address, 2)];
  const want = [nft(taker.address, 3), nft(taker.address, 4)];
  assert.equal(checkSwapTerms({ maker: maker.address, taker: taker.address, makerNfts: give, takerNfts: want, makerXrpDrops: "1000000", takerXrpDrops: null }).ok, false);
  const plain = checkSwapTerms({ maker: maker.address, taker: taker.address, makerNfts: give, takerNfts: want, makerXrpDrops: null, takerXrpDrops: null });
  assert.equal(plain.ok && plain.innerCount, 8);
  const withXrp = checkSwapTerms({
    maker: maker.address,
    taker: taker.address,
    makerNfts: [give[0]!],
    takerNfts: want,
    makerXrpDrops: dropsFromXrp("1.5"),
    takerXrpDrops: null,
  });
  assert.equal(withXrp.ok && withXrp.innerCount, 7);
  const locked = nft(Wallet.generate().address, 9, 0);
  const blocked = checkSwapTerms({
    maker: maker.address,
    taker: taker.address,
    makerNfts: [locked],
    takerNfts: [want[0]!],
    makerXrpDrops: null,
    takerXrpDrops: null,
  });
  assert.equal(blocked.ok, false);
  const issued = checkSwapTerms({
    maker: maker.address,
    taker: taker.address,
    makerNfts: [nft(maker.address, 9, 0)],
    takerNfts: [want[0]!],
    makerXrpDrops: null,
    takerXrpDrops: null,
  });
  assert.equal(issued.ok, true);
  const batch = buildSwapBatch({
    submitter: taker.address,
    cosigner: maker.address,
    submitterNfts: [want[0]!],
    cosignerNfts: [give[0]!],
    submitterXrpDrops: null,
    cosignerXrpDrops: "1500000",
    submitterSequence: 90,
    cosignerSequence: 40,
    expiration: 860000000,
    fee: "120",
    lastLedger: 99_000_000,
  });
  assert.equal(explainSwapBatch(batch).ok, true);
  signMultiBatch(maker, batch as never, { batchAccount: maker.address });
  assert.equal(swapSignatureOk(batch), true);
  const broken = structuredClone(batch);
  const first = broken.RawTransactions[0]?.RawTransaction as { Destination?: string };
  first.Destination = Wallet.generate().address;
  assert.equal(explainSwapBatch(broken).ok, false);
  assert.equal(swapSignatureOk(broken), false);
  const extra = structuredClone(batch);
  (extra as { Memos?: unknown }).Memos = [];
  assert.equal(explainSwapBatch(extra).ok, false);
});

test("a Joey signature fragment is attached to the prepared swap only when it verifies", () => {
  const maker = Wallet.generate();
  const taker = Wallet.generate();
  const batch = buildSwapBatch({
    submitter: taker.address,
    cosigner: maker.address,
    submitterNfts: [nft(taker.address, 7)],
    cosignerNfts: [nft(maker.address, 8)],
    submitterXrpDrops: null,
    cosignerXrpDrops: null,
    submitterSequence: 90,
    cosignerSequence: 40,
    expiration: 860000000,
    fee: "120",
    lastLedger: 99_000_000,
  });
  const prepared = structuredClone(batch);
  signMultiBatch(maker, batch as never, { batchAccount: maker.address });
  const signer = (batch as unknown as { BatchSigners: unknown[] }).BatchSigners[0];
  const absorbed = absorbCosign(prepared, { tx_json: { hash: "ignored", BatchSigners: [signer] } });
  assert.equal(swapSignatureOk(absorbed), true);
  const forged = absorbCosign(prepared, {
    BatchSigner: { Account: maker.address, SigningPubKey: (signer as { BatchSigner: { SigningPubKey: string } }).BatchSigner.SigningPubKey, TxnSignature: "AB".repeat(32) },
  });
  assert.equal(forged, null);
});

