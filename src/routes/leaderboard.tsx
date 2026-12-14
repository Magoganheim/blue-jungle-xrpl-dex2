import { Link, createFileRoute } from "@tanstack/react-router";
import { DeskShell } from "@/components/jungle/shell";

export const Route = createFileRoute("/leaderboard")({
  component: Ranks,
});

function Ranks() {
  return (
    <DeskShell>
      <div className="mx-auto max-w-3xl px-3 py-5 sm:px-4">
        <p className="text-xs font-semibold tracking-brand text-azure">LEADERBOARD</p>
        <h1 className="mt-1 text-2xl font-semibold">Top traders · 7D</h1>
        <p className="mt-1 text-sm text-mist">Ranked by marked P&L. Follow a desk and their posts stay one tap away.</p>
        <p className="mt-3 bg-ice px-4 py-3 text-sm text-ink">Ranks appear with the first member swap. Yours shows up after a fill.</p>
        <p className="mt-4 text-sm text-mist">
          <Link to="/" className="font-semibold text-azure">
            Back to the board
          </Link>
        </p>
      </div>
    </DeskShell>
  );
}
