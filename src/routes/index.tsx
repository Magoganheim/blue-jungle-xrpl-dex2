import { createFileRoute } from "@tanstack/react-router";
import { MarketBoard } from "@/components/jungle/market-board";
import { DeskShell } from "@/components/jungle/shell";
import { getMarkets } from "@/lib/jungle/desk";

export const Route = createFileRoute("/")({
  loader: () => getMarkets({ data: { filter: "trending", offset: 0 } }),
  component: Home,
});

function Home() {
  const initial = Route.useLoaderData();
  return (
    <DeskShell>
      <MarketBoard initial={initial} />
    </DeskShell>
  );
}
