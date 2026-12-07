import { dropsToXrpString } from "./decimal.ts";

/** Trades under 5 XRP pay nothing. At 5 XRP and above, 0.18% capped at 4 XRP. */
export const FEE_THRESHOLD_DROPS = 5_000_000n;
export const FEE_CAP_DROPS = 4_000_000n;

export function deskFeeDrops(notionalDrops: bigint): bigint {
  if (notionalDrops < FEE_THRESHOLD_DROPS) return 0n;
  const raw = (notionalDrops * 18n) / 10_000n;
  return raw > FEE_CAP_DROPS ? FEE_CAP_DROPS : raw;
}

export function deskFeeXrp(notionalDrops: bigint): string {
  return dropsToXrpString(deskFeeDrops(notionalDrops));
}
