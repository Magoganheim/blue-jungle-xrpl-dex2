import { Link } from "@tanstack/react-router";
import { Pct, TokenMark, Usd } from "@/components/dex/bits";
import { WalletAssetList } from "@/components/dex/wallet-assets";
import { Button } from "@/components/ui/button";
import { useDesk } from "@/lib/desk";
import { formatAmt, formatPx, formatUsd, formatXrp, pctClass, shortAddr } from "@/lib/format";
import { allTokens, useMarket } from "@/lib/market";
import { pnlByToken, sumPnl } from "@/lib/pnl";
import { useWalletAssets } from "@/lib/wallet-assets";
import { cn } from "@/lib/cn";

export function PortfolioPage() {
  const hydrated = useDesk((s) => s.hydrated);
  const wallet = useDesk((s) => s.wallet);
  const linked = useDesk((s) => s.linked);
  const holdings = useDesk((s) => s.holdings);
  const orders = useDesk((s) => s.orders);
  const fills = useDesk((s) => s.fills);
  const cancel = useDesk((s) => s.cancel);
  const setSignIn = useDesk((s) => s.setSignIn);
  const snap = useMarket();
  const assets = useWalletAssets();

  if (!hydrated) return <div className="mx-auto max-w-3xl px-4 py-10 text-sm text-mist">Loading wallet…</div>;
  if (!wallet) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Sign in to get a wallet</h1>
        <p className="mt-2 text-sm text-mist">Your XRP, trust lines and working orders show up here.</p>
        <Button className="mt-5" onClick={() => setSignIn(true)}>
          Sign in
        </Button>
      </div>
    );
  }

  const marks: Record<string, number> = {};
  for (const [symbol, q] of Object.entries(snap.quotes)) {
    marks[symbol] = snap.xrpUsd > 0 ? q.priceUsd / snap.xrpUsd : 0;
  }
  const pnlRows = pnlByToken(fills, marks);
  const overall = sumPnl(pnlRows);

  let tokenXrp = 0;
  const lines = Object.entries(holdings)
    .filter(([, h]) => h.amount > 1e-8)
    .map(([symbol, h]) => {
      const px = marks[symbol] ?? 0;
      const value = h.amount * px;
      tokenXrp += value;
      const row = pnlRows.find((r) => r.symbol === symbol);
      return { symbol, amount: h.amount, value, px, row };
    })
    .sort((a, b) => b.value - a.value);

  const live = Boolean(linked && assets.at > 0 && assets.address === linked.address);
  let liveTokenXrp = 0;
  if (live) {
    for (const line of assets.lines) {
      const known = allTokens().find((token) => token.currency?.toUpperCase() === line.currency && token.issuer === line.issuer);
      const usd = known ? (snap.quotes[known.symbol]?.priceUsd ?? 0) : 0;
      if (usd > 0 && snap.xrpUsd > 0) liveTokenXrp += line.balance * (usd / snap.xrpUsd);
    }
  }
  const equityXrp = live ? assets.total + liveTokenXrp : linked ? null : wallet.xrp + wallet.reserve + tokenXrp;
  const equityUsd = equityXrp == null ? null : equityXrp * snap.xrpUsd;
  const spendable = live ? assets.xrp : linked ? null : wallet.xrp;
  const reserved = live ? assets.reserve : linked ? null : wallet.reserve;

  return (
    <div className="mx-auto max-w-3xl px-3 py-5 sm:px-4">
      <p className="text-xs font-semibold tracking-brand text-azure">PORTFOLIO</p>
      <h1 className="mt-1 text-2xl font-semibold">Wallet value</h1>
      <p className="mt-2 text-3xl font-semibold tracking-tight">
        {equityUsd == null ? "…" : <Usd n={equityUsd} />}
      </p>
      <p className="mt-1 text-sm text-mist">
        <span className="num">{equityXrp == null ? "Reading the ledger…" : `${formatXrp(equityXrp, 2)} XRP`}</span>
      </p>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Tile label="Available" value={spendable == null ? "…" : `${formatXrp(spendable, 2)} XRP`} />
        <Tile label="Reserved" value={reserved == null ? "…" : `${formatXrp(reserved, 2)} XRP`} />
        <Tile label="Address" value={shortAddr(live ? assets.address : wallet.address)} />
      </div>

      {!linked ? (
      <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-paper">
        <div className="flex items-end justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold">PnL</h2>
            <p className="mt-0.5 text-2xs text-faint">After the desk fee. Open marks move with the book.</p>
          </div>
          {pnlRows.length > 0 ? (
            <p className={cn("num text-right text-lg font-semibold", pctClass(overall.totalXrp))}>
              {signedXrp(overall.totalXrp)} XRP
            </p>
          ) : null}
        </div>
        {pnlRows.length === 0 ? (
          <p className="px-4 py-8 text-sm text-mist">No fills yet. PnL starts with the first trade.</p>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-px border-b border-line bg-line">
              <Stat label="Overall" xrp={overall.totalXrp} usd={overall.totalXrp * snap.xrpUsd} pct={overall.pct} />
              <Stat label="Realized" xrp={overall.realizedXrp} usd={overall.realizedXrp * snap.xrpUsd} />
              <Stat label="Unrealized" xrp={overall.unrealizedXrp} usd={overall.unrealizedXrp * snap.xrpUsd} />
            </div>
            <ul className="divide-y divide-line">
              {pnlRows.map((r) => (
                <li key={r.symbol}>
                  <Link to="/token/$symbol" params={{ symbol: r.symbol }} className="flex items-center gap-3 px-4 py-3">
                    <TokenMark symbol={r.symbol} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold">{r.symbol}</span>
                      <span className="num block text-xs text-mist">
                        {r.amount > 1e-8 ? `${formatAmt(r.amount)} open` : "Closed"}
                        <span className="text-faint"> · </span>
                        {signedXrp(r.realizedXrp)} realized
                      </span>
                    </span>
                    <span className="text-right">
                      <span className={cn("num block text-sm font-semibold", pctClass(r.totalXrp))}>
                        {signedXrp(r.totalXrp)} XRP
                      </span>
                      <Pct n={r.pct} className="text-xs" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      ) : null}

      <section className="mt-6 overflow-hidden rounded-2xl border border-line bg-paper">
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">Wallet</h2>
          <p className="mt-0.5 text-2xs text-faint">XRP and project tokens held by the connected wallet. Balances refresh from the ledger.</p>
        </div>
        <div className="px-4 py-3">
          <WalletAssetList />
        </div>
      </section>

      {!linked ? (
      <section className="mt-4 overflow-hidden rounded-2xl border border-line bg-paper">
        <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Holdings</h2>
        {lines.length === 0 ? (
          <p className="px-4 py-8 text-sm text-mist">No tokens held. A buy sets the trust line for you.</p>
        ) : (
          <ul className="divide-y divide-line">
            {lines.map((l) => (
              <li key={l.symbol}>
                <Link to="/token/$symbol" params={{ symbol: l.symbol }} className="flex items-center gap-3 px-4 py-3">
                  <TokenMark symbol={l.symbol} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{l.symbol}</span>
                    <span className="num block text-xs text-mist">{formatAmt(l.amount)}</span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-sm font-semibold">{l.value > 0 ? formatUsd(l.value * snap.xrpUsd) : "—"}</span>
                    <span className="num block text-xs text-mist">{l.value > 0 ? `${formatXrp(l.value, 4)} XRP` : "—"}</span>
                    {l.row ? (
                      <span className={cn("num block text-xs", pctClass(l.row.unrealizedXrp))}>
                        {signedXrp(l.row.unrealizedXrp)} open
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      ) : null}

      <section className="mt-4 overflow-hidden rounded-2xl border border-line bg-paper">
        <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Open orders</h2>
        {orders.length === 0 ? (
          <p className="px-4 py-8 text-sm text-mist">No working orders. Limits rest here until they fill or you cancel.</p>
        ) : (
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="font-semibold capitalize text-azure">{o.side}</span>
                <Link to="/token/$symbol" params={{ symbol: o.symbol }} className="font-semibold hover:text-azure">
                  {o.symbol}
                </Link>
                <span className="num text-mist">
                  {formatAmt(o.tokenAmount)} @ {formatPx(o.limitXrp)}
                </span>
                <button type="button" onClick={() => cancel(o.id)} className="ml-auto text-xs font-semibold text-mist hover:text-ink">
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-4 overflow-hidden rounded-2xl border border-line bg-paper">
        <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Trades</h2>
        {fills.length === 0 ? (
          <p className="px-4 py-8 text-sm text-mist">No fills yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {fills.slice(0, 20).map((f) => (
              <li key={f.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                <span className="w-12 font-semibold capitalize">{f.side}</span>
                <span className="font-semibold">{f.symbol}</span>
                <span className="num text-mist">{formatAmt(f.tokenAmount)}</span>
                <span className="num ml-auto">{formatXrp(f.xrpAmount)} XRP</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="mt-4 text-xs text-faint">
        Stablecoin-style USDX is still marked. Cash on this desk is XRP.{" "}
        {allTokens().length} markets are quoted live in the browser.
      </p>
    </div>
  );
}

function signedXrp(n: number) {
  if (n > 0.0000005) return `+${formatXrp(n)}`;
  return formatXrp(n);
}

function Stat({ label, xrp, usd, pct }: { label: string; xrp: number; usd: number; pct?: number }) {
  return (
    <div className="bg-paper px-3 py-3">
      <p className="text-2xs text-mist">{label}</p>
      <p className={cn("num mt-1 text-sm font-semibold", pctClass(xrp))}>{signedXrp(xrp)} XRP</p>
      <p className="mt-0.5 text-2xs text-faint">
        <Usd n={usd} />
        {pct != null ? (
          <>
            {" "}
            <Pct n={pct} />
          </>
        ) : null}
      </p>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-line bg-paper px-3 py-3">
      <p className="text-2xs text-mist">{label}</p>
      <p className="num mt-1 text-sm font-semibold">{value}</p>
    </div>
  );
}
