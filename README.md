# XRPL Jungle Dex

**Trade without monkey business.**

The original desk layout, with live mainnet quotes. Prices, names, and token icons come from [xrpl.to](https://xrpl.to). The app never holds a seed or a secret. Connecting a wallet does not move funds. Every trade is a separate approval in the wallet.

## Live app

[https://blue-jungle-xrpl-dex.grok.me/](https://blue-jungle-xrpl-dex.grok.me/)

## Desk

- Board with price, 24h change, market cap, liquidity, volume, and age
- Trending, new, majors, verified, and mainnet
- Search, token page, pools, ranks, and portfolio
- Launch watch for new issuances
- Wallet connect: Xaman, WalletConnect, Joey, Katz, GemWallet, and Crossmark
- Buys and sells sign in the connected wallet, including the trust line on a first buy
- Desk fee: none on a buy under 5 XRP, otherwise 0.18% capped at 4 XRP

## Icons and quotes

Quotes are read from `https://api.xrpl.to/v1`. Logos are loaded only from xrpl.to (`https://xrpl.to/api/proxy/api/thumb/{md5}`, or `GET /v1/thumb/{md5}` when `XRPL_TO_API_KEY` is set) and served from this app at `/icon/{issuer}/{currency}`. A missing image falls back to initials. No other image host is used.

## Environment

Optional. The desk runs without them.

- `XRPL_TO_API_KEY` — official xrpl.to image endpoint
- `XAMAN_API_KEY` and `XAMAN_API_SECRET` — own Xaman sign-in. Without them, connect uses the shared Xaman QR path
- `VITE_WALLETCONNECT_PROJECT_ID` or `VITE_REOWN_PROJECT_ID` — WalletConnect project id. A public Joey toolkit id is the fallback

---

*Not financial advice. Trade at your own risk.*
