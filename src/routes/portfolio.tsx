import { createFileRoute } from "@tanstack/react-router";
import { PortfolioPage } from "@/components/dex/portfolio-page";

export const Route = createFileRoute("/portfolio")({
  component: PortfolioPage,
});
