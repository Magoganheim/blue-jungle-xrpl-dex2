import { createFileRoute } from "@tanstack/react-router";
import { DeskShell } from "@/components/jungle/shell";

export const Route = createFileRoute("/whitepaper")({
  component: Whitepaper,
});

function Whitepaper() {
  return (
    <DeskShell>
      <article className="mx-auto max-w-2xl">
        <p className="text-sm text-brass">XRPL Jungle Dex</p>
        <h1 className="mt-2 font-display text-5xl leading-none">Trade without monkey business</h1>
        <p className="mt-4 text-base leading-relaxed text-muted">
          Jungle Dex is a non-custodial desk for tokens on the XRP Ledger mainnet. You keep your keys. The desk
          never holds a secret and never settles a trade on your behalf.
        </p>
        <h2 className="mt-8 font-display text-3xl">Markets</h2>
        <p className="mt-3 leading-relaxed">
          Every price, market cap, liquidity figure, volume, and description comes from xrpl.to. Market cap is
          denominated in XRP and is the primary sort. Filters — Trending, New, Majors, Verified, Mainnet, Pools,
          and All — are views over that same live mainnet list. Testnet issuers are dropped. Search matches a
          ticker, an issuer, or both, and tokens are keyed by their md5 and by issuer plus currency so two
          tokens can share a ticker.
        </p>
        <h2 className="mt-8 font-display text-3xl">Orders</h2>
        <p className="mt-3 leading-relaxed">
          Buys and sells are XRPL OfferCreate transactions. You can size an order by token amount or by XRP
          amount. A market order is immediate-or-cancel, bounded by 1%, 3%, or 5% slippage around the xrpl.to
          price. A limit order rests at the price you enter. The first buy of a token sets a trust line with a
          finite limit, never an unbounded one.
        </p>
        <h2 className="mt-8 font-display text-3xl">Desk fee</h2>
        <p className="mt-3 leading-relaxed">
          Trades under 5 XRP pay no desk fee. From 5 XRP, the fee is 0.18% of the XRP leg, capped at 4 XRP. The
          server computes it and, when it is due, asks your wallet to pay it to the desk address before the
          offer. The formula is not taken from the browser.
        </p>
        <h2 className="mt-8 font-display text-3xl">Wallets</h2>
        <p className="mt-3 leading-relaxed">
          Xaman, Joey (WalletConnect on mainnet), GemWallet, and Crossmark can sign. The browser only remembers
          which wallet you used and the account address. A Xaman user token is sealed with AES-GCM and stored
          in an HttpOnly cookie. Xaman payloads are built on the server from an allowlist: OfferCreate, TrustSet,
          or a payment to the desk fee address, and the account must be the one that signed in.
        </p>
        <h2 className="mt-8 font-display text-3xl">Risk</h2>
        <p className="mt-3 leading-relaxed text-muted">
          This is not financial advice. Tokens can go to zero, liquidity can vanish, and a signed transaction
          cannot be undone. Trade at your own risk.
        </p>
      </article>
    </DeskShell>
  );
}
