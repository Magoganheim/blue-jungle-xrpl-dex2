import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/logo/$md5")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { tokenLogoResponse } = await import("@/lib/jungle/logo.server.ts");
        const ticker = new URL(request.url).searchParams.get("t") ?? "";
        return tokenLogoResponse(params.md5, ticker);
      },
    },
  },
});
