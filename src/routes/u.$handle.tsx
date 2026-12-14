import { Link, createFileRoute } from "@tanstack/react-router";
import { DeskShell } from "@/components/jungle/shell";

export const Route = createFileRoute("/u/$handle")({
  component: Member,
});

function Member() {
  const { handle } = Route.useParams();
  return (
    <DeskShell>
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <p className="text-lg font-semibold">No member matches @{handle}</p>
        <Link to="/leaderboard" className="mt-3 inline-block text-sm font-semibold text-azure">
          Back to ranks
        </Link>
      </div>
    </DeskShell>
  );
}
