# XRPL Jungle Dex

Original desk layout in `src/components/dex`. Tagline: **Trade without monkey business.**

Non-custodial. The app stores a public address and a wallet session (provider, Xaman user token, WalletConnect topic). It never asks for a seed or a secret. Connecting does not submit a payment. Each later trade is signed in the wallet.

## Data

Token quotes come from `GET https://api.xrpl.to/v1/tokens` in `src/lib/live-board.ts`. The browser does not call xrpl.to. Logos are computed as `md5(issuer + "_" + 40-hex currency)` and fetched in `src/routes/icon.$issuer.$currency.ts`:

1. `GET https://api.xrpl.to/v1/thumb/{md5}?w=64` when `XRPL_TO_API_KEY` is set
2. otherwise `https://xrpl.to/api/proxy/api/thumb/{md5}?w=64`

Only `xrpl.to` and `api.xrpl.to` are accepted. Hits cache for 2 hours. Misses cache for 45 seconds. A rate limit is not cached as a miss.

## Wallets

`src/components/dex/wallet-qr.tsx` offers Xaman, WalletConnect, Joey, Katz, GemWallet, and Crossmark.

- Xaman: own keys (`XAMAN_API_KEY` / `XAMAN_API_SECRET`) when set, otherwise the shared QR sign-in in `src/lib/qr-connect.ts`.
- Joey, Katz, and WalletConnect share `src/lib/joey-wc.ts`. Sign method is `xrpl_signTransaction` with `{ tx_json }` only. Project id is `VITE_REOWN_PROJECT_ID`, then `VITE_WALLETCONNECT_PROJECT_ID`, then the public Joey toolkit id.
- GemWallet and Crossmark are desktop extensions. The dialog asks for the extension popup to be closed before connect.

## Trades

`src/lib/fees.ts` prices the desk fee: 0 on a buy under 5 XRP, otherwise 0.18% capped at 4 XRP. The fee is its own payment. The offer is signed separately. A first buy can include a trust line. Nothing is submitted without the wallet approving that step.
