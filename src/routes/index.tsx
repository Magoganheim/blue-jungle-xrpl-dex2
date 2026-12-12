import { createFileRoute } from "@tanstack/react-router";
import { Markets } from "@/components/dex/markets";

export const Route = createFileRoute("/")({
  component: Markets,
});
