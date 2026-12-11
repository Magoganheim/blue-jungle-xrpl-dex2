import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { quoteTrade } from "./quote.ts";
import {
  TF_IMMEDIATE_OR_CANCEL,
  TF_SET_NO_RIPPLE,
  assertAutofillPreserved,
  buildAllowedTransaction,
  buildFromUntrusted,
  transactionsFromQuote,
} from "./sign-allowlist.ts";
import { TRUST_LIMIT_CAP, TRUST_LIMIT_FLOOR } from "./trust-limit.ts";

const ACCOUNT = "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh";
const ISSUER = "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De";
const FEE = "rPT1Sjq2YGrBMTttX4GZHjKu9dyfzbpAYe";
const CTX = { account: ACCOUNT, feeAddress: FEE };
const THIEF = "rw2ciyaNshpHe7bCHo4bRWq6pqqynnWKQg";

describe("sign allowlist", () => {
  it("builds a market buy as IOC and pays XRP to receive the token", () => {
    const tx = buildAllowedTransaction(
      {
        kind: "offerCreate",
        side: "buy",
        orderType: "market",
        currency: "USD",
        issuer: ISSUER,
        tokenValue: "10",
        xrpDrops: "20000000",
      },
      CTX,
    );
    assert.equal(tx.TransactionType, "OfferCreate");
    assert.equal(tx.Account, ACCOUNT);
    assert.equal(tx.Flags, TF_IMMEDIATE_OR_CANCEL);
    assert.deepEqual(tx.TakerPays, { currency: "USD", issuer: ISSUER, value: "10" });
    assert.equal(tx.TakerGets, "20000000");
  });

  it("builds a limit sell without the IOC flag", () => {
    const tx = buildAllowedTransaction(
      {
        kind: "offerCreate",
        side: "sell",
        orderType: "limit",
        currency: "USD",
        issuer: ISSUER,
        tokenValue: "10",
        xrpDrops: "20000000",
      },
      CTX,
    );
    assert.equal(tx.Flags, undefined);
    assert.equal(tx.TakerPays, "20000000");
    assert.deepEqual(tx.TakerGets, { currency: "USD", issuer: ISSUER, value: "10" });
  });

  it("ignores client txJson, appId, userToken, account, and destination", () => {
    const tx = buildFromUntrusted(
      {
        kind: "feePayment",
        drops: "9000",
        txJson: {
          TransactionType: "Payment",
          Account: THIEF,
          Destination: THIEF,
          Amount: "100000000",
        },
        appId: "evil-app",
        userToken: "leaked-user-token",
        account: THIEF,
        destination: THIEF,
      },
      CTX,
    );
    assert.equal(tx.Account, ACCOUNT);
    assert.equal(tx.Destination, FEE);
    assert.equal(tx.Amount, "9000");
    assert.equal(JSON.stringify(tx).includes("leaked-user-token"), false);
    assert.equal(JSON.stringify(tx).includes(THIEF), false);
  });

  it("sets a sane trust limit and refuses a 1e15 line", () => {
    const tx = buildFromUntrusted(
      {
        kind: "trustSet",
        currency: "USD",
        issuer: ISSUER,
        tokenAmount: "10",
        limitValue: "1000000000000000",
      },
      CTX,
    );
    const limit = tx.LimitAmount as { value: string };
    assert.equal(tx.Flags, TF_SET_NO_RIPPLE);
    assert.equal(limit.value, TRUST_LIMIT_FLOOR.toString());
    assert.notEqual(limit.value, "1000000000000000");
    const capped = buildAllowedTransaction(
      {
        kind: "trustSet",
        currency: "USD",
        issuer: ISSUER,
        tokenAmount: "999999999999999",
      },
      CTX,
    );
    assert.equal((capped.LimitAmount as { value: string }).value, TRUST_LIMIT_CAP.toString());
  });

  it("rejects a non-allowlisted kind and a fee above the cap", () => {
    assert.throws(() => buildFromUntrusted({ kind: "AccountSet", account: ACCOUNT }, CTX));
    assert.throws(() =>
      buildAllowedTransaction({ kind: "feePayment", drops: "5000000" }, CTX),
    );
  });

  it("quotes the desk fee into the payment and not into a client-supplied number", () => {
    const quote = quoteTrade({
      side: "buy",
      amountMode: "token",
      amount: "10",
      orderType: "market",
      slippageBps: 100,
      priceXrp: "1",
    });
    const built = transactionsFromQuote(
      quote,
      { side: "buy", orderType: "market", currency: "USD", issuer: ISSUER, needsTrust: true },
      CTX,
    );
    assert.equal(built.fee?.Amount, quote.feeDrops.toString());
    assert.equal(built.fee?.Destination, FEE);
    assert.deepEqual(built.steps, ["fee", "trust", "offer"]);
    assert.equal((built.offer.Flags as number) & TF_IMMEDIATE_OR_CANCEL, TF_IMMEDIATE_OR_CANCEL);
    const slipped = quoteTrade({
      side: "buy",
      amountMode: "xrp",
      amount: "4",
      orderType: "limit",
      limitPriceXrp: "1",
      priceXrp: "1",
    });
    const free = transactionsFromQuote(
      slipped,
      { side: "buy", orderType: "limit", currency: "USD", issuer: ISSUER, needsTrust: false },
      CTX,
    );
    assert.equal(free.fee, null);
    assert.deepEqual(free.steps, ["offer"]);
  });

  it("rejects an autofill that retargets the payment", () => {
    const before = buildAllowedTransaction({ kind: "feePayment", drops: "9000" }, CTX);
    assert.throws(() =>
      assertAutofillPreserved(before, { ...before, Destination: THIEF, Fee: "12" }, CTX),
    );
    assert.doesNotThrow(() =>
      assertAutofillPreserved(
        before,
        { ...before, Fee: "12", Sequence: 1, LastLedgerSequence: 9 },
        CTX,
      ),
    );
  });
});
