import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { shortAddress } from "@/lib/jungle/format";
import { useDeskSearch, useWalletDialog, useWalletStore } from "@/lib/jungle/wallet-store";
import { hasJoeySession } from "@/lib/jungle/wallet-client";
import { WalletDialog } from "./wallet-dialog";

function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="size-9 text-brass" aria-hidden="true">
      <rect x="1.5" y="1.5" width="29" height="29" rx="7" fill="currentColor" opacity="0.16" />
      <path d="M8 23V13.5L16 8l8 5.5V23h-5.5v-6h-5v6H8Z" fill="currentColor" />
    </svg>
  );
}

export function DeskShell({ children }: { children: ReactNode }) {
  const { provider, address, clear } = useWalletStore();
  const setOpen = useWalletDialog((state) => state.setOpen);
  const q = useDeskSearch((state) => state.q);
  const setQ = useDeskSearch((state) => state.setQ);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    const dropJoey = () => {
      if (useWalletStore.getState().provider === "joey" && !hasJoeySession()) {
        useWalletStore.getState().clear();
      }
    };
    const unsub = useWalletStore.persist.onFinishHydration(dropJoey);
    if (useWalletStore.persist.hasHydrated()) dropJoey();
    return unsub;
  }, []);

  return (
    <div className="min-h-dvh bg-bg text-fg">
      <header className="border-t-2 border-brass border-b border-b-border bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <Link to="/" className="flex items-center gap-3">
            <Mark />
            <span>
              <span className="block font-display text-2xl leading-none">Jungle Dex</span>
              <span className="mt-1 block text-sm text-muted">Trade without monkey business</span>
            </span>
          </Link>
          <nav className="ml-auto flex items-center gap-1">
            <Link
              to="/whitepaper"
              className="inline-flex min-h-11 items-center rounded-desk px-3 text-sm text-muted hover:text-fg"
            >
              Whitepaper
            </Link>
            <a
              href="https://t.me/jungledex"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center rounded-desk px-3 text-sm text-muted hover:text-fg"
            >
              Telegram
            </a>
            {address ? (
              <Button variant="line" onClick={() => setOpen(true)}>
                {provider} · {shortAddress(address)}
              </Button>
            ) : (
              <Button onClick={() => setOpen(true)}>Connect</Button>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-32">{children}</main>
      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
          <label className="sr-only" htmlFor="desk-search">
            Search by ticker, issuer, or both
          </label>
          <input
            id="desk-search"
            value={q}
            onChange={(event) => {
              const next = event.target.value.slice(0, 80);
              setQ(next);
              if (pathname !== "/") void navigate({ to: "/" });
            }}
            placeholder="Ticker, issuer, or both"
            autoComplete="off"
            spellCheck={false}
            className="min-h-11 w-full rounded-desk border border-border bg-bg px-3 text-sm text-fg placeholder:text-muted sm:max-w-sm"
          />
          <p className="text-sm text-muted sm:ml-auto">
            <a href="https://xrpl.to" target="_blank" rel="noopener noreferrer" className="text-brass">
              Data by xrpl.to
            </a>
            <span className="px-2 text-border">·</span>
            0% under 5 XRP, then 0.18% capped at 4 XRP
          </p>
          {address ? (
            <button
              type="button"
              className="min-h-11 text-left text-sm text-muted hover:text-fg sm:text-right"
              onClick={() => {
                clear();
                void import("@/lib/jungle/desk").then((mod) => mod.disconnectXaman({}));
              }}
            >
              Disconnect
            </button>
          ) : null}
        </div>
      </footer>
      <WalletDialog />
    </div>
  );
}
