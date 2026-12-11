import { useState } from "react";

export function TokenLogo({ md5, ticker, size = "md" }: { md5: string; ticker: string; size?: "sm" | "md" }) {
  const [failed, setFailed] = useState(false);
  const initials = ticker.replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "JX";
  const box = size === "sm" ? "size-8 text-xs" : "size-10 text-sm";
  if (failed) {
    return (
      <span
        className={`grid ${box} shrink-0 place-items-center rounded-full bg-raised font-medium text-brass`}
        aria-hidden="true"
      >
        {initials}
      </span>
    );
  }
  return (
    <img
      src={`/logo/${md5}?t=${encodeURIComponent(ticker)}`}
      alt=""
      width={size === "sm" ? 32 : 40}
      height={size === "sm" ? 32 : 40}
      className={`${box} shrink-0 rounded-full bg-raised object-cover`}
      onError={() => setFailed(true)}
    />
  );
}
