import { BadgeCheck, Star } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { clampSlipPct } from "@/lib/fees";
import { agoLabel, formatPct, formatUsd, pctClass, shortAddr } from "@/lib/format";
import { getMeta, useMarket } from "@/lib/market";
import { previewPathPrefix } from "@/lib/preview-path-prefix";

export function Mark({ className }: { className?: string }) {
  return (
    <img
      src="/logo.png?v=bluey"
      alt="Bluey Baboon"
      className={cn("size-11 shrink-0 rounded-sm object-cover object-top", className)}
    />
  );
}

export function Wordmark() {
  return <span className="text-sm font-semibold leading-tight tracking-tight">XRPL Jungle Dex</span>;
}

const SLIP_PRESETS = [0.5, 1, 2, 5] as const;

export function SlipControl({ pct, onChange }: { pct: number; onChange: (pct: number) => void }) {
  const [draft, setDraft] = useState("");
  const custom = draft !== "";
  return (
    <div className="mt-3">
      <div className="flex items-center justify-between text-xs text-mist">
        <span>Max slippage</span>
        <span className="num font-semibold text-ink">{formatSlip(pct)}%</span>
      </div>
      <div className="mt-2 flex gap-2">
        {SLIP_PRESETS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setDraft("");
              onChange(n);
            }}
            className={cn("h-8 flex-1 rounded-full text-xs font-semibold", !custom && pct === n ? "bg-azure text-canvas" : "bg-ice text-azure")}
          >
            {n}%
          </button>
        ))}
        <input
          inputMode="decimal"
          aria-label="Custom slippage percent"
          value={draft}
          placeholder="Custom"
          onChange={(e) => {
            const next = e.target.value.replace(/[^0-9.]/g, "");
            const clean = next.split(".").length > 2 ? draft : next;
            setDraft(clean);
            const n = Number(clean);
            if (clean !== "" && clean !== "." && Number.isFinite(n) && n > 0) onChange(clampSlipPct(n));
          }}
          onBlur={() => {
            if (!draft || draft === ".") {
              setDraft("");
              return;
            }
            const n = clampSlipPct(Number(draft));
            onChange(n);
            setDraft((SLIP_PRESETS as readonly number[]).includes(n) ? "" : String(n));
          }}
          className="num h-8 w-16 shrink-0 rounded-full border border-line bg-canvas px-2 text-center text-xs outline-none focus:border-azure"
        />
      </div>
    </div>
  );
}

function formatSlip(pct: number) {
  const n = clampSlipPct(pct);
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

export function tokenIconSrc(issuer: string, currency: string) {
  const hex = currencyHex(currency);
  if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(issuer) || !hex) return "";
  const path = `/icon/${issuer}/${hex}`;
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return prefix ? `${prefix}${path}` : path;
}

function currencyHex(code: string) {
  const text = code.trim().toUpperCase();
  if (/^[A-F0-9]{40}$/.test(text)) return text;
  if (!/^[A-Z0-9]{3}$/.test(text)) return "";
  return Array.from(text)
    .map((char) => char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))
    .join("")
    .padEnd(40, "0");
}

export function TokenMark({ symbol, className }: { symbol: string; className?: string }) {
  useMarket();
  const meta = getMeta(symbol);
  const src = meta?.issuer && meta.currency ? tokenIconSrc(meta.issuer, meta.currency) : "";
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [symbol, src]);
  return (
    <span
      className={cn(
        "relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-sm border border-line bg-ice text-2xs font-semibold text-azure",
        className,
      )}
    >
      {symbol.slice(0, 2)}
      {src && !failed ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="absolute inset-0 size-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : null}
    </span>
  );
}

export function Avatar({ handle, className }: { handle: string; className?: string }) {
  return (
    <span
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-sm border border-line bg-ice text-2xs font-semibold text-ink",
        className,
      )}
    >
      {handle.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Verified() {
  return <BadgeCheck className="size-4 shrink-0 text-azure" aria-label="Verified" />;
}

export function Usd({ n, className, blur }: { n: number; className?: string; blur?: boolean }) {
  const hidden = useDesk((s) => s.blur);
  if (blur ?? hidden) return <span className={cn("num text-mist", className)}>••••</span>;
  return <span className={cn("num", className)}>{formatUsd(n)}</span>;
}

export function Pct({ n, className }: { n: number; className?: string }) {
  return <span className={cn("num", pctClass(n), className)}>{formatPct(n)}</span>;
}

export function Ago({ ts }: { ts: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);
  return <span>{now == null ? "—" : agoLabel(ts, now)}</span>;
}

export function WatchButton({ symbol, className }: { symbol: string; className?: string }) {
  const on = useDesk((s) => s.watch.includes(symbol));
  const toggle = useDesk((s) => s.toggleWatch);
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? `Remove ${symbol} from watchlist` : `Add ${symbol} to watchlist`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(symbol);
      }}
      className={cn(
        "grid size-11 place-items-center rounded-full text-faint hover:bg-ice hover:text-azure",
        on && "text-azure",
        className,
      )}
    >
      <Star className="size-4" fill={on ? "currentColor" : "none"} />
    </button>
  );
}

export function Modal({
  open,
  title,
  onClose,
  className,
  pin = "end",
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  className?: string;
  pin?: "start" | "end";
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      className={cn("fixed inset-x-0 bottom-0 z-50 flex justify-center", pin === "start" ? "items-start pt-2" : "items-end sm:items-center")}
      style={{ top: "var(--grok-banner-h, 0px)" }}
    >
      <button type="button" aria-label="Close" className="absolute inset-0 bg-navy/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "relative w-full max-w-md overflow-y-auto rounded-t-3xl bg-paper p-5 shadow-xl sm:rounded-3xl",
          className,
        )}
        style={{ maxHeight: "calc(100dvh - var(--grok-banner-h, 0px) - 1rem)" }}
      >
        {children}
      </div>
    </div>
  );
}

export function Addr({ address }: { address: string }) {
  return <span className="num text-mist">{shortAddr(address)}</span>;
}
