const SUB = "₀₁₂₃₄₅₆₇₈₉";

function sub(n: number) {
  return String(n)
    .split("")
    .map((d) => SUB[Number(d)] ?? d)
    .join("");
}

export function formatUsd(n: number) {
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const v = Math.abs(n);
  if (v >= 1_000_000_000) return `${sign}$${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${sign}$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 10_000) return `${sign}$${(v / 1_000).toFixed(1)}K`;
  if (v >= 1_000) return `${sign}$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (v >= 1) return `${sign}$${v.toFixed(2)}`;
  if (v >= 0.01) return `${sign}$${v.toFixed(4)}`;
  return sign + tinyUsd(v);
}

export function formatCompactUsd(n: number) {
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const v = Math.abs(n);
  if (v >= 1_000_000_000) return `${sign}$${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${sign}$${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 1_000) return `${sign}$${(v / 1_000).toFixed(v >= 10_000 ? 1 : 2)}K`;
  if (v >= 1) return `${sign}$${v.toFixed(0)}`;
  return formatUsd(n);
}

function tinyUsd(v: number) {
  const s = v.toFixed(12);
  const m = /^0\.(0+)(\d+)/.exec(s);
  if (!m) return `$${v.toPrecision(2)}`;
  const zeros = m[1].length;
  const digits = m[2].slice(0, 4).replace(/0+$/, "") || "0";
  if (zeros < 2) return `$${v.toFixed(zeros + 4)}`;
  return `$0.0${sub(zeros)}${digits}`;
}

export function formatPx(n: number) {
  if (!Number.isFinite(n)) return "—";
  const v = Math.abs(n);
  if (v >= 100) return v.toFixed(2);
  if (v >= 1) return v.toFixed(4);
  if (v >= 0.01) return v.toFixed(5);
  const s = v.toFixed(12);
  const m = /^0\.(0+)(\d+)/.exec(s);
  if (!m) return v.toPrecision(3);
  const zeros = m[1].length;
  const digits = m[2].slice(0, 4).replace(/0+$/, "") || "0";
  if (zeros < 2) return v.toFixed(zeros + 4);
  return `0.0${sub(zeros)}${digits}`;
}

export function formatXrp(n: number, digits = 2) {
  if (!Number.isFinite(n)) return "—";
  const sign = n < 0 ? "−" : "";
  const v = Math.abs(n);
  if (v >= 1000) return sign + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v >= 1) return sign + v.toFixed(digits);
  const cut = v.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
  return sign + cut;
}

export function formatAmt(n: number) {
  if (!Number.isFinite(n)) return "—";
  const v = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  if (v >= 1_000_000_000) return `${sign}${(v / 1_000_000_000).toFixed(2)}B`;
  if (v >= 1_000_000) return `${sign}${(v / 1_000_000).toFixed(2)}M`;
  if (v >= 10_000) return `${sign}${(v / 1_000).toFixed(2)}K`;
  if (v >= 1) return sign + v.toLocaleString("en-US", { maximumFractionDigits: v >= 100 ? 2 : 4 });
  return sign + v.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
}

export function formatPct(n: number) {
  if (!Number.isFinite(n)) return "—";
  const sign = n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(2)}%`;
}

export function pctClass(n: number) {
  if (n > 0.004) return "text-up";
  if (n < -0.004) return "text-down";
  return "text-mist";
}

export function shortAddr(a: string) {
  if (a.length < 10) return a;
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

export function ageLabel(hours: number) {
  if (!(hours >= 0)) return "—";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${Math.max(1, Math.round(hours))}h`;
  const days = hours / 24;
  if (days < 60) return `${Math.max(1, Math.round(days))}d`;
  if (days < 365) return `${Math.max(1, Math.round(days / 30))}mo`;
  const years = days / 365;
  return years < 10 ? `${years.toFixed(1)}y` : `${Math.round(years)}y`;
}

export function tokenAge(token: { born?: number; ageHours: number }) {
  if (token.born && Date.now() - token.born < 60_000) return "now";
  const hours = token.born ? Math.max(0, (Date.now() - token.born) / 3_600_000) : token.ageHours;
  if (!(hours >= 0) || hours >= 24 * 390) return "";
  return ageLabel(hours);
}

export function agoLabel(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)}d`;
}
