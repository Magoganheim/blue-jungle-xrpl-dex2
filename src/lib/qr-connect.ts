import { createServerFn } from "@tanstack/react-start";

export const openXamanConnect = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { openConnect } = await import("@/lib/xaman-session.server");
    return openConnect();
  });

export const pollXamanConnect = createServerFn({ method: "POST" })
  .validator((input: { uuid?: string; mode?: string }) => {
    const uuid = (input?.uuid ?? "").trim();
    const mode = input?.mode === "own" ? "own" : "shared";
    if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw new Error("Bad sign-in.");
    return { uuid, mode: mode as "own" | "shared" };
  })
  .handler(async ({ data }) => {
    const { pollConnect } = await import("@/lib/xaman-session.server");
    return pollConnect(data.uuid, data.mode);
  });

export const pushXamanTx = createServerFn({ method: "POST" })
  .validator((input: { txJson?: string }) => {
    const txJson = (input?.txJson ?? "").trim();
    if (!txJson || txJson.length > 8000) throw new Error("Bad transaction.");
    return { txJson };
  })
  .handler(async ({ data }) => {
    const { pushTx } = await import("@/lib/xaman-session.server");
    return pushTx(data.txJson);
  });

export const xamanTxDone = createServerFn({ method: "POST" })
  .validator((input: { uuid?: string }) => {
    const uuid = (input?.uuid ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw new Error("Bad sign request.");
    return { uuid };
  })
  .handler(async ({ data }) => {
    const { txDone } = await import("@/lib/xaman-session.server");
    return txDone(data.uuid);
  });

export const closeXamanSession = createServerFn({ method: "POST" })
  .validator(() => ({}))
  .handler(async () => {
    const { clearXamanCookies } = await import("@/lib/xaman-session.server");
    clearXamanCookies();
    return { ok: true as const };
  });
