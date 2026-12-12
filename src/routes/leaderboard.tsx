import { createFileRoute } from "@tanstack/react-router";
import { RanksPage } from "@/components/dex/ranks";

export const Route = createFileRoute("/leaderboard")({
  component: RanksPage,
});
