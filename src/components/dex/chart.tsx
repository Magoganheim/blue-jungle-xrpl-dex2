import { useState } from "react";
import { formatUsd } from "@/lib/format";
import type { LiveCandle } from "@/lib/prints";

export function Sparkline({ prices }: { prices: number[] }) {
  if (prices.length < 2) return null;
  const w = 68;
  const h = 26;
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const span = max - min || Math.abs(max) * 0.02 || 1;
  const step = w / (prices.length - 1);
  const up = (prices[prices.length - 1] ?? 0) >= (prices[0] ?? 0);
  const d = prices
    .map((price, index) => {
      const x = index * step;
      const y = 2 + ((max - price) / span) * (h - 4);
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0" aria-hidden>
      <path d={d} fill="none" stroke={up ? "var(--color-up)" : "var(--color-down)"} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

export function CandleChart({ candles }: { candles: LiveCandle[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (candles.length === 0) return null;
  const w = 720;
  const h = 248;
  const padR = 100;
  const padT = 32;
  const padB = 18;
  const plotW = w - padR;
  const plotH = h - padT - padB;
  let max = Math.max(...candles.map((c) => c.h));
  let min = Math.min(...candles.map((c) => c.l));
  if (!(max > min)) {
    max += Math.abs(max) * 0.002 || 0.000001;
    min -= Math.abs(min) * 0.002 || 0.000001;
  }
  const span = max - min;
  const slot = plotW / candles.length;
  const y = (price: number) => padT + ((max - price) / span) * plotH;
  const focus = hover != null ? candles[hover] : candles[candles.length - 1];
  const ticks = [max, min + span * 0.5, min];
  return (
    <div className="relative">
      {focus && (
        <div className="pointer-events-none absolute left-1 top-0 z-10 flex flex-wrap gap-x-3 gap-y-0.5 text-2xs text-mist">
          <span className="num text-ink">{formatUsd(focus.c)}</span>
          <span>O {formatUsd(focus.o)}</span>
          <span className="text-up">H {formatUsd(focus.h)}</span>
          <span className="text-down">L {formatUsd(focus.l)}</span>
          <span>{stamp(focus.t)}</span>
        </div>
      )}
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-64 w-full"
        role="img"
        aria-label="Live price candles"
        onPointerLeave={() => setHover(null)}
        onPointerMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const x = ((event.clientX - rect.left) / rect.width) * w;
          const index = Math.min(candles.length - 1, Math.max(0, Math.floor(x / slot)));
          setHover(index);
        }}
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={0} x2={plotW} y1={y(tick)} y2={y(tick)} stroke="var(--color-line)" strokeWidth="1" />
            <text x={plotW + 8} y={y(tick) + 3} fill="var(--color-faint)" fontSize="11" fontFamily="IBM Plex Mono, ui-monospace">
              {formatUsd(tick)}
            </text>
          </g>
        ))}
        {candles.map((candle, index) => {
          const up = candle.c >= candle.o;
          const color = up ? "var(--color-up)" : "var(--color-down)";
          const cx = index * slot + slot / 2;
          const body = Math.max(1.2, Math.abs(y(candle.o) - y(candle.c)));
          const top = y(Math.max(candle.o, candle.c));
          const active = hover === index;
          return (
            <g key={candle.t}>
              {active && <rect x={index * slot} y={padT} width={slot} height={plotH} fill="var(--color-ice)" />}
              <line x1={cx} x2={cx} y1={y(candle.h)} y2={y(candle.l)} stroke={color} strokeWidth="1.25" />
              <rect x={cx - Math.max(1.1, slot * 0.32)} y={top} width={Math.max(2.2, slot * 0.64)} height={body} fill={color} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function stamp(ts: number) {
  return new Date(ts).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}
