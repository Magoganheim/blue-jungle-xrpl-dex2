import { Link, useRouterState } from "@tanstack/react-router";
import { Eye, EyeOff, ImageIcon, LogOut, Menu, Search, Trophy, Wallet, X, ChevronDown } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast, Toaster } from "sonner";
import { Mark, Modal, TokenMark, Wordmark } from "@/components/dex/bits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { FEE, useDesk } from "@/lib/desk";
import { orderFeeXrp } from "@/lib/fees";
import { formatAmt, formatCompactUsd, formatPct, formatUsd, formatXrp, pctClass, shortAddr } from "@/lib/format";
import { beginFeePayment, FeePending, finishFeePayment, installJoeyBridge, isJoeyPopup, presentFee, restoreJoey, walletName, type FeeAttempt, type WalletKind, type WalletSession } from "@/lib/wallets";
import { bootBanana } from "@/lib/banana";
import { bootDiscover } from "@/lib/discover";
import { bootLiveBoard, bootTokenFigures, bootTokenPrices } from "@/lib/live-board";
import { bootProfiles } from "@/lib/profiles";
import { bootSparks } from "@/lib/prints";
import { bootLaunchRisk, armLaunchNotify } from "@/lib/launch-risk";
import { ConnectPanel } from "@/components/dex/wallet-qr";
import { TrendingTape } from "@/components/dex/markets";
import { NftThumb, NftTrendTape, queueNftOpen } from "@/components/dex/nfts";
import { FEATURED_SEAL_COLLECTIONS, featuredNftCollections, type NftCollection } from "@/lib/nfts";
import { WalletAssetList } from "@/components/dex/wallet-assets";
import { AccountTab, Face, FriendsPanel, ProfileForm, offerProfile, useWalletProfile } from "@/components/dex/people";
import { ChatMark, ChatSheet, openChat, useChatUnread } from "@/components/dex/chat";
import { useWalletAssets, watchWallet } from "@/lib/wallet-assets";
import { TRADERS, bootLaunchRadar, getMeta, marketStore, useMarket, xrpChange, allTokens } from "@/lib/market";

export function AppShell({ children }: { children: React.ReactNode }) {
  const launchWatch = useDesk((s) => s.launchWatch);
  const hydrated = useDesk((s) => s.hydrated);
  const linkedAddress = useDesk((s) => s.linked?.address ?? "");
  useEffect(() => {
    let on = true;
    void Promise.resolve(useDesk.persist.rehydrate()).finally(() => {
      if (on) useDesk.setState({ hydrated: true });
    });
    return () => {
      on = false;
    };
  }, []);
  useEffect(() => {
    if (!hydrated) return;
    bootLaunchRadar(launchWatch);
    armLaunchNotify(launchWatch);
    bootBanana();
    bootLaunchRisk();
    bootDiscover();
    bootLiveBoard();
    bootTokenPrices();
    bootTokenFigures();
    bootProfiles();
    bootSparks();
  }, [hydrated, launchWatch]);
  useEffect(() => installJoeyBridge(), []);
  useEffect(() => {
    if (!hydrated || isJoeyPopup()) return;
    const linked = useDesk.getState().linked;
    const wc = linked?.provider === "joey" || linked?.provider === "katz" || linked?.provider === "wc";
    if (wc && linked?.topic) {
      void import("@/lib/joey-wc").then((mod) => mod.hasJoeySession());
    }
    if (linked?.provider !== "joey" || linked.topic) return;
    void restoreJoey();
  }, [hydrated]);
  useEffect(() => {
    if (!hydrated) return;
    watchWallet(linkedAddress);
  }, [hydrated, linkedAddress]);

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <div className="h-0.5 bg-azure" />
      <div className="h-[var(--grok-banner-h,0px)]" aria-hidden="true" />
      <Header />
      <WalletHandoff />
      <FeeDueBanner />
      <main className="pb-24 lg:pb-12">{children}</main>
      <footer className="mx-auto max-w-5xl px-4 pb-28 pt-6 text-xs leading-relaxed text-faint lg:pb-8">
        <div className="flex flex-wrap items-center gap-2">
          <TelegramLink />
          <XLink handle="Zolid_xrpl" label="Dev on X, @Zolid_xrpl" named />
          <XLink handle="blueybaboon" label="Project on X, @blueybaboon" named />
        </div>
        <p className="mt-3">
          Market cap, liquidity, volume, charts, and the buy/sell tape are live mainnet quotes. Trades settle in Joey. A cobra chicken marks an issuer wallet with a rug history. Jeet Detected, would you trust a cobra chicken? Network fee on a real ledger is about {FEE} XRP. You can lose money.
        </p>
      </footer>
      <BottomNav />
      <ChatSheet />
      <SearchModal />
      <SignInModal />
      <MarketLoop />
      <Toaster
        position="top-center"
        offset={{ top: "var(--grok-banner-h, 0px)" }}
        mobileOffset={{ top: "var(--grok-banner-h, 0px)", left: "0.75rem", right: "0.75rem" }}
      />
      <JoeyPopup />
    </div>
  );
}

