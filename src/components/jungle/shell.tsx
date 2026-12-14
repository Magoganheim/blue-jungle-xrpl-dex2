import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { formatXrp, shortAddress } from "@/lib/jungle/format";
import { useDeskSearch, useWalletDialog, useWalletStore } from "@/lib/jungle/wallet-store";
import { hasJoeySession } from "@/lib/jungle/wallet-client";
import { TokenLogo } from "./token-logo";
import { WalletDialog } from "./wallet-dialog";

const BLUE = "6121b309116937a9aa56c4828a6e02c9";

function Mark({ className = "" }: { className?: string }) {
  return (
    <img
      src="/logo.png?v=bluey"
      alt="Bluey Baboon"
      className={`shrink-0 rounded-sm object-cover object-top ${className}`}
    />
  );
}

function XIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-azure" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14.6 10.4 22.3 1.5h-1.9l-6.7 7.6L8.5 1.5H1.9l8 11.4L1.9 22.5h1.9l7-8 5.6 8h6.6l-8.4-12.1Zm-2.5 2.8-.8-1.1L4.7 3.2h2.8l5.2 7.4.8 1.1 6.8 9.7h-2.8l-5.4-7.2Z"
      />
    </svg>
  );
}

function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-azure" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.6 3.4 2.4 10.8c-1.3.5-1.3 1.2-.2 1.5l4.9 1.5 1.9 5.8c.2.7.1 1 .8.6l2.7-2.1 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5zM8.8 13.7l9.2-5.8c.4-.3.8-.1.5.2l-7.5 6.8-.3 3.4-1.9-4.6z"
      />
    </svg>
  );
}

function useAccountXrp(address: string | null) {
  const [xrp, setXrp] = useState<number | null>(null);
  useEffect(() => {
    if (!address) return;
    let stop = false;
    const socket = new WebSocket("wss://xrplcluster.com");
    socket.onopen = () => {
      socket.send(JSON.stringify({ id: 1, command: "account_info", account: address, ledger_index: "validated" }));
    };
    socket.onmessage = (event) => {
      try {
        const body = JSON.parse(String(event.data)) as { result?: { account_data?: { Balance?: string } } };
        const drops = body.result?.account_data?.Balance;
        if (!stop && drops) setXrp(Number(drops) / 1_000_000);
      } catch {
        /* ignore a malformed ledger frame */
      }
      socket.close();
    };
    return () => {
      stop = true;
      socket.close();
    };
  }, [address]);
  return xrp;
}

