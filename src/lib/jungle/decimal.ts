import { DESK_MESSAGES, DeskError } from "./messages.ts";

const DECIMAL = /^(?:0|[1-9]\d{0,24})(?:\.\d{1,24})?$/;

export function parseDecimal(value: string): { digits: bigint; scale: number } {
  const trimmed = value.trim();
  if (!DECIMAL.test(trimmed)) throw new DeskError(DESK_MESSAGES.amount);
  const [whole, frac = ""] = trimmed.split(".");
  return { digits: BigInt(whole + (frac || "")), scale: frac.length };
}

export function formatDecimal(digits: bigint, scale: number): string {
  if (digits === 0n) return "0";
  const neg = digits < 0n;
  let d = neg ? -digits : digits;
  let s = scale;
  while (s > 0 && d % 10n === 0n) {
    d /= 10n;
    s -= 1;
  }
  const sign = neg ? "-" : "";
  if (s <= 0) return sign + d.toString() + "0".repeat(-s);
  const text = d.toString().padStart(s + 1, "0");
  const cut = text.length - s;
  return sign + text.slice(0, cut) + "." + text.slice(cut);
}

export function assertPositiveDecimal(value: string): string {
  const parsed = parseDecimal(value);
  if (parsed.digits <= 0n) throw new DeskError(DESK_MESSAGES.amount);
  return formatDecimal(parsed.digits, parsed.scale);
}

/** XRPL prices can be tiny. Never pass Number#toString through the parser — it emits exponents. */
export function numberToDecimal(value: number): string {
  if (!Number.isFinite(value) || value <= 0) throw new DeskError(DESK_MESSAGES.amount);
  const fixed = value.toFixed(12).replace(/0+$/, "").replace(/\.$/, "");
  return assertPositiveDecimal(fixed);
}

/** Half-up scale conversion. Result is an integer equal to value * 10^scale. */
export function decimalToScaled(value: string, scale: number): bigint {
  const parsed = parseDecimal(value);
  if (parsed.scale <= scale) {
    return parsed.digits * 10n ** BigInt(scale - parsed.scale);
  }
  const div = 10n ** BigInt(parsed.scale - scale);
  const q = parsed.digits / div;
  const r = parsed.digits % div;
  return r * 2n >= div ? q + 1n : q;
}

const MAX_DROPS = 100_000_000n * 1_000_000n;

export function xrpToDrops(xrp: string): bigint {
  const drops = decimalToScaled(xrp, 6);
  if (drops <= 0n || drops > MAX_DROPS) throw new DeskError(DESK_MESSAGES.amount);
  return drops;
}

export function dropsToXrpString(drops: bigint): string {
  return formatDecimal(drops, 6);
}

export function limitSignificant(value: string, sig = 15): string {
  const parsed = parseDecimal(value);
  if (parsed.digits === 0n) return "0";
  const text = parsed.digits.toString();
  if (text.length <= sig) return formatDecimal(parsed.digits, parsed.scale);
  let rounded = BigInt(text.slice(0, sig));
  let dropped = text.length - sig;
  if (text.charCodeAt(sig) >= 53) rounded += 1n;
  if (rounded.toString().length > sig) {
    rounded /= 10n;
    dropped += 1;
  }
  return formatDecimal(rounded, parsed.scale - dropped);
}

export function assertIouValue(value: string): string {
  const formatted = limitSignificant(assertPositiveDecimal(value));
  const [whole, frac = ""] = formatted.split(".");
  if ((whole?.replace("-", "").length ?? 0) > 17 || frac.length > 15) {
    throw new DeskError(DESK_MESSAGES.amount);
  }
  return formatted;
}

function roundDiv(numerator: bigint, denominator: bigint): bigint {
  const q = numerator / denominator;
  const r = numerator % denominator;
  return r * 2n >= denominator ? q + 1n : q;
}

export function mulDecimal(a: string, b: string): string {
  const product = decimalToScaled(a, 18) * decimalToScaled(b, 18);
  const scaled = roundDiv(product, 10n ** 18n);
  if (scaled <= 0n) throw new DeskError(DESK_MESSAGES.amount);
  return limitSignificant(formatDecimal(scaled, 18));
}

export function divDecimal(a: string, b: string): string {
  const right = decimalToScaled(b, 18);
  if (right <= 0n) throw new DeskError(DESK_MESSAGES.amount);
  const scaled = roundDiv(decimalToScaled(a, 18) * 10n ** 18n, right);
  if (scaled <= 0n) throw new DeskError(DESK_MESSAGES.amount);
  return limitSignificant(formatDecimal(scaled, 18));
}

export function adjustBps(value: string, numerator: bigint, denominator: bigint): string {
  const next = (decimalToScaled(value, 18) * numerator) / denominator;
  if (next <= 0n) throw new DeskError(DESK_MESSAGES.amount);
  return limitSignificant(formatDecimal(next, 18));
}
