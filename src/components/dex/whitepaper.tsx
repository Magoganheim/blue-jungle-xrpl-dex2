import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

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

const STAGE_TWO: { text: string; live: boolean }[] = [
  { text: "Find token-to-token liquidity pools by two tickers or two issuer addresses", live: true },
  { text: "Base penetration testing", live: true },
  { text: "Bot swarm test", live: false },
  { text: "Deposit into and withdraw from AMM positions", live: false },
  { text: "Vote on AMM positions", live: false },
  { text: "A public domain for the desk", live: false },
];

const STAGE_THREE = [
  "Buy, sell, and auction NFTs",
  "Trade peer to peer",
  "Collection price tracing",
  "Auto-buy for floor sniping",
];

export function WhitepaperPage() {
  return (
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
          The app does not hold your keys and it does not hold your funds. Connecting Joey or Xaman shares the account you approve. Every later transaction still has to be approved by you, in that wallet app on the phone or in the browser extension. The site cannot move XRP or tokens on its own, and it does not receive your other accounts.
        </P>
      </Section>

      <Section title="2. What you can do">
        <H>Read the market</H>
        <P>
          The home board lists tokens with a live price, change, market cap, liquidity, 24-hour volume, and age. You can sort by 24-hour movers, by age, and by market cap, and switch the board between trending, new, majors, verified, and mainnet. Quotes, logos, and descriptions refresh from xrpl.to. On a token page you can switch the chart between 1 hour, 6 hours, 12 hours, and 24 hours. The order book and a tape of recent buys and sells sit next to the quote.
        </P>
        <H>Find a token</H>
        <P>
          Search a ticker, an issuer address, or both. The fields are labeled ticker and Issuer Address. If the token is not already on the board, the desk looks it up on the ledger.
        </P>
        <H>Trade</H>
        <P>
          A market order takes the book that is there, with a slippage bound, and cancels if it does not cross. A limit order rests until the market reaches your price. You can click a level on the order book to fill the ticket. The first time you buy a token, the wallet is also asked to open a trust line. The ledger reserves about 0.2 XRP for it. Opening that line does not pay a desk fee.
        </P>
        <H>See what you hold</H>
        <P>
          With a wallet connected, the portfolio shows the XRP and tokens that account actually holds, with a dollar value and an XRP value on each line. Next to You pay, the ticket shows how much of that token the wallet already holds and what it is worth. Profit and loss is tracked after the desk fee.
        </P>
        <H>Watch new launches</H>
        <P>
          Launch watch is off until you turn it on. While it is on, a new issuer shows up in the list and a notice appears. You buy it yourself. Nothing is purchased automatically. The desk checks the issuer in the background and marks a suspicious one with a cobra chicken.
        </P>
        <H>Look up a pool</H>
        <P>
          The pools tab lists token-to-token liquidity pools. Search two tickers or two issuer addresses to find a pair, with each token's logo on the row. Depositing, withdrawing, and voting on those positions is still being finished. See stage two.
        </P>
      </Section>

      <Section title="3. How a trade is approved">
        <P>
          You type the amount you want to pay. The screen shows what you should receive, the current ask and bid, and the desk fee. Nothing is sent until you approve it in your wallet.
        </P>
        <Ul>
          <Li>Joey on a phone opens the Joey app on the request that is waiting. If it does not come forward, tap Open Joey to approve at the top of the desk.</Li>
          <Li>Joey in a desktop browser uses the Joey extension.</Li>
          <Li>Xaman on a phone receives a sign request you approve in the Xaman app. If Xaman already knows the account, it can push that request to the phone.</Li>
          <Li>Xaman in a desktop browser uses the same sign request. You can open it from the desk.</Li>
        </Ul>
        <P>
          When the wallet can do it, the trade and the desk fee are one approval, so the fee cannot be skipped while the trade goes through. If the wallet cannot sign that combined request, it shows the trade first and the fee payment right after. You approve each one. A buy under 5 XRP has no fee payment attached.
        </P>
        <aside className="border border-line bg-ice px-4 py-3 text-sm leading-relaxed">
          <p className="font-semibold">Connecting is not a blank check</p>
          <p className="mt-1 text-mist">
            A connection does not let this site move your funds. It does not hand over your seed, your secret numbers, or your other accounts. Every buy, sell, trust line, and fee is a separate approval in your wallet.
          </p>
        </aside>
      </Section>

      <Section title="4. What you pay">
        <P>A filled trade can cost three different things. They are not the same fee.</P>
        <H>Desk fee</H>
        <P>
          0.18% of the trade's XRP size, and never more than 4 XRP. A buy under 5 XRP pays no desk fee. A sell always pays the 0.18%, still capped at 4 XRP. It is a payment to the desk wallet rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB. It is shown before you sign. A limit that is only resting does not pay it until the order actually crosses. Trust lines are free of the desk fee.
        </P>
        <H>Network fee</H>
        <P>The XRP Ledger charges its own tiny fee to accept a transaction, on the order of 0.000012 XRP. That fee is burned by the ledger. It does not go to the desk.</P>
        <H>Trust-line reserve</H>
        <P>The first time an account holds a given token, the ledger locks about 0.2 XRP as a reserve for that trust line. It is not a fee paid to the desk. It stays reserved while the line is open.</P>
        <P>There is no charge to connect a wallet, and no charge to look at the board, the charts, or the tape.</P>
      </Section>

      <Section title="5. How to read a token">
        <Ul>
          <Li>Price, in dollars and in XRP.</Li>
          <Li>Change over 1 hour, 6 hours, 12 hours, or 24 hours. The 1-hour and 24-hour figures follow xrpl.to. The 6-hour and 12-hour figures are measured on the same XRP candles.</Li>
          <Li>Market cap, liquidity, and 24-hour trade volume, taken from xrpl.to and shown in dollars.</Li>
          <Li>Age, counted from when the token was issued.</Li>
          <Li>A chart, the order book, and a tape of recent buys and sells.</Li>
          <Li>Whether your connected wallet already holds the token, what that holding is worth, and whether the trust line is open.</Li>
        </Ul>
        <P>A missing logo does not mean the token is unsafe, and a present logo does not mean it is safe.</P>
      </Section>

      <Section title="6. The cobra chicken mark">
        <P>
          Some issuer wallets have a history that looks like a rug: a token is created, buyers arrive, and the issuer pulls the liquidity. When the desk recognizes that pattern, it marks the token with a cobra chicken and the line "Jeet Detected, would you trust a cobra chicken?"
        </P>
        <P>
          The mark is a warning, not a verdict. It can miss a wallet that has not shown that pattern yet. New launches are checked the same way. You can still open the token and trade it yourself.
        </P>
      </Section>

      <Section title="7. Keeping the page honest">
        <P>
          Prices, market cap, liquidity, and 24-hour volume come from xrpl.to and stay on that source. The desk does not replace a published 24-hour volume with a short sample of recent ledger transactions. Logos are loaded through the desk so they still show when a third-party image host is blocked.
        </P>
        <P>
          The desk refuses to be embedded in another website's frame. A lookalike page cannot sit on top of Connect or the approve buttons and click them for you.
        </P>
        <P>
          You can read markets without connecting anything. A buy or sell is a real ledger transaction and only happens after you approve it in Joey or Xaman. Check the wallet screen before you approve it. The amount, the token, and the destination of the desk fee should match what the desk just showed you.
        </P>
      </Section>

      <Section title="8. What this app does not do">
        <Ul>
          <Li>It does not custody assets. Losing the wallet's own backup means those funds are gone, and this desk cannot restore them.</Li>
          <Li>It does not guarantee a fill, a price, or a profit.</Li>
          <Li>It does not list only "good" tokens. Mainnet includes experiments, copies, and tokens with almost no liquidity.</Li>
          <Li>It is not a bank, and it cannot reverse a ledger transaction after it validates.</Li>
          <Li>The cobra chicken flag is not an audit.</Li>
          <Li>It does not buy new launches for you, and it does not yet move AMM deposits, withdrawals, or votes.</Li>
        </Ul>
      </Section>

      <Section title="9. Roadmap">
        <P>Stage one is the desk you can use now. Stage two is the work in front of that. Stage three is an NFT marketplace that is not built yet.</P>
        <H>Stage one. Live</H>
        <Ul>
          {STAGE_ONE.map((item) => (
            <Li key={item}>
              <Status live /> {item}
            </Li>
          ))}
        </Ul>
        <H>Stage two. In progress</H>
        <Ul>
          {STAGE_TWO.map((item) => (
            <Li key={item.text}>
              <Status live={item.live} /> {item.text}
            </Li>
          ))}
        </Ul>
        <H>Stage three. NFT marketplace</H>
        <Ul>
          {STAGE_THREE.map((item) => (
            <Li key={item}>
              <Status live={false} /> {item}
            </Li>
          ))}
        </Ul>
        <P>A later stage is a plan, not a feature. Nothing in stage two or stage three is a promise of a date.</P>
      </Section>

      <Section title="10. Risks, in plain words">
        <P>
          Tokens on the XRP Ledger can go to zero. Liquidity can disappear between the moment you read the page and the moment your wallet asks you to sign. A name, a logo, and a ticker can be copied. The issuer address is the identity that matters. If two tokens share a ticker, compare the issuer before you buy.
        </P>
        <P>
          You can lose the XRP you spend. A resting limit stays until it fills, you cancel it, or the ledger's own rules expire it. If the approval screen does not match the ticket, decline it. This page is not advice to buy, sell, or hold any token, including XRP.
        </P>
      </Section>

      <Section title="11. A short glossary">
        <Ul>
          <Li>XRP. The native coin of the XRP Ledger. You spend it to buy tokens, and you receive it when you sell.</Li>
          <Li>Token. An issued currency, identified by a currency code and an issuer address.</Li>
          <Li>Issuer address. The account that issued the token. The ticker is only a label.</Li>
          <Li>Trust line. Permission for your account to hold a token, with a reserve of about 0.2 XRP.</Li>
          <Li>Order book. The live bids and asks. A market order takes from it. A limit order joins it.</Li>
          <Li>Desk fee. 0.18% of a filled trade, capped at 4 XRP. Buys under 5 XRP pay none. Paid to the desk wallet when you approve it.</Li>
          <Li>AMM. An automated pool that holds two tokens. Finding those pools is live. Moving a position is not finished.</Li>
          <Li>Mainnet. The live XRP Ledger. A signed transaction is final once it validates.</Li>
        </Ul>
      </Section>

      <p className="mt-8 text-sm text-mist">
        <Link to="/" className="font-semibold text-azure">
          Back to the board
        </Link>
      </p>
    </article>
  );
}

function Status({ live }: { live: boolean }) {
  return <span className={live ? "font-semibold text-azure" : "font-semibold text-faint"}>{live ? "Live." : "In progress."}</span>;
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

function Ul({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-mist">{children}</ul>;
}

function Li({ children }: { children: ReactNode }) {
  return <li>{children}</li>;
}
