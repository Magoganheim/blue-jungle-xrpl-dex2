export function formatXrp(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "−" : "";
  if (abs === 0) return "0";
  if (abs >= 1_000_000_000) return `${sign}${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${sign}${(abs / 1_000).toFixed(2)}K`;
  if (abs >= 1) return `${sign}${abs.toLocaleString("en-US", { maximumFractionDigits: 4 })}`;
  if (abs >= 0.0001) return `${sign}${abs.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")}`;
  return `${sign}${abs.toExponential(2)}`;
}

export function formatPct(value: number): string {
  if (!Number.isFinite(value)) return "—";
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  return `${sign}${Math.abs(value).toFixed(2)}%`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pair(primary: string, secondary: string | null): string {
  return secondary ? `${primary} ${secondary}` : primary;
}

/**
 * Two-unit age from an absolute launch timestamp. `now` is the clock at render
 * time so a cached payload does not freeze the age.
 */
export function formatAge(issuedAt: number | null, now = Date.now()): string {
  if (issuedAt == null || !Number.isFinite(issuedAt) || !Number.isFinite(now)) return "—";
  const elapsed = now - issuedAt;
  if (elapsed < 60_000) return "<1m";

  const start = new Date(issuedAt);
  const end = new Date(now);
  let years = end.getUTCFullYear() - start.getUTCFullYear();
  let months = end.getUTCMonth() - start.getUTCMonth();
  let days = end.getUTCDate() - start.getUTCDate();
  let hours = end.getUTCHours() - start.getUTCHours();
  let minutes = end.getUTCMinutes() - start.getUTCMinutes();

  if (minutes < 0) {
    hours -= 1;
    minutes += 60;
  }
  if (hours < 0) {
    days -= 1;
    hours += 24;
  }
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  if (years > 0) return pair(`${years}y`, months > 0 ? `${months}mo` : null);
  if (months > 0) return pair(`${months}mo`, days > 0 ? `${days}d` : null);
  if (days > 0) return pair(`${days}d`, hours > 0 ? `${hours}h` : null);
  if (hours > 0) return pair(`${hours}h`, minutes > 0 ? `${minutes}m` : null);
  return `${Math.max(minutes, 1)}m`;
}

/** Hover and token-page label for xrpl.to `dateon`. */
export function formatLaunchDate(issuedAt: number | null): string | null {
  if (issuedAt == null || !Number.isFinite(issuedAt)) return null;
  const date = new Date(issuedAt);
  if (Number.isNaN(date.getTime())) return null;
  return `Launched ${MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

export function changeTone(value: number): string {
  if (value > 0) return "text-leaf";
  if (value < 0) return "text-clay";
  return "text-muted";
}