function WalletHandoff() {
  const [row, setRow] = useState<{ name: string; url: string; qr: boolean; note: string } | null>(null);
  const [image, setImage] = useState("");
  useEffect(() => {
    const on = (event: Event) => {
      const detail = (event as CustomEvent<{ name?: string; url?: string; qr?: boolean; note?: string }>).detail;
      if (!detail?.name) return;
      setImage("");
      setRow({ name: detail.name, url: detail.url ?? "", qr: detail.qr !== false, note: detail.note ?? "" });
    };
    const done = () => setRow(null);
    window.addEventListener("jungle-wallet", on);
    window.addEventListener("jungle-wallet-done", done);
    return () => {
      window.removeEventListener("jungle-wallet", on);
      window.removeEventListener("jungle-wallet-done", done);
    };
  }, []);
  useEffect(() => {
    if (!row?.url.startsWith("https://") || !row.qr) return;
    let on = true;
    void import("qrcode").then((QR) => {
      const toDataURL = QR.toDataURL ?? QR.default?.toDataURL;
      if (!toDataURL) return;
      return toDataURL(row.url, { margin: 1, width: 220, color: { dark: "#061018", light: "#ffffff" } });
    }).then((png) => {
      if (on && png) setImage(png);
    }).catch(() => undefined);
    return () => {
      on = false;
    };
  }, [row]);
  if (!row) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-ink/40 p-3 sm:place-items-center">
      <div className="w-full max-w-sm border border-line bg-paper p-4 shadow-lg">
        <p className="text-sm font-semibold">Approve in {row.name}</p>
        <p className="mt-1 text-xs leading-relaxed text-mist">
          This site cannot move funds. Tap the button, then approve the request in {row.name}. Come back here when it is signed.
        </p>
        {row.note ? <p className="mt-1 text-xs leading-relaxed text-mist">{row.note}</p> : null}
        {image ? (
          <div className="mx-auto mt-3 grid w-fit place-items-center bg-white p-3">
            <img src={image} width={220} height={220} alt={`${row.name} sign QR code`} />
          </div>
        ) : null}
        {row.url ? (
          <a
            href={row.url}
            target={row.url.startsWith("https://") ? "_blank" : undefined}
            rel="noreferrer"
            className="mt-3 flex h-12 items-center justify-center bg-azure text-sm font-semibold text-ink"
          >
            Open {row.name}
          </a>
        ) : (
          <p className="mt-3 text-center text-xs text-mist">Open the wallet you connected and approve the request there.</p>
        )}
        <button type="button" onClick={() => setRow(null)} className="mt-2 h-10 w-full text-xs text-mist">
          Hide
        </button>
      </div>
    </div>
  );
}

