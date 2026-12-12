import { createFileRoute } from "@tanstack/react-router";
import { WhitepaperPage } from "@/components/dex/whitepaper";

export const Route = createFileRoute("/whitepaper")({
  component: WhitepaperPage,
});
