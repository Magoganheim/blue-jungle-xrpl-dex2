import type { ReactNode } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { DeskShell } from "@/components/jungle/shell";

export const Route = createFileRoute("/whitepaper")({
  component: Whitepaper,
});

const STAGE_ONE = [
  "Trade any mainnet token from Joey or Xaman, on desktop and on the phone",
  "Limit orders, filled from the live order book",
  "New launch alerts. Nothing is bought for you",
  "Jeet and rug detection, marked with a cobra chicken",
  "Real-time data on every token: order book, charts, market cap, liquidity, and volume",
  "No desk fee on a buy under 5 XRP",
  "0.18% desk fee on larger trades, capped at 4 XRP",
  "Clickjack protection, so the desk cannot be framed by another site",
  "Live quotes from the xrpl.to API",
];

const STAGE_TWO = [
  { text: "Find token-to-token liquidity pools by two tickers or two issuer addresses", live: true },
  { text: "Base penetration testing", live: true },
  { text: "Bot swarm test", live: false },
  { text: "Deposit into and withdraw from AMM positions", live: false },
  { text: "Vote on AMM positions", live: false },
  { text: "A public domain for the desk", live: false },
];

const STAGE_THREE = ["Buy, sell, and auction NFTs", "Trade peer to peer", "Collection price tracing", "Auto-buy for floor sniping"];

function Whitepaper() {
  return (
    <DeskShell>
      <article className="mx-auto max-w-2xl px-4 py-8">
        <p className="text-xs font-semibold tracking-brand text-azure">USER WHITEPAPER</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">XRPL Jungle Dex</h1>
        <p className="mt-2 text-sm leading-relaxed text-mist">
          A desk for reading and trading tokens on the XRP Ledger, with your own wallet. December 2026.
        </p>
        <p className="mt-4 text-sm leading-relaxed">
          This page is for people who want to know what the app does before they connect a wallet. It is not an offer of securities, not investment advice, and not a promise that any token will hold its price.
        </p>
        <a href="/whitepaper.pdf" download className="mt-4 inline-flex h-9 items-center border border-line px-3 text-sm font-semibold text-azure">
          Download PDF
        </a>
        <Section title="1. What this app is">
          <P>
            XRPL Jungle Dex is a trading desk for tokens that live on the XRP Ledger mainnet. You use it to find a token, see what the market is doing, and, if you choose, buy or sell with a wallet you already control.
          </P>
          <P>
            The app does not hold your keys and it does not hold your funds. Connecting Joey or Xaman shares the account you approve. Every later transaction still has to be approved by you. The site cannot move XRP or tokens on its own. A Xaman user token is sealed in an HttpOnly cookie. WalletConnect sessions stay in memory, not in localStorage.
          </P>
        </Section>
        <Section title="2. What you can do">
          <H>Read the market</H>
          <P>
            The home board lists tokens with a live price, change, market cap, liquidity, 24-hour volume, and age. You can sort by 24-hour movers, by age, and by market cap, and switch the board between trending, new, majors, verified, and mainnet. Quotes, logos, and descriptions refresh from xrpl.to.
          </P>
          <H>Find a token</H>
          <P>Search a ticker, an issuer address, or both. If the token is not already on the board, the desk looks it up on xrpl.to.</P>
          <H>Trade</H>
          <P>
            A market order takes the book that is there, with a slippage you set, and cancels if it does not cross. A limit order rests until the market reaches your price. The first time you buy a token, the wallet is also asked to open a trust line. Opening that line does not pay a desk fee.
          </P>
          <H>See what you hold</H>
          <P>With a wallet connected, the portfolio shows the XRP and tokens that account actually holds, read from the ledger.</P>
          <H>Watch new launches</H>
          <P>Launch watch is off until you turn it on. While it is on, a new issuer shows up in the list. You buy it yourself. Nothing is purchased automatically.</P>
        </Section>
        <Section title="3. How a trade is approved">
          <P>You type the amount you want to pay. The screen shows what you should receive and the desk fee. Nothing is sent until you approve it in your wallet. The server builds the transaction from an allowlist. The browser cannot supply the transaction, the Xaman token, or the app id.</P>
          <aside className="border border-line bg-ice px-4 py-3 text-sm leading-relaxed">
            <p className="font-semibold">Connecting is not a blank check</p>
            <p className="mt-1 text-mist">A connection does not let this site move your funds. It does not hand over your seed. Every buy, sell, trust line, and fee is a separate approval in your wallet.</p>
          </aside>
        </Section>
        <Section title="4. What you pay">
          <H>Desk fee</H>
          <P>0.18% of the trade's XRP size, and never more than 4 XRP. A buy under 5 XRP pays no desk fee. A sell always pays the 0.18%, still capped at 4 XRP. The server computes it. A limit that is only resting does not pay it until the order actually crosses. Trust lines are free of the desk fee.</P>
          <H>Network fee</H>
          <P>The XRP Ledger charges its own tiny fee to accept a transaction. That fee is burned by the ledger. It does not go to the desk.</P>
          <H>Trust-line reserve</H>
          <P>The first time an account holds a given token, the ledger locks about 0.2 XRP as a reserve for that trust line. It is not a fee paid to the desk.</P>
        </Section>
        <Section title="7. Keeping the page honest">
          <P>Prices, market cap, liquidity, and 24-hour volume come from xrpl.to and stay on that source. Volume is the 24h XRP figure, never a token-unit field. Logos are loaded through the desk: xrpl.to, then First Ledger, then initials. BLUE uses its First Ledger image.</P>
          <P>The desk refuses to be embedded in another website's frame.</P>
        </Section>
        <Section title="9. Roadmap">
          <H>Stage one. Live</H>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-mist">
            {STAGE_ONE.map((item) => (
              <li key={item}>
                <span className="font-semibold text-azure">Live. </span>
                {item}
              </li>
            ))}
          </ul>
          <H>Stage two. In progress</H>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-mist">
            {STAGE_TWO.map((item) => (
              <li key={item.text}>
                <span className={item.live ? "font-semibold text-azure" : "font-semibold text-faint"}>{item.live ? "Live. " : "In progress. "}</span>
                {item.text}
              </li>
            ))}
          </ul>
          <H>Stage three. NFT marketplace</H>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-mist">
            {STAGE_THREE.map((item) => (
              <li key={item}>
                <span className="font-semibold text-faint">In progress. </span>
                {item}
              </li>
            ))}
          </ul>
          <P>A later stage is a plan, not a feature. Nothing in stage two or stage three is a promise of a date.</P>
        </Section>
        <p className="mt-8 text-sm text-mist">
          <Link to="/" className="font-semibold text-azure">
            Back to the board
          </Link>
        </p>
      </article>
    </DeskShell>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

function H({ children }: { children: ReactNode }) {
  return <h3 className="pt-1 text-sm font-semibold">{children}</h3>;
}

function P({ children }: { children: ReactNode }) {
  return <p className="text-sm leading-relaxed text-mist">{children}</p>;
}
