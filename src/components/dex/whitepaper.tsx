import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";

const STAGE_ONE = [
  "Trade any mainnet token from Xaman, Joey, Katz, WalletConnect, GemWallet, or Crossmark",
  "Top trending moves across the home screen, right to left",
  "Limit orders, filled from the live order book",
  "Market orders with slippage you set, starting at 2%",
  "Charts from 1 minute through 1 day",
  "New launch alerts. Nothing is bought for you",
  "Jeet and rug detection, marked with a cobra chicken",
  "Real-time data on every token: order book, charts, market cap, liquidity, and volume",
  "Swap either side of a pool. The pool keeps its trading fee, and there is no desk fee",
  "No desk fee on a buy under 5 XRP",
  "0.18% desk fee on larger trades, capped at 4 XRP",
  "Xaman is only asked to sign the desk's own transaction shapes",
  "Clickjack protection, so the desk cannot be framed by another site",
  "Live quotes and logos from the xrpl.to API",
  "Published on the open web, including bluejungledex.com",
];

const STAGE_TWO: { text: string; live: boolean }[] = [
  { text: "Base penetration testing", live: true },
  { text: "Bot swarm test", live: false },
];

const STAGE_THREE: { text: string; live: boolean }[] = [
  { text: "Buy and sell NFTs for XRP", live: true },
  { text: "Browse xrp.cafe, bidds, and First Ledger collections, then filter by price and rarity", live: true },
  { text: "Buy a listing, place an XRP offer, or swap any ledger NFTs. Both sides move together, or nothing does", live: true },
  { text: "Marketplace NFT sales pay 0.18% to the desk, capped at 4 XRP. The creator royalty is paid from the sale price", live: true },
  { text: "Auction with an expiring bid or buy-now price", live: true },
  { text: "Trade an NFT peer to peer with one address, including an NFT-for-NFT proposal", live: true },
  { text: "Collection price tracing", live: false },
  { text: "Auto-buy for floor sniping", live: false },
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
          The app does not hold your keys and it does not hold your funds. You connect a wallet you already have: Xaman, Joey, Katz, WalletConnect, GemWallet, or Crossmark. Connecting shares the account you approve. It does not take a seed or a secret. Every later transaction still has to be approved by you, in that wallet. The site cannot move XRP or tokens on its own, and it does not receive your other accounts.
        </P>
        <P>
          A Xaman sign-in is kept in a cookie the page cannot read. It is not saved with the rest of the page data. After you connect, Xaman is only asked to sign a transaction this desk built: a trade, a cancel, a trust line, the desk fee, a swap that pays you, a pool deposit, withdrawal, or vote, or an NFT offer, accept, or cancel. Anything else is refused before Xaman opens.
        </P>
      </Section>

      <Section title="2. What you can do">
        <H>Read the market</H>
        <P>
          The home screen opens on top trending. Those tokens move right to left. Under the header, a strip labeled Featured also moves right to left, inside a glowing gold border. It shows Blue, Seal, and the Seal NFT collections. Tokens show a logo, market cap, 24-hour change, volume in XRP when that volume is published, and a buy button. A collection shows its image, name, and floor in XRP. Each trending card shows the token, its price, the 24-hour change, and volume. New, majors, verified, and all are a table you can sort by 24-hour movers, by age, or by market cap. Quotes, logos, and descriptions refresh from xrpl.to. On a token page you can switch the chart between 1 minute, 15 minutes, 1 hour, 4 hours, and 1 day. The order book and a tape of recent buys and sells sit next to the quote. On a phone, the buy and sell ticket sits under the chart.
        </P>
        <H>Find a token</H>
        <P>
          Search a ticker, an issuer address, or both. The fields are labeled ticker and Issuer Address. If the token is not already on the board, the desk looks it up on the ledger.
        </P>
        <H>Trade</H>
        <P>
          A market order takes the book that is there, with a slippage you set. It starts at 2%. You can pick 0.5%, 1%, 2%, or 5%, or type your own from 0.1% to 50%. The order cancels if the price moves past that. A limit order rests until the market reaches your price. You can click a level on the order book to fill the ticket. The first time you buy a token, the wallet is also asked to open a no-ripple trust line. On Xaman, that limit is capped before the request opens. The ledger reserves about 0.2 XRP for the line. Opening it does not pay a desk fee.
        </P>
        <H>See what you hold</H>
        <P>
          With a wallet connected, the portfolio shows the XRP and tokens that account actually holds, with a dollar value and an XRP value on each line. Next to You pay, the ticket shows how much of that token the wallet already holds and what it is worth. Profit and loss is tracked after the desk fee.
        </P>
        <H>Watch new launches</H>
        <P>
          Launch watch lists only the last 24 hours. A new liquidity pool, or a new issuer address, shows up as soon as the ledger records it. You buy it yourself. Nothing is purchased automatically. Turn alerts on if you want a notice. The desk checks the issuer in the background and marks a suspicious one with a cobra chicken.
        </P>
        <H>Look up a pool</H>
        <P>
          The pools tab lists token-to-token liquidity pools. Search two tickers, or a ticker and XRP, to find a pair. From a pool you can swap one asset for the other, the same way a pool trade works on xMagnetic: you see the amount you receive, the minimum after slippage, how much comes from the pool and how much from the order book, the price impact, and the pool fee. You can also deposit both assets or one asset, withdraw LP tokens or the whole position, and vote on the pool fee. Each of those is its own wallet approval. There is no desk fee on a pool move. The pool fee stays in the pool.
        </P>
        <H>Trade an NFT</H>
        <P>
          The NFTs page lists collections and their images from xrp.cafe, bidds.com, and nft.firstledger.net. On the market list, type a collection name and matching collections appear as you type. Paste a link from xrp.cafe, xrpl.to, bidds, or First Ledger and that NFT opens. Under the header, a second strip scrolls the collections with the highest 24-hour XRP volume. Open a collection to see each NFT's image. Search for NFT takes a link to one NFT, or its number in that collection. You can narrow that list by a maximum price and by rarity rank, where 1 is the rarest. Open an NFT and its XRP price sits under the image. Buy takes that listed price. Offer lets you name the XRP you will pay. Trade opens every NFT in your wallet and every NFT in their wallet, with images, grouped by collection. That wallet can be the holder of the NFT you opened, or any other address you paste. Any NFT on the ledger can be traded. It is not limited to one collection. You pick what you give and what you want. Each side gives at least one NFT. One swap moves at most 4 NFTs. One side can also add XRP, unless that would push the transaction past 8 steps, which means 4 NFTs leave no room for XRP. An NFT for XRP alone is a sale, not a swap. Nothing is signed when you propose. They accept or decline with no clock. The proposed swap shows each NFT's image and any XRP as plus or minus next to that side. When you are both ready, someone starts a 30 minute window. You each sign once, in Xaman or in Joey. One wallet signs first and nothing is posted. The other wallet signs and posts, in Xaman or in Joey. The approval screen names the NFTs both ways and any XRP. If this Xaman sign-in cannot hold an unsubmitted signature, that wallet posts the trade instead and the other wallet signs first, so a Xaman user still finishes inside Xaman. The last signature is the transaction the ledger applies. It is all or nothing. If any NFT cannot move, or one byte of the swap does not match what you agreed, nothing moves. The offers inside it are free, sent only to the other wallet, and they expire with the window, so nobody can take one NFT and keep their own. There is no swap fee and no royalty, because the NFT offers are 0 XRP. Do not use either wallet for anything else during those 30 minutes. Another transaction changes the sequence and the swap stops. On Peer to peer, open offers from your wallet are listed with their images. Remove old offers cancels the ones you choose with NFTokenCancelOffer. That does not move an NFT. A marketplace buy or an accepted bid is separate. That still pays 0.18% of the price to rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB, capped at 4 XRP, and the creator royalty comes out of the sale price. Peer to peer can still offer or bid one NFT for XRP with a single address. A price of 0 on a peer XRP offer transfers it. You approve each one in your wallet.
        </P>
      </Section>

      <Section title="3. How a trade is approved">
        <P>
          You type the amount you want to pay. The screen shows what you should receive, the current ask and bid, and the desk fee. Nothing is sent until you approve it in your wallet.
        </P>
        <Ul>
          <Li>Xaman on a phone receives a sign request you approve in the Xaman app. If Xaman already knows the account, it can push that request to the phone.</Li>
          <Li>Xaman in a desktop browser uses the same sign request. You can open it from the desk. The request was rebuilt on the server. Compare the amount, the token, and the destination with the ticket.</Li>
          <Li>Joey and Katz on a phone open from a QR code. Joey on a desktop browser can use the Joey extension.</Li>
          <Li>WalletConnect opens a QR code for an app that supports it.</Li>
          <Li>GemWallet and Crossmark are desktop extensions. They open their own approval screen. On a phone, use Xaman, Joey, Katz, or WalletConnect.</Li>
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
          You can read markets without connecting anything. A buy or sell is a real ledger transaction and only happens after you approve it in your wallet. Check that screen before you approve it. The amount, the token, and the destination of the desk fee should match what the desk just showed you. The fee address is rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB.
        </P>
      </Section>

      <Section title="8. What this app does not do">
        <Ul>
          <Li>It does not custody assets. Losing the wallet's own backup means those funds are gone, and this desk cannot restore them.</Li>
          <Li>It does not guarantee a fill, a price, or a profit.</Li>
          <Li>It does not list only "good" tokens. Mainnet includes experiments, copies, and tokens with almost no liquidity.</Li>
          <Li>It is not a bank, and it cannot reverse a ledger transaction after it validates.</Li>
          <Li>The cobra chicken flag is not an audit.</Li>
          <Li>It does not buy new launches for you.</Li>
        </Ul>
      </Section>

      <Section title="9. Roadmap">
        <P>Stage one is the desk you can use now. Stage two is the work still in front of that. Stage three is the NFT desk. Collection price tracing and floor sniping are not built.</P>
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
            <Li key={item.text}>
              <Status live={item.live} /> {item.text}
            </Li>
          ))}
        </Ul>
        <P>A later item is a plan, not a feature. Nothing still marked in progress is a promise of a date.</P>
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
          <Li>AMM. An automated pool that holds two assets. You can look one up, swap one side for the other, deposit, withdraw, and vote on its fee. Each move waits for your wallet.</Li>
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
