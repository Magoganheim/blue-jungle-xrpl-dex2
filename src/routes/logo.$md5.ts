import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/logo/$md5")({
  server: {
    handlers: {
      GET: async ({ params, request }) => {
        const { tokenLogoResponse } = await import("@/lib/jungle/logo.server.ts");
        const url = new URL(request.url);
        return tokenLogoResponse({
          md5: params.md5,
          ticker: url.searchParams.get("t") ?? "",
          issuer: url.searchParams.get("issuer") ?? "",
          currency: url.searchParams.get("currency") ?? "",
        });
      },
    },
  },
});