export function DeskShell({ children }: { children: ReactNode }) {
  const { provider, address, clear } = useWalletStore();
  const setOpen = useWalletDialog((state) => state.setOpen);
  const q = useDeskSearch((state) => state.q);
  const setQ = useDeskSearch((state) => state.setQ);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [links, setLinks] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const balance = useAccountXrp(address);
  const onWhitepaper = pathname.startsWith("/whitepaper");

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
    <div className="min-h-dvh bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-navy/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-2 sm:h-16 sm:gap-3 sm:px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2" aria-label="XRPL Jungle Dex home">
            <Mark className="size-9 sm:size-11" />
            <span className="hidden truncate sm:inline">
              <span className="text-sm font-semibold leading-tight tracking-tight">XRPL Jungle Dex</span>
            </span>
          </Link>
          <nav className="ml-2 hidden items-center gap-5 text-sm lg:flex">
            <Link to="/" className="text-mist hover:text-ink" activeProps={{ className: "text-ink" }}>
              Board
            </Link>
            <Link to="/leaderboard" className="text-mist hover:text-ink" activeProps={{ className: "text-ink" }}>
              Ranks
            </Link>
            <Link to="/portfolio" className="text-mist hover:text-ink" activeProps={{ className: "text-ink" }}>
              Portfolio
            </Link>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            <div className="relative">
              <button
                type="button"
                aria-expanded={links}
                aria-haspopup="menu"
                onClick={() => setLinks((open) => !open)}
                className="flex h-8 items-center gap-1 border border-line px-2 text-xs text-mist hover:text-ink sm:h-10 sm:gap-1.5 sm:px-3 sm:text-sm"
              >
                Links
              </button>
              {links ? (
                <div role="menu" className="absolute right-0 z-40 mt-1 w-48 border border-line bg-navy py-1">
                  <a role="menuitem" href="https://t.me/jungledex" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice" onClick={() => setLinks(false)}>
                    <TelegramIcon /> Telegram
                  </a>
                  <a role="menuitem" href="https://x.com/Zolid_xrpl" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice" onClick={() => setLinks(false)}>
                    <XIcon /> @Zolid_xrpl
                  </a>
                  <a role="menuitem" href="https://x.com/blueybaboon" target="_blank" rel="noreferrer" className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice" onClick={() => setLinks(false)}>
                    <XIcon /> @blueybaboon
                  </a>
                  <Link role="menuitem" to="/whitepaper" onClick={() => setLinks(false)} className={`flex items-center gap-2 px-3 py-2 text-sm hover:bg-ice ${onWhitepaper ? "text-azure" : "text-ink"}`}>
                    Whitepaper
                  </Link>
                </div>
              ) : null}
            </div>
            <button
              type="button"
              aria-label="Search"
              onClick={() => setSearchOpen(true)}
              className="grid size-8 place-items-center border border-line text-mist hover:text-ink sm:size-10"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
            </button>
            <div className="flex h-8 shrink-0 items-stretch overflow-hidden border border-line sm:h-10">
              {address ? (
                <button type="button" onClick={() => setAccountOpen(true)} className="flex max-w-40 items-center gap-1.5 bg-paper px-2 text-sm sm:gap-2 sm:px-3">
                  <span className="hidden text-2xs tracking-brand text-faint sm:inline">{provider}</span>
                  <span className="num truncate">{balance == null ? shortAddress(address) : `${formatXrp(balance)} XRP`}</span>
                </button>
              ) : (
                <button type="button" onClick={() => setOpen(true)} className="flex items-center bg-azure px-2 text-xs font-semibold text-ink sm:px-3 sm:text-sm">
                  Connect
                </button>
              )}
            </div>
          </div>
        </div>
        <nav className="flex gap-4 overflow-x-auto border-t border-line px-3 py-2 text-sm lg:hidden">
          <Link to="/" className="text-mist">Board</Link>
          <Link to="/leaderboard" className="text-mist">Ranks</Link>
          <Link to="/portfolio" className="text-mist">Portfolio</Link>
        </nav>
        <div className="border-t border-line bg-ice">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2 sm:px-4">
            <TokenLogo md5={BLUE} ticker="BLUE" issuer="r4RyVdi2HTRM255khUszqnCNDA7CpfpexV" currency="424C554500000000000000000000000000000000" />
            <div className="min-w-0">
              <p className="text-sm font-semibold">Buy Blue</p>
              <p className="num truncate text-2xs text-mist">CA r4RyVdi2HTRM255khUszqnCNDA7CpfpexV</p>
            </div>
            <Link to="/token/$md5" params={{ md5: BLUE }} className="ml-auto shrink-0">
              <Button className="h-9 px-3">Buy</Button>
            </Link>
          </div>
        </div>
      </header>
      <main>{children}</main>
      {searchOpen ? (
        <div className="fixed inset-0 z-40 bg-navy/70" onClick={() => setSearchOpen(false)}>
          <form
            className="mx-auto mt-24 w-[min(100%-2rem,32rem)] border border-line bg-paper p-4"
            onClick={(event) => event.stopPropagation()}
            onSubmit={(event) => {
              event.preventDefault();
              setSearchOpen(false);
              if (pathname !== "/") void navigate({ to: "/" });
            }}
          >
            <label className="text-2xs tracking-brand text-faint" htmlFor="desk-search">
              Ticker or issuer
            </label>
            <input
              id="desk-search"
              value={q}
              autoFocus
              onChange={(event) => {
                setQ(event.target.value.slice(0, 80));
                if (pathname !== "/") void navigate({ to: "/" });
              }}
              placeholder="Ticker, issuer, or both"
              className="mt-2 h-11 w-full border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
            />
            <p className="mt-2 text-xs text-mist">
              <a href="https://xrpl.to" className="text-azure" target="_blank" rel="noreferrer">
                Data by xrpl.to
              </a>
            </p>
          </form>
        </div>
      ) : null}
      {accountOpen && address ? (
        <div className="fixed inset-0 z-40 bg-navy/70" onClick={() => setAccountOpen(false)}>
          <div className="mx-auto mt-24 w-[min(100%-2rem,24rem)] border border-line bg-paper p-4" onClick={(event) => event.stopPropagation()}>
            <p className="text-2xs tracking-brand text-faint">{provider}</p>
            <p className="num mt-1 break-all text-sm">{address}</p>
            <p className="num mt-2 text-sm text-mist">{balance == null ? "Reading the ledger…" : `${formatXrp(balance)} XRP`}</p>
            <div className="mt-4 flex justify-between">
              <button
                type="button"
                className="text-sm text-mist hover:text-ink"
                onClick={() => {
                  clear();
                  void import("@/lib/jungle/desk").then((mod) => mod.disconnectXaman({}));
                  setAccountOpen(false);
                }}
              >
                Disconnect
              </button>
              <button type="button" className="h-10 border border-line px-3 text-sm" onClick={() => setAccountOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <WalletDialog />
    </div>
  );
}
