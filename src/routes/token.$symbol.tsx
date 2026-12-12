import { createFileRoute } from "@tanstack/react-router";
import { TokenPage } from "@/components/dex/token-page";

export const Route = createFileRoute("/token/$symbol")({
  component: TokenRoute,
});

function TokenRoute() {
  const { symbol } = Route.useParams();
  return <TokenPage symbol={symbol} />;
}
