import { Link } from "@tanstack/react-router";
import { TokenMark } from "@/components/dex/bits";
import { useDesk } from "@/lib/desk";
import { formatAmt, formatUsd, formatXrp, shortAddr } from "@/lib/format";
import { currencyLabel, type WalletLine } from "@/lib/ledger";
import { allTokens, useMarket } from "@/lib/market";
import { useWalletAssets } from "@/lib/wallet-assets";

export function WalletAssetList({ onNavigate }: { onNavigate?: () => void }) {
  const assets = useWalletAssets();
  const blur = useDesk((s) => s.blur);
  const snap = useMarket();
  if (!assets.address) return <p className="text-sm text-mist">Connect a wallet to see what it holds.</p>;
  if (assets.loading && assets.at === 0) return <p className="text-sm text-mist">Reading the wallet…</p>;

  const rows = assets.lines
    .map((line) => decorate(line, snap.quotes, snap.xrpUsd))
    .sort((a, b) => Number(b.listed) - Number(a.listed) || b.valueUsd - a.valueUsd);
  const tokenUsd = rows.reduce((sum, row) => sum + row.valueUsd, 0);
  const tokenXrp = rows.reduce((sum, row) => sum + row.valueXrp, 0);

  return (
    <div>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <Cell label="Spendable" value={blur ? "••••" : `${formatXrp(assets.xrp, 4)} XRP`} />
        <Cell label="Reserved" value={blur ? "••••" : `${formatXrp(assets.reserve, 2)} XRP`} />
        <Cell label="Total" value={blur ? "••••" : `${formatXrp(assets.total, 4)} XRP`} />
      </div>
      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-mist">No project tokens in this wallet yet. A buy opens the trust line.</p>
      ) : (
        <>
          <p className="mt-3 text-sm">
            <span className="text-mist">Tokens </span>
            <span className="num font-semibold">{blur ? "••••" : formatUsd(tokenUsd)}</span>
            <span className="num text-mist"> · {blur ? "••••" : `${formatXrp(tokenXrp, 4)} XRP`}</span>
          </p>
          <ul className="mt-1 divide-y divide-line border-t border-line">
            {rows.map((row) => {
              const body = (
                <>
                  <TokenMark symbol={row.symbol} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-semibold">{row.symbol}</span>
                      {row.listed ? <span className="text-2xs font-medium tracking-brand text-azure">HELD</span> : null}
                    </span>
                    <span className="num block truncate text-xs text-mist">
                      {blur ? "••••" : formatAmt(row.balance)}
                      <span className="text-faint"> · {shortAddr(row.issuer)}</span>
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num block text-sm font-semibold">{blur ? "••••" : row.valueUsd > 0 ? formatUsd(row.valueUsd) : "—"}</span>
                    <span className="num block text-xs text-mist">{blur ? "••••" : row.valueXrp > 0 ? `${formatXrp(row.valueXrp, 4)} XRP` : "—"}</span>
                  </span>
                </>
              );
            return (
              <li key={`${row.currency}:${row.issuer}`}>
                {row.symbolPath ? (
                  <Link to="/token/$symbol" params={{ symbol: row.symbolPath }} onClick={onNavigate} className="flex items-center gap-3 py-3">
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 py-3">{body}</div>
                )}
              </li>
            );
          })}
          </ul>
        </>
      )}
    </div>
  );
}

function decorate(line: WalletLine, quotes: Record<string, { priceUsd: number }>, xrpUsd: number) {
  const known = allTokens().find((token) => token.currency?.toUpperCase() === line.currency && token.issuer === line.issuer);
  const quoted = known ? (quotes[known.symbol]?.priceUsd ?? 0) : 0;
  const priceUsd = quoted > 0 ? quoted : (known?.priceUsd ?? 0);
  const valueUsd = priceUsd > 0 ? line.balance * priceUsd : 0;
  const valueXrp = valueUsd > 0 && xrpUsd > 0 ? valueUsd / xrpUsd : 0;
  return {
    currency: line.currency,
    issuer: line.issuer,
    balance: line.balance,
    symbol: known?.symbol ?? currencyLabel(line.currency),
    symbolPath: known?.symbol,
    listed: Boolean(known),
    valueUsd,
    valueXrp,
  };
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-line bg-canvas px-2 py-2">
      <p className="text-2xs text-faint">{label}</p>
      <p className="num mt-0.5 text-xs font-semibold">{value}</p>
    </div>
  );
}
