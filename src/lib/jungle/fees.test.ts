import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mulDecimal, xrpToDrops } from "./decimal.ts";
import { deskFeeDrops, deskFeeXrp } from "./fees.ts";
import { quoteTrade } from "./quote.ts";

describe("desk fee", () => {
  it("is zero under 5 XRP", () => {
    assert.equal(deskFeeDrops(4_999_999n), 0n);
    assert.equal(deskFeeXrp(1_000_000n), "0");
  });

  it("charges 0.18% at 5 XRP and at 100 XRP", () => {
    assert.equal(deskFeeDrops(5_000_000n), 9_000n);
    assert.equal(deskFeeXrp(5_000_000n), "0.009");
    assert.equal(deskFeeDrops(100_000_000n), 180_000n);
    assert.equal(deskFeeXrp(100_000_000n), "0.18");
  });

  it("caps the fee at 4 XRP", () => {
    assert.equal(deskFeeDrops(10_000_000_000n), 4_000_000n);
    assert.equal(deskFeeXrp(10_000_000_000n), "4");
    assert.equal(deskFeeDrops(2_222_222_223n), 4_000_000n);
  });

  it("uses the offer's XRP leg, so a 4.99 XRP buy stays free", () => {
    const quote = quoteTrade({
      side: "buy",
      amountMode: "xrp",
      amount: "4.99",
      orderType: "limit",
      limitPriceXrp: "1",
      priceXrp: "1",
    });
    assert.equal(quote.feeDrops, 0n);
    assert.equal(quote.notionalDrops, xrpToDrops("4.99"));
  });

  it("charges a 5 XRP market buy after the quote", () => {
    const quote = quoteTrade({
      side: "buy",
      amountMode: "xrp",
      amount: "5",
      orderType: "limit",
      limitPriceXrp: "2",
      priceXrp: "2",
    });
    assert.equal(quote.feeDrops, 9_000n);
    assert.equal(mulDecimal("10", "2"), "20");
  });
});
