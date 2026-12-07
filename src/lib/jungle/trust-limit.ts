import { decimalToScaled } from "./decimal.ts";
import { DESK_MESSAGES, DeskError } from "./messages.ts";

/** One billion tokens, or ten times the buy, and never above one trillion. */
export const TRUST_LIMIT_FLOOR = 1_000_000_000n;
export const TRUST_LIMIT_CAP = 1_000_000_000_000n;

export function saneTrustLimit(tokenAmount: string): string {
  let whole: bigint;
  try {
    whole = decimalToScaled(tokenAmount, 0);
  } catch {
    throw new DeskError(DESK_MESSAGES.amount);
  }
  if (whole < 0n) throw new DeskError(DESK_MESSAGES.amount);
  const tenTimes = whole * 10n;
  let limit = tenTimes > TRUST_LIMIT_FLOOR ? tenTimes : TRUST_LIMIT_FLOOR;
  if (limit > TRUST_LIMIT_CAP) limit = TRUST_LIMIT_CAP;
  const text = limit.toString();
  if (text === "1000000000000000" || text.length >= 16) {
    throw new DeskError(DESK_MESSAGES.amount);
  }
  return text;
}
