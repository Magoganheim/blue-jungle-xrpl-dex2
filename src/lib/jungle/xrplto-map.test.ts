import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { matchesQuery } from "./search.ts";
import { sanitizeHttpUrl } from "./urls.ts";
import { displayTicker, mapToken, mapTokenDetail, mapTokenList, volumeXrpFromRaw } from "./xrplto-map.ts";

const NOW = Date.parse("2026-12-07T00:00:00Z");

const RLUSD = {
  md5: "0dd550278b74cb6690fdae351e8e0df3",
  issuer: "rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De",
  currency: "524C555344000000000000000000000000000000",
  name: "RLUSD",
  exch: 1.3,
  pro24h: -3.35,
  marketcap: 903_314_644.88,
  tvl: 4_185_933.8,
  vol24hxrp: 3_762_287.17,
  dateon: NOW - 86_400_000,
  verified: 1,
  kyc: true,
  trendingScore: 0.2,
  AMM: "rhWTXC2m2gGGA9WozUaoMm6kLAVPb1tcS3",
  description: "Ripple USD",
  domain: "ripple.com",
  whitepaper: "https://ripple.com/reports/rlusd-whitepaper.pdf",
  social: { twitter: "ripple", telegram: "javascript:alert(1)" },
  maxMin24h: [1.36, 1.26],
};

describe("xrpl.to mapper", () => {
  it("decodes the hex currency and keeps market cap in XRP", () => {
    assert.equal(displayTicker(RLUSD.currency, "RLUSD"), "RLUSD");
    const token = mapToken(RLUSD, NOW);
    assert.ok(token);
    assert.equal(token.ticker, "RLUSD");
    assert.equal(token.marketcapXrp, RLUSD.marketcap);
    assert.equal(token.priceXrp, 1.3);
    assert.equal(token.change24hPct, -3.35);
    assert.equal(token.liquidityXrp, RLUSD.tvl);
    assert.equal(token.volumeXrp, RLUSD.vol24hxrp);
    assert.equal(token.ageMs, 86_400_000);
    assert.equal(token.verified, true);
    assert.equal(token.hasPool, true);
    assert.equal(token.currency, RLUSD.currency);
    assert.equal(token.pairKey, `${RLUSD.currency}:${RLUSD.issuer}`);
  });

  it("uses vol24hxrp only and rejects a drops-sized volume", () => {
    const blue = mapToken(
      {
        ...RLUSD,
        md5: "6121b309116937a9aa56c4828a6e02c9",
        name: "BLUE",
        issuer: "r4RyVdi2HTRM255khUszqnCNDA7CpfpexV",
        vol24hxrp: 311.93,
        vol24h: 300_000_000_000,
        vol24hx: 300_000_000_000,
      },
      NOW,
    );
    assert.equal(blue?.volumeXrp, 311.93);
    assert.equal(
      volumeXrpFromRaw({ vol24h: 300_000_000_000, vol24hx: 202_001_000_122 }),
      null,
    );
    assert.equal(volumeXrpFromRaw({ vol24hxrp: 202_001_000_122.28 }), null);
    assert.equal(volumeXrpFromRaw({ vol24hxrp: "311.93" }), 311.93);
  });

  it("does not collapse two issuers that share a ticker", () => {
    const other = {
      ...RLUSD,
      md5: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      issuer: "rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh",
      name: "RLUSD",
    };
    const tokens = mapTokenList([RLUSD, other], NOW);
    assert.equal(tokens.length, 2);
    assert.notEqual(tokens[0]?.md5, tokens[1]?.md5);
    assert.notEqual(tokens[0]?.pairKey, tokens[1]?.pairKey);
    assert.equal(tokens[0]?.ticker, tokens[1]?.ticker);
  });

  it("drops testnet rows and keeps a boolean verified flag", () => {
    assert.equal(mapToken({ ...RLUSD, tags: ["testnet"] }, NOW), null);
    assert.equal(mapToken({ ...RLUSD, network: "testnet" }, NOW), null);
    assert.equal(mapToken({ ...RLUSD, md5: "not-an-md5" }, NOW), null);
    const unverified = mapToken({ ...RLUSD, verified: false, AMM: null }, NOW);
    assert.equal(unverified?.verified, false);
    assert.equal(unverified?.hasPool, false);
  });

  it("maps detail links as http(s) only", () => {
    const detail = mapTokenDetail(RLUSD, NOW);
    assert.ok(detail);
    assert.equal(detail.description, "Ripple USD");
    assert.equal(detail.high24h, 1.36);
    assert.equal(detail.low24h, 1.26);
    const hrefs = detail.links.map((link) => link.href);
    assert.ok(hrefs.includes("https://ripple.com/"));
    assert.ok(hrefs.includes("https://ripple.com/reports/rlusd-whitepaper.pdf"));
    assert.ok(hrefs.includes("https://x.com/ripple"));
    assert.equal(hrefs.some((href) => href.startsWith("javascript:")), false);
    assert.equal(sanitizeHttpUrl("javascript:alert(1)"), null);
    assert.equal(
      matchesQuery(detail, "RLUSD.rMxCKbEDwqr76QuheSUMdEGf4B9xJ8m5De"),
      true,
    );
    assert.equal(matchesQuery(detail, "RLUSD.rHb9CJAWyB4rj91VRWn96DkukG4bwdtyTh"), false);
  });
});