function XLink({ handle, label, named = false, grouped = false }: { handle: string; label: string; named?: boolean; grouped?: boolean }) {
  return (
    <a
      href={`https://x.com/${handle}`}
      target="_blank"
      rel="noreferrer"
      aria-label={label}
      title={label}
      className={
        named
          ? "inline-flex h-10 items-center gap-2 border border-line px-2.5 text-sm font-semibold text-azure hover:bg-ice"
          : grouped
            ? "grid w-8 place-items-center border-l border-line text-azure hover:bg-ice sm:w-10"
            : "grid size-8 place-items-center border border-line text-azure hover:bg-ice sm:size-10"
      }
    >
      <svg viewBox="0 0 24 24" className="size-3.5" aria-hidden="true">
        <path
          fill="currentColor"
          d="M14.6 10.4 22.3 1.5h-1.9l-6.7 7.6L8.5 1.5H1.9l8 11.4L1.9 22.5h1.9l7-8 5.6 8h6.6l-8.4-12.1Zm-2.5 2.8-.8-1.1L4.7 3.2h2.8l5.2 7.4.8 1.1 6.8 9.7h-2.8l-5.4-7.2Z"
        />
      </svg>
      {named ? <span>@{handle}</span> : null}
    </a>
  );
}

function TelegramLink({ grouped = false }: { grouped?: boolean }) {
  return (
    <a
      href="https://t.me/jungledex"
      target="_blank"
      rel="noreferrer"
      aria-label="Telegram"
      className={grouped ? "grid w-8 place-items-center text-azure hover:bg-ice sm:w-10" : "grid size-8 place-items-center border border-line text-azure hover:bg-ice sm:size-10"}
    >
      <svg viewBox="0 0 24 24" className="size-3.5 sm:size-4" aria-hidden="true">
        <path
          fill="currentColor"
          d="M21.6 3.4 2.4 10.8c-1.3.5-1.3 1.2-.2 1.5l4.9 1.5 1.9 5.8c.2.7.1 1 .8.6l2.7-2.1 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5zM8.8 13.7l9.2-5.8c.4-.3.8-.1.5.2l-7.5 6.8-.3 3.4-1.9-4.6z"
        />
      </svg>
    </a>
  );
}

function HeaderLinks({ onPaper }: { onPaper: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [onPaper]);
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex h-8 items-center gap-1 border border-line px-2 text-xs sm:h-10 sm:gap-1.5 sm:px-3 sm:text-sm",
          open || onPaper ? "bg-paper text-ink" : "text-mist hover:text-ink",
        )}
      >
        Links
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 z-40 mt-1 w-56 border border-line bg-navy py-1">
          <a role="menuitem" href="https://t.me/jungledex" target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice">
            <TelegramMark />
            Telegram
          </a>
          <a role="menuitem" href="https://x.com/Zolid_xrpl" target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice">
            <XMark />
            @Zolid_xrpl
          </a>
          <a role="menuitem" href="https://x.com/blueybaboon" target="_blank" rel="noreferrer" onClick={() => setOpen(false)} className="flex items-center gap-2 px-3 py-2 text-sm text-ink hover:bg-ice">
            <XMark />
            @blueybaboon
          </a>
          <Link role="menuitem" to="/whitepaper" onClick={() => setOpen(false)} className={cn("flex items-center gap-2 px-3 py-2 text-sm hover:bg-ice", onPaper ? "text-azure" : "text-ink")}>
            Whitepaper
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function XMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-azure" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14.6 10.4 22.3 1.5h-1.9l-6.7 7.6L8.5 1.5H1.9l8 11.4L1.9 22.5h1.9l7-8 5.6 8h6.6l-8.4-12.1Zm-2.5 2.8-.8-1.1L4.7 3.2h2.8l5.2 7.4.8 1.1 6.8 9.7h-2.8l-5.4-7.2Z"
      />
    </svg>
  );
}

function TelegramMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5 text-azure" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.6 3.4 2.4 10.8c-1.3.5-1.3 1.2-.2 1.5l4.9 1.5 1.9 5.8c.2.7.1 1 .8.6l2.7-2.1 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.4-1.5zM8.8 13.7l9.2-5.8c.4-.3.8-.1.5.2l-7.5 6.8-.3 3.4-1.9-4.6z"
      />
    </svg>
  );
}

function Header() {
  const snap = useMarket();
  const wallet = useDesk((s) => s.wallet);
  const linked = useDesk((s) => s.linked);
  const blur = useDesk((s) => s.blur);
  const setSearch = useDesk((s) => s.setSearch);
  const setSignIn = useDesk((s) => s.setSignIn);
  const assets = useWalletAssets();
  const [menu, setMenu] = useState<AccountTab | null>(null);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const onPaper = path.startsWith("/whitepaper");
  const chg = xrpChange(snap.xrpUsd);
  const liveBal = assets.at > 0 && linked && assets.address === linked.address;
  const shownXrp = liveBal ? assets.xrp : linked ? null : (wallet?.xrp ?? 0);
  const profile = useWalletProfile(linked?.address ?? "");
  useEffect(() => {
    const onAccount = (event: Event) => {
      const tab = (event as CustomEvent<string>).detail;
      if (tab === "wallet" || tab === "profile" || tab === "friends") setMenu(tab);
    };
    window.addEventListener("jungle-account", onAccount);
    return () => window.removeEventListener("jungle-account", onAccount);
  }, []);

  return (
    <header className="relative z-30 border-b border-line bg-navy">
      <div className="mx-auto flex h-14 max-w-5xl items-center gap-2 px-2 sm:h-16 sm:gap-3 sm:px-4">
        <Link to="/" className="flex min-w-0 items-center gap-2" aria-label="XRPL Jungle Dex home">
          <Mark className="size-9 sm:size-11" />
          <span className="hidden truncate sm:inline">
            <Wordmark />
          </span>
        </Link>
        <nav className="ml-2 hidden items-center gap-5 text-sm lg:flex">
          <Link to="/nfts" className={path.startsWith("/nfts") ? "text-azure" : "text-mist hover:text-ink"}>
            NFTs
          </Link>
          <Link to="/leaderboard" className="text-mist hover:text-ink">
            Ranks
          </Link>
          <Link to="/portfolio" className="text-mist hover:text-ink">
            Portfolio
          </Link>
          <button type="button" onClick={openChat} className="text-mist hover:text-ink">
            Chat
          </button>
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
          <div className="hidden text-right md:block">
            <div className="text-2xs tracking-brand text-faint">XRP</div>
            <div className={cn("num text-sm", pctClass(chg))}>
              {formatUsd(snap.xrpUsd)} {formatPct(chg)}
            </div>
          </div>
          <HeaderLinks onPaper={onPaper} />
          <button
            type="button"
            aria-label="Search"
            onClick={() => setSearch(true)}
            className="hidden size-10 place-items-center border border-line text-mist hover:text-ink lg:grid"
          >
            <Search className="size-4" />
          </button>
          <div className="flex h-8 shrink-0 items-stretch overflow-hidden border border-line sm:h-10">
            {wallet && linked ? (
              <button
                type="button"
                onClick={() => setMenu("wallet")}
                className="flex max-w-36 items-center gap-1.5 bg-paper px-2 text-sm sm:gap-2 sm:px-3"
              >
                {profile?.pfp || profile?.name ? (
                  <Face src={profile.pfp} name={profile.name} className="size-6 shrink-0" />
                ) : (
                  <Wallet className="size-4 shrink-0 text-azure" />
                )}
                <span className="hidden max-w-16 truncate text-2xs tracking-brand text-faint sm:inline">{profile?.name || linkedLabel(linked.provider)}</span>
                <span className="num truncate">{blur ? "••••" : shownXrp == null ? "…" : formatXrp(shownXrp)}</span>
              </button>
            ) : (
              <button type="button" onClick={() => setSignIn(true)} className="flex items-center bg-azure px-2 text-xs font-semibold sm:px-3 sm:text-sm">
                Connect
              </button>
            )}
          </div>
        </div>
      </div>
      <FeaturedAd />
      <TrendingTape />
      <NftTrendTape />
      <AccountSheet open={menu !== null} tab={menu ?? "wallet"} onTab={setMenu} onClose={() => setMenu(null)} />
    </header>
  );
}

