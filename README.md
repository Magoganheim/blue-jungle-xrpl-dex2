# XRPL Jungle Dex

**Trade without monkey business.**

Live XRPL DEX interface for discovering and trading tokens on the XRP Ledger mainnet.

## Live App

👉 **[https://blue-jungle-xrpl-dex.grok.me/](https://blue-jungle-xrpl-dex.grok.me/)**

This repository is linked to the live deployment above.

## Data Source Rule

**Only use [xrpl.to](https://xrpl.to) for all token data.**

Do not use any other sources for market quotes, token info, liquidity, volume, or related data. Those come exclusively from xrpl.to.

**Images are the one exception.** If xrpl.to has no logo, the desk may load a token image from [First Ledger](https://firstledger.net). Nothing else is taken from First Ledger. Order: `https://s1.xrpl.to/token/{md5}`, then First Ledger (`image_ref` on `https://token-cdn.firstledger.net`), then a generated initials mark.

## Features

- Live market board with price, 24h change, market cap, liquidity, volume, and age
- Filters: Trending, New, Majors, Verified, Mainnet, Pools, All
- Search by ticker, issuer, or both
- Launch watch for newly issued tokens
- Wallet connection (non-custodial — you keep your keys)
- Market and limit orders
- Trustline management on first buy
- Fee structure: 0% on trades under 5 XRP, then 0.18% capped at 4 XRP
- Data sourced exclusively from xrpl.to

## Links

- **Whitepaper**: https://blue-jungle-xrpl-dex.grok.me/whitepaper
- **Telegram**: https://t.me/jungledex
- **Dev**: @Zolid_xrpl
- **Project**: @blueybaboon

## About

XRPL Jungle Dex is a trading desk built for the XRP Ledger. The app does not hold keys or funds.

Built with Grok App Builder. This repository documents the project and points to the live deployment.

## Environment

Set these on the server. None of them are hardcoded, and none of the secrets are sent to the browser. See `agent.md` for how they are used.

- `XAMAN_API_KEY`
- `XAMAN_API_SECRET`
- `COOKIE_SECRET` (at least 16 characters)
- `WALLETCONNECT_PROJECT_ID`
- `DESK_FEE_ADDRESS`
- `XRPL_TO_API_KEY` (optional)

---

*Not financial advice. Trade at your own risk.*
