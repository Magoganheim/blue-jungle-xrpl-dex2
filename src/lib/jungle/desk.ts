import { createServerFn } from "@tanstack/react-start";
import { DeskError } from "./messages.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { marketsInput, searchInput, tokenInput, tradeInput, uuidInput } from "./schemas.ts";

const quoteLimit = createRateLimiter(60, 60_000);

function parse<T>(schema: { safeParse: (input: unknown) => { success: true; data: T } | { success: false } }, input: unknown): T {
  const parsed = schema.safeParse(input ?? {});
  if (!parsed.success) throw new DeskError();
  return parsed.data;
}

async function callerIp(): Promise<string> {
  const { getRequestHeaders } = await import("@tanstack/react-start/server");
  const { clientIpFromHeaders } = await import("./rate-limit.ts");
  return clientIpFromHeaders(getRequestHeaders());
}

function rethrow(error: unknown): never {
  if (error instanceof DeskError) throw error;
  console.error("desk");
  throw new DeskError();
}

export const getMarkets = createServerFn({ method: "GET" })
  .validator((input: unknown) => parse(marketsInput, input))
  .handler(async ({ data }) => {
    try {
      const { loadMarkets } = await import("./markets.server.ts");
      return await loadMarkets(data);
    } catch (error) {
      rethrow(error);
    }
  });

export const searchMarkets = createServerFn({ method: "GET" })
  .validator((input: unknown) => parse(searchInput, input))
  .handler(async ({ data }) => {
    try {
      const { searchTokenMarkets } = await import("./markets.server.ts");
      return await searchTokenMarkets(data.q);
    } catch (error) {
      rethrow(error);
    }
  });

export const getToken = createServerFn({ method: "GET" })
  .validator((input: unknown) => parse(tokenInput, input))
  .handler(async ({ data }) => {
    try {
      const { loadToken } = await import("./markets.server.ts");
      return await loadToken(data.md5);
    } catch (error) {
      rethrow(error);
    }
  });

export const getDeskConfig = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const { readDeskConfig } = await import("./trade.server.ts");
    return readDeskConfig();
  } catch (error) {
    rethrow(error);
  }
});

export const quoteDesk = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(tradeInput, input))
  .handler(async ({ data }) => {
    try {
      const { previewTrade } = await import("./trade.server.ts");
      if (!quoteLimit(await callerIp())) throw new DeskError();
      return await previewTrade(data);
    } catch (error) {
      rethrow(error);
    }
  });

export const prepareTrade = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(tradeInput, input))
  .handler(async ({ data }) => {
    try {
      const { buildTrade } = await import("./trade.server.ts");
      if (!data.account) throw new DeskError();
      return await buildTrade(data, data.account);
    } catch (error) {
      rethrow(error);
    }
  });

export const beginXamanConnect = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const { beginXamanConnect: start } = await import("./xaman.server.ts");
    return await start(await callerIp());
  } catch (error) {
    rethrow(error);
  }
});

export const pollXamanConnect = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(uuidInput, input))
  .handler(async ({ data }) => {
    try {
      const { pollXamanConnect: poll } = await import("./xaman.server.ts");
      return await poll(data.uuid, await callerIp());
    } catch (error) {
      rethrow(error);
    }
  });

export const beginXamanSign = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(tradeInput, input))
  .handler(async ({ data }) => {
    try {
      const { beginXamanSign: start } = await import("./xaman.server.ts");
      return await start(data, await callerIp());
    } catch (error) {
      rethrow(error);
    }
  });

export const pollXamanSign = createServerFn({ method: "POST" })
  .validator((input: unknown) => parse(uuidInput, input))
  .handler(async ({ data }) => {
    try {
      const { pollXamanSign: poll } = await import("./xaman.server.ts");
      return await poll(data.uuid, await callerIp());
    } catch (error) {
      rethrow(error);
    }
  });

export const disconnectXaman = createServerFn({ method: "POST" }).handler(async () => {
  try {
    const { clearXamanCookie } = await import("./xaman.server.ts");
    clearXamanCookie();
    return { ok: true };
  } catch (error) {
    rethrow(error);
  }
});