const FEATURED = ["BLUE", "SEAL"] as const;

function FeaturedAd() {
  const snap = useMarket();
  const [collections, setCollections] = useState<NftCollection[]>(FEATURED_SEAL_COLLECTIONS);
  useEffect(() => {
    let on = true;
    void featuredNftCollections()
      .then((res) => {
        if (on && res.collections.length) setCollections(res.collections);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);
  const tokens = FEATURED.map((symbol) => {
    const meta = getMeta(symbol);
    const quote = snap.quotes[symbol];
    const mcap = quote?.mcapUsd ?? meta?.mcapUsd ?? 0;
    const change = quote?.change24h ?? meta?.change24h ?? 0;
    const volumeKnown = quote?.volumeKnown === true;
    const volumeUsd = volumeKnown ? (quote?.volume24hUsd ?? 0) : 0;
    const volumeXrp = snap.xrpUsd > 0 && volumeUsd > 0 ? volumeUsd / snap.xrpUsd : 0;
    return { kind: "token" as const, symbol, mcap, change, volumeXrp };
  });
  const nfts = collections.map((row) => ({ kind: "nft" as const, row }));
  let strip = [...tokens, ...nfts];
  while (strip.length < 6) strip = [...strip, ...tokens, ...nfts];
  const loop = [...strip, ...strip];
  return (
    <div className="featured-bar bg-[#120e06]">
      <div className="flex h-11 items-stretch overflow-hidden">
        <div className="z-10 flex shrink-0 items-center whitespace-nowrap border-r border-[#e6c15a]/70 bg-[#1a1408] px-2 text-2xs font-semibold text-[#f6d36b]">
          Featured
        </div>
        <div className="trend-tape min-w-0 flex-1">
          <div className="trend-track flex h-full w-max items-center">
            {loop.map((item, index) => {
              const copy = index >= strip.length;
              if (item.kind === "nft") {
                const row = item.row;
                return (
                  <Link
                    key={`${row.slug}-${index}`}
                    to="/nfts"
                    tabIndex={copy ? -1 : undefined}
                    aria-hidden={copy || undefined}
                    onClick={() => queueNftOpen(row)}
                    className="featured-token mx-1.5 flex h-8 shrink-0 items-center gap-2 px-2 hover:bg-[#2a210c]"
                  >
                    <NftThumb image={row.image} fallback={row.name.slice(0, 2)} className="size-6" />
                    <span className="max-w-32 truncate text-xs font-semibold">{row.name}</span>
                    {row.floorXrp > 0 ? <span className="num text-xs font-medium">{formatXrp(row.floorXrp)} XRP</span> : null}
                    {row.volumeXrp > 0 ? <span className="num text-xs font-medium">{formatAmt(row.volumeXrp)} XRP</span> : null}
                  </Link>
                );
              }
              return (
                <Link
                  key={`${item.symbol}-${index}`}
                  to="/token/$symbol"
                  params={{ symbol: item.symbol }}
                  tabIndex={copy ? -1 : undefined}
                  aria-hidden={copy || undefined}
                  className="featured-token mx-1.5 flex h-8 shrink-0 items-center gap-2 px-2 hover:bg-[#2a210c]"
                >
                  <TokenMark symbol={item.symbol} className="size-6 text-[8px]" />
                  <span className="text-xs font-semibold">{item.symbol}</span>
                  <span className="num text-xs font-medium">{formatCompactUsd(item.mcap)}</span>
                  <span className={cn("num text-xs font-medium", pctClass(item.change))}>{formatPct(item.change)}</span>
                  <span className="num text-xs font-medium">{item.volumeXrp > 0 ? `${formatAmt(item.volumeXrp)} XRP` : "—"}</span>
                  <span className="inline-flex h-6 shrink-0 items-center bg-azure px-2 text-xs font-semibold text-ink">Buy</span>
                </Link>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function AccountSheet({ open, tab, onTab, onClose }: { open: boolean; tab: AccountTab; onTab: (tab: AccountTab) => void; onClose: () => void }) {
  const wallet = useDesk((s) => s.wallet);
  const linked = useDesk((s) => s.linked);
  const blur = useDesk((s) => s.blur);
  const toggleBlur = useDesk((s) => s.toggleBlur);
  const signOut = useDesk((s) => s.signOut);
  const profile = useWalletProfile(linked?.address ?? "");
  const tabs: { id: AccountTab; label: string }[] = [
    { id: "wallet", label: "Wallet" },
    { id: "profile", label: "Profile" },
    { id: "friends", label: "Friends" },
  ];
  return (
    <Modal open={open && !!wallet && !!linked} title="Your account" onClose={onClose} className="max-w-lg" pin="start">
      {wallet && linked && (
        <div>
          <div className="flex gap-1">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onTab(item.id)}
                className={cn("h-9 border px-3 text-sm font-medium", tab === item.id ? "border-azure bg-ice text-ink" : "border-line text-mist")}
              >
                {item.label}
              </button>
            ))}
          </div>
          {tab === "profile" ? <div className="mt-4"><ProfileForm address={linked.address} onClose={onClose} /></div> : null}
          {tab === "friends" ? <div className="mt-4"><FriendsPanel address={linked.address} onClose={onClose} /></div> : null}
          {tab === "wallet" ? (
            <div className="mt-4">
              <p className="text-xs font-semibold tracking-brand text-azure">LINKED {linkedLabel(linked.provider)}</p>
              <h2 className="mt-1 text-lg font-semibold">{profile?.name || "Assets in this wallet"}</h2>
              <p className="num mt-2 text-sm text-mist">{wallet.address}</p>
              <div className="mt-3 max-h-80 overflow-y-auto">
                <WalletAssetList onNavigate={onClose} />
              </div>
              <div className="mt-4 grid gap-2">
                <Link to="/portfolio" onClick={onClose} className="flex h-11 items-center gap-2 px-3 hover:bg-canvas">
                  <Wallet className="size-4 text-azure" /> Portfolio
                </Link>
                <button type="button" onClick={toggleBlur} className="flex h-11 items-center gap-2 rounded-2xl px-3 text-left hover:bg-canvas">
                  {blur ? <Eye className="size-4 text-azure" /> : <EyeOff className="size-4 text-azure" />}
                  {blur ? "Show balances" : "Blur balances"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const linkedNow = useDesk.getState().linked;
                    if (linkedNow?.topic) void import("@/lib/joey-wc").then((mod) => mod.disconnectJoeyQr());
                    signOut();
                    onClose();
                  }}
                  className="flex h-11 items-center gap-2 rounded-2xl px-3 text-left text-down hover:bg-down-soft"
                >
                  <LogOut className="size-4" /> Sign out
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}

function BottomNav() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const setSearch = useDesk((s) => s.setSearch);
  const linked = useDesk((s) => s.linked);
  const unread = useChatUnread(linked?.address ?? "");
  const items = [
    { to: "/" as const, label: "Markets", icon: Menu, on: path === "/" || path.startsWith("/token") },
    { to: "/nfts" as const, label: "NFTs", icon: ImageIcon, on: path.startsWith("/nfts") },
    { to: "/leaderboard" as const, label: "Ranks", icon: Trophy, on: path.startsWith("/leaderboard") || path.startsWith("/u/") },
    { to: "/portfolio" as const, label: "Portfolio", icon: Wallet, on: path.startsWith("/portfolio") },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-navy/95 backdrop-blur lg:hidden">
      <div className="grid grid-cols-6">
        {items.slice(0, 2).map((item) => (
          <NavLink key={item.to} {...item} />
        ))}
        <button type="button" onClick={openChat} className="flex h-16 flex-col items-center justify-center gap-1 text-2xs text-mist">
          <ChatMark count={unread} />
          Chat
        </button>
        <button type="button" onClick={() => setSearch(true)} className="flex h-16 flex-col items-center justify-center gap-1 text-2xs text-mist">
          <Search className="size-5" />
          Search
        </button>
        {items.slice(2).map((item) => (
          <NavLink key={item.to} {...item} />
        ))}
      </div>
    </nav>
  );
}

function NavLink({ to, label, icon: Icon, on }: { to: "/" | "/nfts" | "/leaderboard" | "/portfolio"; label: string; icon: typeof Menu; on: boolean }) {
  return (
    <Link to={to} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-2xs", on ? "text-azure" : "text-mist")}>
      <Icon className="size-5" />
      {label}
    </Link>
  );
}

function SearchModal() {
  const open = useDesk((s) => s.searchOpen);
  const setSearch = useDesk((s) => s.setSearch);
  const [q, setQ] = useState("");
  useEffect(() => {
    if (!open) setQ("");
  }, [open]);
  const query = q.trim().toLowerCase();
  const version = useMarket().version;
  const tokens = useMemo(
    () =>
      allTokens()
        .filter((t) => t.live && (!query || t.symbol.toLowerCase().includes(query) || t.name.toLowerCase().includes(query) || t.issuer.toLowerCase().includes(query)))
        .slice(0, 8),
    [query, version],
  );
  const traders = useMemo(() => TRADERS.filter((t) => !query || t.handle.includes(query) || t.name.toLowerCase().includes(query)).slice(0, 5), [query]);
  return (
    <Modal open={open} title="Search" onClose={() => setSearch(false)}>
      <div className="flex items-center gap-2">
        <Search className="size-4 text-mist" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Token, @member or address"
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        <button type="button" aria-label="Close search" onClick={() => setSearch(false)} className="grid size-9 place-items-center rounded-full hover:bg-canvas">
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-3 border-t border-line pt-3">
        <p className="px-1 text-2xs font-semibold tracking-brand text-mist">TOKENS</p>
        {tokens.length === 0 && <p className="px-1 py-3 text-sm text-mist">No token found.</p>}
        <ul>
          {tokens.map((t) => (
            <li key={t.symbol}>
              <Link
                to="/token/$symbol"
                params={{ symbol: t.symbol }}
                onClick={() => setSearch(false)}
                className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-canvas"
              >
                <TokenMark symbol={t.symbol} />
                <span className="min-w-0">
                  <span className="block font-semibold">{t.symbol}</span>
                  <span className="block truncate text-xs text-mist">{t.name}</span>
                </span>
                {t.verified && <span className="ml-auto text-2xs font-semibold text-azure">Verified</span>}
              </Link>
            </li>
          ))}
        </ul>
        {traders.length > 0 && (
          <>
            <p className="mt-3 px-1 text-2xs font-semibold tracking-brand text-mist">TRADERS</p>
            <ul>
              {traders.map((t) => (
                <li key={t.handle}>
                  <Link to="/u/$handle" params={{ handle: t.handle }} onClick={() => setSearch(false)} className="flex items-center gap-3 rounded-xl px-1 py-2 hover:bg-canvas">
                    <span className="grid size-9 place-items-center border border-line bg-ice text-sm font-semibold text-ink">{t.name.slice(0, 1)}</span>
                    <span>
                      <span className="block font-semibold">{t.name}</span>
                      <span className="block text-xs text-mist">@{t.handle}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}

function FeeDueBanner() {
  const due = useDesk((s) => s.orders).filter((o) => o.awaitingFee);
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const settle = useDesk((s) => s.settle);
  const [busy, setBusy] = useState<string | null>(null);
  const [attempt, setAttempt] = useState<FeeAttempt | null>(null);
  const order = due[0];
  if (!order) return null;
  const fee = orderFeeXrp(order);
  async function pay() {
    if (!linked || !order) {
      setSignIn(true);
      return;
    }
    setBusy(order.id);
    try {
      const next = attempt && attempt.from === linked.address ? attempt : await beginFeePayment({ provider: linked.provider, from: linked.address, xrp: fee });
      setAttempt(next);
      if (next.url) presentFee(next);
      const hash = await finishFeePayment(next);
      const res = settle(order.id, hash);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setAttempt(null);
      toast.success(`${order.symbol} settled.`);
    } catch (error) {
      if (error instanceof FeePending) {
        setAttempt(error.attempt);
        if (error.attempt.url) presentFee(error.attempt);
      }
      toast.error(error instanceof Error ? error.message : "Desk fee was not paid.");
    } finally {
      setBusy(null);
    }
  }
  return (
    <div className="border-b border-line bg-ice">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-3 py-3 sm:px-4">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold capitalize">
            {order.side} {order.symbol}
          </span>
          <span className="text-mist">
            {" "}
            crossed. Desk fee {formatXrp(fee, 6)} XRP, signed in {linked ? linked.provider : "your wallet"}.
          </span>
        </p>
        <Button size="sm" disabled={busy === order.id} onClick={() => void pay()}>
          {busy === order.id ? "Checking ledger…" : attempt ? "Check payment" : "Pay desk fee"}
        </Button>
      </div>
    </div>
  );
}

function linkedLabel(provider?: WalletKind | null) {
  const name = walletName(provider);
  if (name === "your wallet") return "WALLET";
  if (provider === "wc") return "WC";
  return name.toUpperCase();
}

function SignInModal() {
  const open = useDesk((s) => s.signInOpen);
  const setSignIn = useDesk((s) => s.setSignIn);
  const linkWallet = useDesk((s) => s.linkWallet);
  const onLinked = useCallback(
    (provider: WalletKind, address: string, session?: WalletSession) => {
      linkWallet(provider, address, session);
      setSignIn(false);
      toast.success(`${walletName(provider)} connected.`);
      void offerProfile(address);
    },
    [linkWallet, setSignIn],
  );
  return (
    <Modal open={open} title="Connect" onClose={() => setSignIn(false)}>
      <p className="text-xs font-semibold tracking-brand text-azure">WALLET</p>
      <h2 className="mt-2 text-2xl font-semibold tracking-tight">Connect a wallet</h2>
      <p className="mt-2 text-sm leading-relaxed text-mist">
        Connecting does not let this site move your funds. Every transaction still needs your approval. It does not give the site your other accounts, or the ability to move funds on its own.
      </p>
      <ConnectPanel onLinked={onLinked} />
    </Modal>
  );
}

function MarketLoop() {
  const version = useMarket().version;
  const hydrated = useDesk((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated) return;
    const live = marketStore.getSnap();
    const prices: Record<string, number> = {};
    for (const [sym, q] of Object.entries(live.quotes)) prices[sym] = q.priceUsd / live.xrpUsd;
    const due = useDesk.getState().match(prices);
    for (const row of due) toast.message(`${row.symbol} ${row.side} is ready. Pay ${formatXrp(row.feeXrp, 6)} XRP to settle.`);
  }, [version, hydrated]);
  return null;
}

function JoeyPopup() {
  const [popup, setPopup] = useState(false);
  useEffect(() => {
    setPopup(isJoeyPopup());
  }, []);
  if (!popup) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-canvas p-6 text-center">
      <div>
        <p className="text-xs font-semibold tracking-brand text-azure">JOEY</p>
        <h1 className="mt-2 text-xl font-semibold">Wallet window</h1>
        <p className="mt-2 max-w-sm text-sm text-mist">Approve the request in Joey. This window does not move funds on its own. You can close it after Joey finishes.</p>
      </div>
    </div>
  );
}
