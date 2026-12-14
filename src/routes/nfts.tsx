import { createFileRoute } from "@tanstack/react-router";
import { NftPage } from "@/components/dex/nfts";

export const Route = createFileRoute("/nfts")({
  component: NftPage,
});
