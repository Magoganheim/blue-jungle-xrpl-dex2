# XRPL Jungle Dex — agent notes

Live mainnet desk. Tagline: **Trade without monkey business.**

Token market data comes only from [xrpl.to](https://xrpl.to). Ledger signing uses `xrpl.js` against `wss://xrplcluster.com`, then `wss://s1.ripple.com`. There is no mock board, no testnet list, and no paper wallet.

## xrpl.to

Base URL: `https://api.xrpl.to/v1`. Optional header `X-Api-Key` from `XRPL_TO_API_KEY` (server only).

| Call | Path | When |
| --- | --- | --- |
| Board page | `GET /tokens?limit=100&offset=N&sort=…&order=desc` | One page, 100 rows |
| Search | same list path plus `filter=` | Ticker, name, or issuer text |
| Detail | `GET /token/{md5}?desc=yes` | The open token only |
| Logo | Images only may come from First Ledger. Order: `https://s1.xrpl.to/token/{md5}`, then `POST https://api.firstledger.net/api/token` with issuer and currency, reading only `image_ref` on `https://token-cdn.firstledger.net`, then a generated initials SVG. The desk serves `/logo/{md5}` so the browser never calls those hosts. A non-image, a file under 64 bytes, or a fetch failure is a miss. Hits and misses are cached in memory |

Sorts, all still the `/tokens` endpoint:

| Filter | `sort` | Extra cut |
| --- | --- | --- |
| All, Mainnet | `marketcap` | Live mainnet rows only |
| Majors | `marketcap` | First 25 of that page |
| Verified | `marketcap` | `verified` is `1`, `true`, or `"1"` |
| Pools | `tvl` | A non-empty `AMM` account (string or `{ account }`) |
| Trending | `trendingScore` | — |
| New, launch watch | `dateon` | Launch watch is the first 12 |

Market cap is the `marketcap` field and is already in XRP. It is the default sort and the strongest number on the board.

### Field mapping

| UI | xrpl.to |
| --- | --- |
| Identity | `md5` (primary), `issuer` + `currency` (`pairKey`). Never the ticker alone |
| Ticker | 3-character `currency`, or ASCII decoded from a 40-hex code (`524C555344…` → `RLUSD`). `name` is the label |
| Price | `exch` (XRP per token) |
| 24h | `pro24h` (percent). `maxMin24h` is the high/low on the token page |
| Market cap | `marketcap` (XRP) |
| Liquidity | `tvl` (XRP) |
| Volume | `vol24hxrp` only, in XRP. `vol24h` and `vol24hx` are ignored. Missing, negative, or above 1e9 XRP (a drops-sized sum) is shown as — |
| Age | `dateon` (ms), stored as `issuedAt`. The board formats a two-unit age from that timestamp on each render (`12m`, `5h 20m`, `3d 4h`, `2mo 12d`, `2y 3mo`), not from a cached duration |
| Verified | `verified` |
| Description | `description` on the detail call (`?desc=yes`) |
| Links | `domain`, `whitepaper`, `social.*` |

External links are rewritten to `http:` or `https:` only. Anything else is dropped. Anchors use `rel="noopener noreferrer"`.

Rows are discarded when `md5` is not 32 hex, the issuer fails `isValidClassicAddress`, or `network` / `tags` / `testnet` / `devnet` mark the row as not mainnet.

Show **Data by xrpl.to** (`https://xrpl.to`) on every surface that renders this data.

## Cache and rate limit

Anonymous xrpl.to limits are tight (about 5 requests/minute on `/tokens`, 333/day). The browser never calls xrpl.to.

- Server memory cache: list and search **3 minutes**, token detail **30 seconds**.
- A failed refresh serves the last cached payload and flags it stale. With no cache, the board shows an error and stays empty.
- Upstream calls are serialized and capped at **4 per rolling minute**.
- The client uses React Query: board and search `refetchInterval` **60s**, open token **30s**. Those polls hit the server cache, not xrpl.to, until the TTL expires.

## Trading

`src/lib/jungle/quote.ts` sizes the offer from the xrpl.to price.

- Buy: `TakerPays` is the token, `TakerGets` is XRP drops.
- Sell: the reverse.
- Token amount or XRP amount, toggled in the ticket.
- Market: price is moved by the slippage bound (1%, 3%, or 5%) against the trader, and `Flags` is `tfImmediateOrCancel` (`131072`).
- Limit: the typed XRP-per-token price, no IOC flag.
- Desk fee is on the offer’s XRP leg: **0 under 5 XRP**, otherwise **0.18%**, **capped at 4 XRP**. Integer drops, rounding down. The fee is a separate `Payment` to `DESK_FEE_ADDRESS`, signed before the offer. The browser does not choose the amount.
- First buy: `account_lines` on mainnet. If the line is missing, a `TrustSet` is added with `tfSetNoRipple`. The limit is at least 1e9, or ten times the buy, and never above 1e12. It is not 1e15.
- `xrpl.js` `autofill` adds `Fee`, `Sequence`, and `LastLedgerSequence` for browser wallets. The network `Fee` must stay ≤ 1 XRP. Xaman payloads omit sequence and fee so Xaman can fill them when the phone signs.
- Autofill is rejected if it changes `Account`, the payment `Destination`, or any other economic field, or if `NetworkID` is not mainnet (`0`).

## Xaman allowlist

`beginXamanSign` ignores client `txJson`, `appId`, `userToken`, `account`, and `destination`. It requires the sealed cookie, reads the address and user token from that cookie, and builds one of:

- `OfferCreate`
- `TrustSet`
- `Payment` whose `Destination` is `DESK_FEE_ADDRESS` and whose `Amount` is the server fee (at most 4 XRP)

`Account` is the cookie address. A fee payload must be signed before the offer payload when the fee is non-zero. Create is rate-limited per IP and per account; polls are rate-limited per IP. Failures returned to the browser are the fixed strings in `src/lib/jungle/messages.ts`.

The Xaman user token is AES-256-GCM (key = SHA-256 of `COOKIE_SECRET`), version byte + 12-byte IV + ciphertext, base64url, in cookie `azure_desk_xaman` with `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`.

## Wallet storage

Zustand persist name: `azure-desk`. `partialize` writes only `provider` and `address`.

On load, `scrubWalletStorage` rewrites that entry down to those two fields and deletes every `wc@2:` key. `installSecretStorageGuards` makes `localStorage.setItem` ignore `wc@2:` keys. Joey uses `MemoryKeyValueStorage` passed into WalletConnect as `storage`, chain `xrpl:0` (mainnet). The project id is `WALLETCONNECT_PROJECT_ID` with no fallback. A Joey session cannot be restored after refresh, so a hydrated Joey provider is cleared.

## Environment

| Variable | Required | Where |
| --- | --- | --- |
| `XAMAN_API_KEY` | For Xaman | Server. Sent only to `xumm.app` |
| `XAMAN_API_SECRET` | For Xaman | Server |
| `COOKIE_SECRET` | For Xaman | Server, 16+ characters. Derives the AES-GCM key |
| `WALLETCONNECT_PROJECT_ID` | For Joey | Server. The config function hands the public id to the browser. No hardcoded id |
| `DESK_FEE_ADDRESS` | To trade | Server. Classic r-address. Trading stays disabled until it is valid |
| `XRPL_TO_API_KEY` | No | Server. Anonymous tier works without it |

The Xaman developer app must be allowed to issue user tokens, or sign-in cannot seal a session.

Do not put these in a committed `.env`. The host injects them.
