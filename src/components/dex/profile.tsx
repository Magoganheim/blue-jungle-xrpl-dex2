import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { Pct } from "@/components/dex/bits";
import { FeedList, postsFor } from "@/components/dex/feed";
import { Button } from "@/components/ui/button";
import { useDesk } from "@/lib/desk";
import { formatCompactUsd } from "@/lib/format";
import { traderByHandle } from "@/lib/market";

export function ProfilePage({ handle }: { handle: string }) {
  const trader = traderByHandle(handle);
  const following = useDesk((s) => s.follows.includes(handle.toLowerCase()));
  const toggle = useDesk((s) => s.toggleFollow);
  if (!trader) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-lg font-semibold">No member matches @{handle}</p>
        <Link to="/leaderboard" className="mt-3 inline-block text-sm font-semibold text-azure">
          Back to ranks
        </Link>
      </div>
    );
  }
  const posts = postsFor({ handle: trader.handle });
  return (
    <div className="mx-auto max-w-2xl px-3 py-4 sm:px-4">
      <Link to="/leaderboard" className="inline-flex h-9 items-center gap-1 text-sm font-semibold text-mist hover:text-ink">
        <ArrowLeft className="size-4" /> Ranks
      </Link>
      <div className="mt-3 flex items-start gap-3">
        <span className="grid size-14 place-items-center border border-line bg-ice text-lg font-semibold text-ink">{trader.name.slice(0, 1)}</span>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">{trader.name}</h1>
          <p className="text-sm text-mist">@{trader.handle}</p>
          <p className="mt-2 text-sm leading-relaxed">{trader.bio}</p>
        </div>
        <Button size="sm" variant={following ? "outline" : "primary"} onClick={() => toggle(trader.handle)}>
          {following ? "Following" : "Follow"}
        </Button>
      </div>
      <dl className="mt-4 grid grid-cols-3 gap-2">
        <div className="rounded-2xl border border-line bg-paper px-3 py-3">
          <dt className="text-2xs text-mist">PnL · 7 days</dt>
          <dd className="mt-1">
            <Pct n={trader.pnl7d} className="font-semibold" />
          </dd>
        </div>
        <div className="rounded-2xl border border-line bg-paper px-3 py-3">
          <dt className="text-2xs text-mist">Volume</dt>
          <dd className="num mt-1 font-semibold">{formatCompactUsd(trader.volumeUsd)}</dd>
        </div>
        <div className="rounded-2xl border border-line bg-paper px-3 py-3">
          <dt className="text-2xs text-mist">Hit rate</dt>
          <dd className="num mt-1 font-semibold">{trader.winRate}%</dd>
        </div>
      </dl>
      <section className="mt-4 rounded-2xl border border-line bg-paper px-4">
        <h2 className="border-b border-line py-3 text-sm font-semibold">Posts</h2>
        <FeedList posts={posts} empty="Nothing posted this week." />
      </section>
    </div>
  );
}
