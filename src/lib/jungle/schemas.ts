import { z } from "zod";
import { FILTERS } from "./types.ts";

export const marketsInput = z.object({
  filter: z.enum(FILTERS).default("all"),
  offset: z.number().int().min(0).max(200).default(0),
});

export const searchInput = z.object({
  q: z.string().trim().min(2).max(80),
});

export const tokenInput = z.object({
  md5: z.string().regex(/^[a-f0-9]{32}$/i),
});

export const tradeInput = z
  .object({
    md5: z.string().regex(/^[a-f0-9]{32}$/i),
    side: z.enum(["buy", "sell"]),
    amountMode: z.enum(["token", "xrp"]),
    amount: z.string().trim().min(1).max(40),
    orderType: z.enum(["market", "limit"]),
    limitPriceXrp: z.string().trim().max(40).optional(),
    slippageBps: z.number().int().min(100).max(500).optional(),
    step: z.enum(["fee", "trust", "offer"]).optional(),
    account: z.string().trim().max(48).optional(),
  })
  .strip();

export const uuidInput = z.object({
  uuid: z.string().uuid(),
});

export type TradeInput = z.infer<typeof tradeInput>;
