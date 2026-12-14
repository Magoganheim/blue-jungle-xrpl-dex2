import { Link } from "@tanstack/react-router";
import { Pct } from "@/components/dex/bits";
import { Button } from "@/components/ui/button";
import { useDesk, START_XRP } from "@/lib/desk";
import { formatCompactUsd } from "@/lib/format";
import { TRADERS, useMarket } from "@/lib/market";

export function RanksPage() {
  const follows = useDesk((s) => s.follows);
  const toggle = useDesk((s) => s.toggleFollow);
  const wallet = useDesk((s) => s.wallet);
  const linked = useDesk((s) => s.linked);
  const holdings = useDesk((s) => s.holdings);
  const fills = useDesk((s) => s.fills);
  const snap = useMarket();

  let you: { pnl: number; volume: number } | null = null;
  if (wallet && !linked && fills.length) {
    let tokenXrp = 0;
    for (const [symbol, h] of Object.entries(holdings)) {
      const q = snap.quotes[symbol];
      if (!q || h.amount <= 0) continue;
      tokenXrp += h.amount * (q.priceUsd / snap.xrpUsd);
    }
    const equity = wallet.xrp + wallet.reserve + tokenXrp;
    const volume = fills.reduce((s, f) => s + f.xrpAmount * snap.xrpUsd, 0);
    you = { pnl: ((equity - START_XRP) / START_XRP) * 100, volume };
  }

  const rows = [
    ...TRADERS.map((t) => ({ ...t, you: false })),
    ...(you
      ? [
          {
            handle: "you",
            name: "You",
            pnl7d: you.pnl,
            volumeUsd: you.volume,
            winRate: 0,
            followers: 0,
            bio: "",
            you: true,
          },
        ]
      : []),
  ].sort((a, b) => b.pnl7d - a.pnl7d);

  return (
    <div className="mx-auto max-w-3xl px-3 py-5 sm:px-4">
      <p className="text-xs font-semibold tracking-brand text-azure">LEADERBOARD</p>
      <h1 className="mt-1 text-2xl font-semibold">Top traders · 7D</h1>
      <p className="mt-1 text-sm text-mist">Ranked by marked P&L. Follow a desk and their posts stay one tap away.</p>
      {!you && (
        <p className="mt-3 bg-ice px-4 py-3 text-sm text-ink">Ranks appear with the first member swap. Yours shows up after a fill.</p>
      )}
      <ol className="mt-4 overflow-hidden rounded-2xl border border-line bg-paper">
        {rows.map((t, i) => (
          <li key={t.handle} className={t.you ? "bg-ice" : "border-b border-line last:border-b-0"}>
            <div className="flex items-center gap-3 px-3 py-3">
              <span className="num w-6 text-sm text-faint">{i + 1}</span>
              {t.you ? (
                <span className="grid size-10 place-items-center border border-line bg-azure text-sm font-semibold text-canvas">Y</span>
              ) : (
                <Link to="/u/$handle" params={{ handle: t.handle }} className="grid size-10 place-items-center border border-line bg-ice text-sm font-semibold text-ink">
                  {t.name.slice(0, 1)}
                </Link>
              )}
              <div className="min-w-0 flex-1">
                {t.you ? (
                  <p className="font-semibold">You</p>
                ) : (
                  <Link to="/u/$handle" params={{ handle: t.handle }} className="font-semibold hover:text-azure">
                    {t.name}
                    <span className="ml-2 text-sm font-normal text-mist">@{t.handle}</span>
                  </Link>
                )}
                <p className="num text-xs text-mist">{formatCompactUsd(t.volumeUsd)} vol</p>
              </div>
              <Pct n={t.pnl7d} className="text-sm font-semibold" />
              {!t.you && (
                <Button size="sm" variant={follows.includes(t.handle) ? "outline" : "soft"} onClick={() => toggle(t.handle)}>
                  {follows.includes(t.handle) ? "Following" : "Follow"}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
