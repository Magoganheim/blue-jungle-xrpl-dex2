import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { formatXrp, shortAddr } from "@/lib/format";
import { loadCollection, loadHeld, loadNft, listNftCollections, listNftSwaps, recordNftSwap, collectionCovers, type NftCollection, type NftItem, type NftOffer, type NftSwap } from "@/lib/nfts";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { submitConnectedList } from "@/lib/wallets";

type Tab = "market" | "auction" | "p2p" | "yours";
const RIPPLE_EPOCH = 946684800;
const TF_SELL = 1;

export function NftPage() {
  const linked = useDesk((s) => s.linked);
  const [tab, setTab] = useState<Tab>("market");
  const [issuer, setIssuer] = useState("");
  const [taxon, setTaxon] = useState("");
  const [nftId, setNftId] = useState("");
  const [items, setItems] = useState<NftItem[]>([]);
  const [one, setOne] = useState<NftItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState("");
  const [collections, setCollections] = useState<NftCollection[]>([]);
  const [colPage, setColPage] = useState(0);
  const [colPages, setColPages] = useState(1);
  const [colTotal, setColTotal] = useState(0);
  const [colLoading, setColLoading] = useState(false);
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [colTried, setColTried] = useState(false);
  const [picked, setPicked] = useState<NftCollection | null>(null);
  const [priceCap, setPriceCap] = useState("");
  const [rankCap, setRankCap] = useState("");
  const [itemMarker, setItemMarker] = useState("");
  const [held, setHeld] = useState<NftItem[]>([]);

  useEffect(() => {
    if (tab !== "market" || collections.length > 0 || colLoading || colTried) return;
    void moreCollections(1);
  }, [tab, collections.length, colLoading, colTried]);

  useEffect(() => {
    if (tab !== "yours") return;
    if (!linked) {
      setItems([]);
      return;
    }
    let on = true;
    setLoading(true);
    void loadHeld({ data: { account: linked.address } })
      .then((res) => {
        if (on) setItems(res.items);
      })
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not read this wallet's NFTs."))
      .finally(() => {
        if (on) setLoading(false);
      });
    return () => {
      on = false;
    };
  }, [tab, linked]);

  useEffect(() => {
    if (!linked) {
      setHeld([]);
      return;
    }
    let on = true;
    void loadHeld({ data: { account: linked.address } })
      .then((res) => {
        if (on) setHeld(res.items);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [linked]);

  useEffect(() => {
    const openSaved = (consume: boolean) => {
      const row = readTrendingPick();
      if (!row) return;
      if (consume) sessionStorage.removeItem(NFT_PICK_KEY);
      setTab("market");
      setPriceCap("");
      setRankCap("");
      void openCollection(row, { price: "", rank: "" });
    };
    openSaved(false);
    const clear = window.setTimeout(() => sessionStorage.removeItem(NFT_PICK_KEY), 50);
    const onPick = () => {
      openSaved(false);
      window.setTimeout(() => sessionStorage.removeItem(NFT_PICK_KEY), 50);
    };
    window.addEventListener(NFT_PICK_EVENT, onPick);
    return () => {
      window.clearTimeout(clear);
      window.removeEventListener(NFT_PICK_EVENT, onPick);
    };
  }, []);

  async function moreCollections(page: number, queryText = activeQuery) {
    setColTried(true);
    setColLoading(true);
    try {
      const res = await listNftCollections({ data: { page, query: queryText } });
      setCollections((cur) => {
        const next = page === 1 ? [] : cur;
        const seen = new Set(next.map((row) => `${row.issuer}:${row.taxon}`));
        return [...next, ...res.collections.filter((row) => !seen.has(`${row.issuer}:${row.taxon}`))];
      });
      setColPage(res.page);
      setColPages(res.pages);
      setColTotal(res.total);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load collections.");
    } finally {
      setColLoading(false);
    }
  }

  function findCollections(event: FormEvent) {
    event.preventDefault();
    const next = query.trim();
    setActiveQuery(next);
    setCollections([]);
    void moreCollections(1, next);
  }

  async function openCollection(row: NftCollection, opts?: { marker?: string; append?: boolean; price?: string; rank?: string }) {
    const priceText = opts?.price ?? priceCap;
    const rankText = opts?.rank ?? rankCap;
    const maxPrice = Number(priceText);
    const maxRank = Number(rankText);
    setPicked(row);
    setIssuer(row.issuer);
    setTaxon(String(row.taxon));
    setLoading(true);
    setOpen("");
    if (!opts?.append) {
      setItems([]);
      setItemMarker("");
    }
    try {
      const res = await loadCollection({
        data: {
          issuer: row.issuer,
          taxon: String(row.taxon),
          slug: row.slug,
          biddsId: row.biddsId,
          maxPrice: Number.isFinite(maxPrice) && maxPrice > 0 ? maxPrice : 0,
          maxRank: Number.isFinite(maxRank) && maxRank > 0 ? maxRank : 0,
          marker: opts?.marker ?? "",
        },
      });
      setItems((cur) => {
        const next = opts?.append ? cur : [];
        const seen = new Set(next.map((item) => item.id));
        return [...next, ...res.items.filter((item) => !seen.has(item.id))];
      });
      setItemMarker(res.marker ?? "");
      if (!opts?.append && !res.items.length) {
        toast.error(priceText || rankText ? "Nothing matched that floor or rarity." : "That collection has no NFTs on the ledger.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that collection.");
    } finally {
      setLoading(false);
    }
  }

  function searchInside(event: FormEvent) {
    event.preventDefault();
    if (!picked) return;
    void openCollection(picked, { price: priceCap, rank: rankCap });
  }

  async function searchCollection(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setOne(null);
    try {
      const res = await loadCollection({ data: { issuer, taxon } });
      setItems(res.items);
      if (!res.items.length) toast.error("That issuer has no NFTs on the ledger.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that collection.");
    } finally {
      setLoading(false);
    }
  }

  async function searchOne(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    try {
      const res = await loadNft({ data: { nftId } });
      setOne(res.item);
      if (!res.item) toast.error("That NFT is not on the ledger.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that NFT.");
    } finally {
      setLoading(false);
    }
  }

  const shown = tab === "market" && picked ? items : tab === "market" ? items.filter((item) => item.sell || item.valueXrp > 0) : items;

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-5">
      <p className="text-sm font-semibold tracking-tight text-azure">trade without monkey business</p>
      <h1 className="mt-1 text-lg font-semibold tracking-tight">NFTs</h1>
      <p className="mt-1 max-w-xl text-sm text-mist">
        Collections and images come from xrp.cafe, bidds.com, and nft.firstledger.net. Open one to see each NFT, its image, and its XRP value. From the market you can buy, place an XRP offer, or propose an NFT-for-NFT trade. Every move waits for your wallet.
      </p>
      <div className="mt-4 flex gap-1 overflow-x-auto">
        {(
          [
            ["market", "Market"],
            ["auction", "Auction"],
            ["p2p", "Peer to peer"],
            ["yours", "Yours"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn("h-9 shrink-0 border px-3 text-sm font-medium", tab === id ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist")}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "market" && !picked ? (
        <CollectionList
          rows={collections}
          total={colTotal}
          page={colPage}
          pages={colPages}
          loading={colLoading}
          query={query}
          activeQuery={activeQuery}
          onQuery={setQuery}
          onSearch={(event) => findCollections(event)}
          onOpen={(row) => {
            setPriceCap("");
            setRankCap("");
            void openCollection(row, { price: "", rank: "" });
          }}
          onMore={() => void moreCollections(colPage + 1)}
        />
      ) : tab === "p2p" ? (
        <form onSubmit={(event) => void searchOne(event)} className="mt-4 grid gap-2 border border-line bg-paper p-3 sm:grid-cols-[1fr_auto]">
          <input
            value={nftId}
            onChange={(e) => setNftId(e.target.value.trim())}
            placeholder="NFT ID"
            aria-label="NFT ID"
            className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
          />
          <Button type="submit" disabled={loading}>
            {loading ? "Opening…" : "Open NFT"}
          </Button>
        </form>
      ) : tab === "yours" ? (
        <p className="mt-4 text-sm text-mist">{linked ? "NFTs this wallet holds." : "Connect a wallet to see the NFTs it holds."}</p>
      ) : tab === "auction" ? (
        <form onSubmit={(event) => void searchCollection(event)} className="mt-4 grid gap-2 border border-line bg-paper p-3 sm:grid-cols-[1fr_8rem_auto]">
          <input
            value={issuer}
            onChange={(e) => setIssuer(e.target.value.trim())}
            placeholder="Issuer address"
            aria-label="Issuer address"
            className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
          />
          <input
            value={taxon}
            onChange={(e) => setTaxon(e.target.value.replace(/\D/g, ""))}
            placeholder="Taxon"
            aria-label="Taxon"
            inputMode="numeric"
            className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
          />
          <Button type="submit" disabled={loading}>
            {loading ? "Opening…" : "Open collection"}
          </Button>
        </form>
      ) : null}

      {tab === "market" && picked ? (
        <div className="mt-4">
          <button type="button" onClick={() => { setPicked(null); setItemMarker(""); sessionStorage.removeItem(NFT_PICK_KEY); }} className="text-sm font-semibold text-azure">
            All collections
          </button>
          <p className="mt-2 font-semibold">{picked.name}</p>
          <p className="text-xs text-mist">
            Floor {picked.floorXrp > 0 ? `${formatXrp(picked.floorXrp)} XRP` : "—"}
            {picked.sources.length ? ` · ${picked.sources.join(" · ")}` : ""}
          </p>
          <form onSubmit={searchInside} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
            <input
              value={priceCap}
              onChange={(e) => setPriceCap(e.target.value.replace(/[^0-9.]/g, ""))}
              placeholder="Max price, XRP"
              aria-label="Maximum price in XRP"
              inputMode="decimal"
              className="h-10 border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            />
            <input
              value={rankCap}
              onChange={(e) => setRankCap(e.target.value.replace(/\D/g, ""))}
              placeholder="Max rarity rank"
              aria-label="Maximum rarity rank, 1 is rarest"
              inputMode="numeric"
              className="h-10 border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            />
            <Button type="submit" disabled={loading}>
              {loading ? "Searching…" : "Search"}
            </Button>
          </form>
          <p className="mt-1 text-xs text-faint">Leave a box empty to skip it. Rank 1 is the rarest. Open an NFT to buy it, place an XRP offer, or propose a trade.</p>
        </div>
      ) : null}

      {linked && (tab === "p2p" || tab === "yours") ? <SwapInbox account={linked.address} held={held} /> : null}

      {tab === "market" && !picked ? null : loading && items.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Reading the ledger…</p>
      ) : tab === "p2p" ? (
        one ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            <NftCard item={one} tab={tab} held={held} open onToggle={() => undefined} />
          </ul>
        ) : (
          <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Paste an NFT ID to offer it to one address, bid that holder, or propose an NFT-for-NFT trade.</p>
        )
      ) : shown.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
          {tab === "market" && items.length > 0 ? "None of these have an image or an XRP value yet." : "Nothing to show yet."}
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((item) => (
            <NftCard key={item.id} item={item} tab={tab} held={held} open={open === item.id} onToggle={() => setOpen((cur) => (cur === item.id ? "" : item.id))} />
          ))}
        </ul>
      )}
      {tab === "market" && picked && itemMarker ? (
        <Button className="mt-3" disabled={loading} onClick={() => void openCollection(picked, { marker: itemMarker, append: true })}>
          {loading ? "Loading…" : "More NFTs"}
        </Button>
      ) : null}
    </div>
  );
}

function CollectionList({
  rows,
  total,
  page,
  pages,
  loading,
  query,
  activeQuery,
  onQuery,
  onSearch,
  onOpen,
  onMore,
}: {
  rows: NftCollection[];
  total: number;
  page: number;
  pages: number;
  loading: boolean;
  query: string;
  activeQuery: string;
  onQuery: (value: string) => void;
  onSearch: (event: FormEvent) => void;
  onOpen: (row: NftCollection) => void;
  onMore: () => void;
}) {
  const shown = rows;
  const [images, setImages] = useState<Record<string, string>>({});
  const missing = shown
    .map((row) => row.nftId)
    .filter((id) => id && images[id] == null)
    .slice(0, 24)
    .join(",");
  useEffect(() => {
    if (!missing) return;
    let on = true;
    void collectionCovers({ data: { ids: missing.split(",") } })
      .then((res) => {
        if (on) setImages((cur) => ({ ...cur, ...res.images }));
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [missing]);
  return (
    <div className="mt-4">
      <form onSubmit={onSearch} className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">{activeQuery ? `Results for “${activeQuery}”` : "Trending"}</p>
          <p className="text-xs text-mist">{total > 0 ? `${total.toLocaleString("en-US")} collections` : "Collections on the XRP Ledger"}</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Search collections"
            aria-label="Search collections"
            className="h-10 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure sm:w-64"
          />
          <Button type="submit" disabled={loading}>
            Search
          </Button>
        </div>
      </form>
      {loading && rows.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Loading collections…</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
          {activeQuery ? "No collection matched that search." : "No collections came back."}
        </p>
      ) : (
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((row) => (
            <li key={`${row.issuer}:${row.taxon}`}>
              <button type="button" onClick={() => onOpen(row)} className="block w-full border border-line bg-paper text-left hover:bg-canvas">
                <span className="grid aspect-square place-items-center overflow-hidden bg-ice text-sm font-semibold text-azure">
                  <CoverArt image={row.image || images[row.nftId] || ""} fallback={row.name.slice(0, 2)} />
                </span>
                <span className="block px-3 py-2">
                  <span className="flex items-center gap-1">
                    <span className="truncate font-semibold">{row.name}</span>
                    {row.verified ? <span className="shrink-0 text-xs text-azure">✓</span> : null}
                  </span>
                  <span className="mt-1 block text-xs text-mist">
                    Floor: <span className="num text-ink">{row.floorXrp > 0 ? `${formatXrp(row.floorXrp)} XRP` : "—"}</span>
                  </span>
                  <span className="block text-xs text-mist">
                    24hr Vol: <span className="num text-ink">{xrpCompact(row.volumeXrp)}</span>
                  </span>
                  {row.sources.length ? <span className="mt-1 block truncate text-2xs text-faint">{row.sources.join(" · ")}</span> : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 0 && page < pages ? (
        <Button className="mt-3" disabled={loading} onClick={onMore}>
          {loading ? "Loading…" : `More collections · ${rows.length.toLocaleString("en-US")} of ${total.toLocaleString("en-US")}`}
        </Button>
      ) : rows.length > 0 ? (
        <p className="mt-3 text-xs text-faint">All {total.toLocaleString("en-US")} collections are loaded.</p>
      ) : null}
    </div>
  );
}

const NFT_PICK_KEY = "jungle-nft-open";
const NFT_PICK_EVENT = "jungle-nft-open";

export function NftTrendTape() {
  const [rows, setRows] = useState<NftCollection[]>([]);
  useEffect(() => {
    let on = true;
    void listNftCollections({ data: { page: 1, query: "" } })
      .then((res) => {
        if (!on) return;
        const top = [...res.collections].sort((a, b) => b.volumeXrp - a.volumeXrp || b.floorXrp - a.floorXrp).filter((row) => row.volumeXrp > 0).slice(0, 16);
        setRows(top);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, []);
  if (!rows.length) return null;
  let loop = rows;
  while (loop.length < 8) loop = [...loop, ...rows];
  const track = [...loop, ...loop];
  return (
    <div className="flex h-8 items-stretch overflow-hidden border-t border-line bg-paper">
      <div className="z-10 flex shrink-0 items-center whitespace-nowrap border-r border-line bg-ice px-2 text-2xs font-semibold text-azure">
        Trending NFTs
      </div>
      <div className="trend-tape min-w-0 flex-1">
        <div className="trend-track flex h-full w-max">
          {track.map((row, index) => {
            const copy = index >= loop.length;
            return (
              <Link
                key={`${row.issuer}-${row.taxon}-${index}`}
                to="/nfts"
                tabIndex={copy ? -1 : undefined}
                aria-hidden={copy || undefined}
                onClick={() => {
                  sessionStorage.setItem(NFT_PICK_KEY, JSON.stringify(row));
                  window.dispatchEvent(new Event(NFT_PICK_EVENT));
                }}
                className="flex shrink-0 items-center gap-1.5 border-r border-line px-2.5 hover:bg-ice"
              >
                <NftThumb image={row.image} fallback={row.name.slice(0, 2)} />
                <span className="max-w-36 truncate text-xs font-semibold">{row.name}</span>
                {row.floorXrp > 0 ? <span className="num text-2xs text-mist">{formatXrp(row.floorXrp)}</span> : null}
                <span className="num text-2xs text-faint">{xrpCompact(row.volumeXrp)}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function readTrendingPick(): NftCollection | null {
  try {
    const raw = sessionStorage.getItem(NFT_PICK_KEY);
    if (!raw) return null;
    const row = JSON.parse(raw) as NftCollection;
    if (!row || typeof row.issuer !== "string" || !/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(row.issuer)) return null;
    if (!Number.isFinite(Number(row.taxon))) return null;
    return row;
  } catch {
    return null;
  }
}

function NftThumb({ image, fallback }: { image: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  const src = artSrc(image);
  if (!src || failed) return <span className="grid size-5 shrink-0 place-items-center bg-ice text-[8px] font-semibold text-azure">{fallback}</span>;
  return <img src={src} alt="" className="size-5 shrink-0 object-cover" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

function CoverArt({ image, fallback }: { image: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  const src = artSrc(image);
  if (!src || failed) return fallback;
  return <img src={src} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

function artSrc(image: string) {
  const text = image.trim();
  if (text.startsWith("ipfs://")) {
    const path = text.slice(7).replace(/^ipfs\//, "");
    return path ? `https://ipfs.io/ipfs/${path}` : "";
  }
  const name = text.match(/cdn\.xrp\.cafe\/([a-z0-9-]+\.webp)/i)?.[1];
  if (!name) return text.startsWith("http://") || text.startsWith("https://") ? text : "";
  const path = `/cafe-img?id=${encodeURIComponent(name)}`;
  if (typeof window === "undefined") return path;
  const prefix = previewPathPrefix(window.location.hostname, window.location.pathname);
  return prefix ? `${prefix}${path}` : path;
}

function xrpCompact(n: number) {
  if (!(n > 0)) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M XRP`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K XRP`;
  return `${formatXrp(n)} XRP`;
}

function NftCard({ item, tab, held, open, onToggle }: { item: NftItem; tab: Tab; held: NftItem[]; open: boolean; onToggle: () => void }) {
  return (
    <li className="border border-line bg-paper">
      <button type="button" onClick={onToggle} className="block w-full text-left">
        <NftArt item={item} />
        <div className="px-3 py-2">
          <p className="truncate font-semibold">{item.name || `#${item.serial || "NFT"}`}</p>
          <p className="mt-0.5 text-2xs text-mist">
            {item.rarityRank > 0 ? `Rarity rank ${item.rarityRank.toLocaleString("en-US")}` : "Rarity —"}
            {item.royaltyPct > 0 ? ` · royalty ${item.royaltyPct}%` : ""}
          </p>
          <p className="num mt-1 text-sm">{item.valueXrp > 0 ? `${formatXrp(item.valueXrp)} XRP` : item.sell ? `${formatXrp(item.sell.xrp)} XRP` : "No XRP price"}</p>
        </div>
      </button>
      {open ? <NftDesk item={item} tab={tab} held={held} /> : null}
    </li>
  );
}

function NftArt({ item }: { item: NftItem }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid aspect-square place-items-center bg-ice text-sm font-semibold text-azure">
      {item.image && !failed ? (
        <img src={artSrc(item.image)} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        `#${item.serial || item.id.slice(0, 4)}`
      )}
    </div>
  );
}

function NftDesk({ item, tab, held }: { item: NftItem; tab: Tab; held: NftItem[] }) {
  const { me, busy, submitTxs } = useNftTx();
  const [live, setLive] = useState(item);
  const [price, setPrice] = useState("");
  const [peer, setPeer] = useState("");
  const [hours, setHours] = useState("24");
  const mineNow = me !== "" && me === (live.owner || item.owner);

  useEffect(() => {
    setLive(item);
    let on = true;
    void loadNft({ data: { nftId: item.id } })
      .then((res) => {
        if (!on || !res.item) return;
        setLive((cur) => ({
          ...cur,
          owner: res.item?.owner || cur.owner,
          sell: res.item?.sell ?? cur.sell,
          bids: res.item?.bids ?? cur.bids,
          yours: res.item?.yours?.length ? res.item.yours : cur.yours,
          royaltyPct: res.item?.royaltyPct || cur.royaltyPct,
        }));
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [item]);

  async function send(tx: { TransactionType: string } & Record<string, unknown>, done: string) {
    const hashes = await submitTxs([tx]);
    if (hashes) toast.success(done);
  }

  function buy(offer: NftOffer) {
    if (offer.owner === me) {
      toast.error("That offer is already yours.");
      return;
    }
    void send({ TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenSellOffer: offer.id }, "Buy is in your wallet.");
  }

  function acceptBid(offer: NftOffer) {
    if (!mineNow) {
      toast.error("Only the holder can accept a bid.");
      return;
    }
    void send({ TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenBuyOffer: offer.id }, "Accept is in your wallet.");
  }

  function listSell(expiry: boolean) {
    const drops = xrpDrops(price);
    if (!drops) {
      toast.error("Enter a price in XRP.");
      return;
    }
    if (!mineNow) {
      toast.error("Only the holder can list this NFT.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Flags: TF_SELL,
        ...(expiry ? { Expiration: rippleHours(hours) } : {}),
      },
      expiry ? "Buy-now is in your wallet." : "Listing is in your wallet.",
    );
  }

  function bid() {
    const drops = xrpDrops(price);
    if (!drops) {
      toast.error("Enter a bid in XRP.");
      return;
    }
    if (mineNow) {
      toast.error("You already hold this NFT.");
      return;
    }
    if (!live.owner) {
      toast.error("The holder is not on this record yet.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: live.owner,
        Destination: live.owner,
        Expiration: rippleHours(hours),
      },
      "Bid is in your wallet.",
    );
  }

  function marketOffer() {
    const drops = xrpDrops(price);
    if (!drops) {
      toast.error("Enter a price in XRP.");
      return;
    }
    if (mineNow) {
      listSell(false);
      return;
    }
    if (!live.owner) {
      toast.error("The holder is not on this record yet.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: live.owner,
      },
      "Offer is in your wallet.",
    );
  }

  function p2p(sell: boolean) {
    const dest = peer.trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(dest)) {
      toast.error("Enter the other wallet address.");
      return;
    }
    if (dest === me) {
      toast.error("That address is this wallet.");
      return;
    }
    if (sell) {
      if (!mineNow) {
        toast.error("Only the holder can offer this NFT.");
        return;
      }
      const drops = price.trim() === "" || Number(price) === 0 ? "0" : xrpDrops(price);
      if (drops == null) {
        toast.error("Enter a price in XRP, or 0 to transfer it.");
        return;
      }
      void send(
        { TransactionType: "NFTokenCreateOffer", Account: me, NFTokenID: item.id, Amount: drops, Flags: TF_SELL, Destination: dest },
        "Peer offer is in your wallet.",
      );
      return;
    }
    const drops = xrpDrops(price);
    if (!drops) {
      toast.error("Enter a bid in XRP.");
      return;
    }
    if (!live.owner || dest !== live.owner) {
      toast.error("A bid can only name the current holder.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: live.owner,
        Destination: live.owner,
      },
      "Peer bid is in your wallet.",
    );
  }

  const ownOffers = live.yours.filter((offer) => offer.owner === me);
  const holdIds = new Set(held.map((row) => row.id));
  if (mineNow) holdIds.add(item.id);

  return (
    <div className="border-t border-line bg-canvas px-3 py-3">
      <p className="break-all text-2xs text-faint">{item.id}</p>
      {tab === "market" && live.sell && live.sell.owner !== me ? (
        <Button className="mt-3 w-full" disabled={busy} onClick={() => buy(live.sell!)}>
          {busy ? "Waiting for your wallet…" : `Buy for ${formatXrp(live.sell.xrp)} XRP`}
        </Button>
      ) : null}
      {tab === "market" ? (
        <>
          {live.bids.slice(0, 3).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className="num">
                Offer {formatXrp(offer.xrp)} XRP
                <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
              </span>
              {mineNow ? (
                <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                  Accept
                </button>
              ) : null}
            </div>
          ))}
          <Amount value={price} onChange={setPrice} label={mineNow ? "Sell price, XRP" : "Your offer, XRP"} />
          <Button className="mt-3 w-full" disabled={busy} onClick={marketOffer}>
            {busy ? "Waiting for your wallet…" : mineNow ? "Sign sell offer" : "Sign offer"}
          </Button>
          <SwapForm item={live} held={held} mine={mineNow} locked />
        </>
      ) : null}
      {tab === "auction" ? (
        <>
          <p className="mt-2 text-xs text-mist">A bid expires. Buy now is a sell offer that expires. The holder accepts a bid.</p>
          {live.bids.slice(0, 4).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className="num">
                {formatXrp(offer.xrp)} XRP
                <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
              </span>
              {mineNow ? (
                <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                  Accept
                </button>
              ) : null}
            </div>
          ))}
          <Amount value={price} onChange={setPrice} label={mineNow ? "Buy-now price, XRP" : "Your bid, XRP"} />
          <HourPick hours={hours} onChange={setHours} />
          <Button className="mt-3 w-full" disabled={busy} onClick={() => (mineNow ? listSell(true) : bid())}>
            {busy ? "Waiting for your wallet…" : mineNow ? "Sign buy now" : "Sign bid"}
          </Button>
        </>
      ) : null}
      {tab === "p2p" ? (
        <>
          <label className="mt-3 block text-xs text-mist">
            Other wallet
            <input
              value={peer}
              onChange={(e) => setPeer(e.target.value.trim())}
              placeholder="r..."
              className="mt-1 h-11 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            />
          </label>
          <Amount value={price} onChange={setPrice} label="Price, XRP (0 transfers it)" />
          <div className="mt-3 grid grid-cols-2 gap-1">
            <Button disabled={busy} onClick={() => p2p(true)}>
              Offer to them
            </Button>
            <Button disabled={busy} onClick={() => p2p(false)}>
              Bid for holder
            </Button>
          </div>
          <SwapForm item={live} held={held} mine={mineNow} locked={false} />
        </>
      ) : null}
      {tab === "yours" && mineNow ? (
        <>
          <Amount value={price} onChange={setPrice} label="Sell price, XRP" />
          <Button className="mt-3 w-full" disabled={busy} onClick={() => listSell(false)}>
            {busy ? "Waiting for your wallet…" : "Sign sell offer"}
          </Button>
          {live.bids.slice(0, 3).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between text-sm">
              <span className="num">Bid {formatXrp(offer.xrp)} XRP</span>
              <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                Accept
              </button>
            </div>
          ))}
        </>
      ) : null}
      {ownOffers.length > 0 ? (
        <div className="mt-3">
          {ownOffers.map((offer) => (
            <button
              key={offer.id}
              type="button"
              className="mt-1 block text-xs font-semibold text-azure"
              onClick={() => void send({ TransactionType: "NFTokenCancelOffer", Account: me, NFTokenOffers: [offer.id] }, "Cancel is in your wallet.")}
            >
              Cancel your {offer.sell ? "sell" : "bid"} of {formatXrp(offer.xrp)} XRP
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

const NFT_HEX = /^[A-F0-9]{64}$/;
const CLASSIC = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

function useNftTx() {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const [busy, setBusy] = useState(false);
  async function submitTxs(txs: Array<{ TransactionType: string } & Record<string, unknown>>) {
    if (!linked) {
      setSignIn(true);
      return null;
    }
    setBusy(true);
    try {
      toast("Open your wallet and approve this NFT transaction.");
      return await submitConnectedList(linked.provider, linked.address, txs, { userToken: linked.userToken, appId: linked.appId, topic: linked.topic });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The NFT transaction was not submitted.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { me: linked?.address ?? "", busy, submitTxs };
}

function txHash(hashes: string[] | null, index: number) {
  const hash = String(hashes?.[index] ?? "").trim().toUpperCase().replace(/^0X/, "");
  return NFT_HEX.test(hash) ? hash : "";
}

function memoHex(text: string) {
  return Array.from(text).map((ch) => ch.charCodeAt(0).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function useSwaps(nftId: string, account: string) {
  const [swaps, setSwaps] = useState<NftSwap[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!nftId && !account) return;
    let on = true;
    void listNftSwaps({ data: { nftId, account } })
      .then((res) => {
        if (on) setSwaps(res.swaps);
      })
      .catch((error) => {
        if (on) toast.error(error instanceof Error ? error.message : "Could not read NFT trades.");
      });
    return () => {
      on = false;
    };
  }, [nftId, account, tick]);
  return { swaps, reload: () => setTick((n) => n + 1) };
}

function SwapForm({ item, held, mine, locked }: { item: NftItem; held: NftItem[]; mine: boolean; locked: boolean }) {
  const { me, busy, submitTxs } = useNftTx();
  const [give, setGive] = useState("");
  const [want, setWant] = useState("");
  const { swaps, reload } = useSwaps(item.id, "");
  const holdIds = new Set(held.map((row) => row.id));
  if (mine) holdIds.add(item.id);
  const giveValue = locked && mine ? item.id : give;
  const wantValue = locked && !mine ? item.id : want;

  useEffect(() => {
    setGive(mine ? item.id : "");
    setWant(mine ? "" : item.id);
  }, [item.id, mine]);

  useEffect(() => {
    if (mine || give) return;
    const next = held.find((row) => row.id !== item.id);
    if (next) setGive(next.id);
  }, [give, held, item.id, mine]);

  async function propose() {
    const giveId = giveValue.trim().toUpperCase();
    const wantId = wantValue.trim().toUpperCase();
    if (!NFT_HEX.test(giveId) || !NFT_HEX.test(wantId)) {
      toast.error("Each NFT ID is 64 hex characters.");
      return;
    }
    if (giveId === wantId) {
      toast.error("Pick two different NFTs.");
      return;
    }
    let dest = wantId === item.id && CLASSIC.test(item.owner) ? item.owner : "";
    if (!dest) {
      try {
        const res = await loadNft({ data: { nftId: wantId } });
        dest = res.item?.owner ?? "";
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not read that NFT.");
        return;
      }
    }
    if (!CLASSIC.test(dest)) {
      toast.error("That NFT has no holder on the ledger yet.");
      return;
    }
    if (dest === me) {
      toast.error("You already hold the NFT you asked for.");
      return;
    }
    const hashes = await submitTxs([
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: giveId,
        Amount: "0",
        Flags: TF_SELL,
        Destination: dest,
        Expiration: rippleHours("168"),
        Memos: [{ Memo: { MemoType: memoHex("nft-swap"), MemoData: memoHex(wantId) } }],
      },
    ]);
    if (!hashes) return;
    const hash = txHash(hashes, 0);
    if (!hash) {
      toast.error("The wallet submitted the offer, but it was not filed. Cancel the 0 XRP offer if you do not want it up.");
      return;
    }
    try {
      await recordNftSwap({ data: { hash } });
      toast.success("Trade offer is on the ledger. They have to offer their NFT back.");
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The offer was submitted, but the trade was not filed. Cancel the 0 XRP offer if you do not want it up.");
    }
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-semibold">NFT for NFT</p>
      <p className="mt-1 text-xs text-mist">Your NFT is offered only to their address, for 0 XRP, for 7 days. They offer theirs only to you. Both wallets approve. This is not one atomic swap.</p>
      {locked && mine ? (
        <p className="mt-2 text-xs text-mist">You give this NFT.</p>
      ) : (
        <>
          <label className="mt-2 block text-xs text-mist">
            NFT you give
            <input
              value={giveValue}
              onChange={(e) => setGive(e.target.value.trim().toUpperCase())}
              placeholder="64 hex NFT ID"
              aria-label="NFT you give"
              className="mt-1 h-11 w-full border border-line bg-paper px-3 text-xs outline-none focus:border-azure"
            />
          </label>
          {held.length > 0 ? (
            <select
              value={held.some((row) => row.id === giveValue) ? giveValue : ""}
              onChange={(e) => setGive(e.target.value)}
              aria-label="Choose an NFT you hold"
              className="mt-1 h-11 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            >
              <option value="">Choose one you hold</option>
              {held.filter((row) => row.id !== wantValue).map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name || shortAddr(row.id)}
                </option>
              ))}
            </select>
          ) : null}
        </>
      )}
      {locked && !mine ? (
        <p className="mt-2 text-xs text-mist">You want this NFT.</p>
      ) : (
        <label className="mt-2 block text-xs text-mist">
          NFT you want
          <input
            value={wantValue}
            onChange={(e) => setWant(e.target.value.trim().toUpperCase())}
            placeholder="64 hex NFT ID"
            aria-label="NFT you want"
            className="mt-1 h-11 w-full border border-line bg-paper px-3 text-xs outline-none focus:border-azure"
          />
        </label>
      )}
      <Button className="mt-3 w-full" disabled={busy} onClick={() => void propose()}>
        {busy ? "Waiting for your wallet…" : "Propose trade"}
      </Button>
      <SwapList swaps={swaps} holdIds={holdIds} onChanged={reload} />
    </div>
  );
}

function SwapList({ swaps, holdIds, onChanged }: { swaps: NftSwap[]; holdIds: Set<string>; onChanged: () => void }) {
  const { me, busy, submitTxs } = useNftTx();
  if (!swaps.length) return null;

  async function cancel(swap: NftSwap) {
    const hashes = await submitTxs([{ TransactionType: "NFTokenCancelOffer", Account: me, NFTokenOffers: [swap.offerId] }]);
    if (!hashes) return;
    toast.success("Cancel is in your wallet.");
    onChanged();
  }

  async function take(swap: NftSwap) {
    if (me !== swap.toAddress) {
      toast.error("Only the wallet they named can take this trade.");
      return;
    }
    const giveBack = holdIds.has(swap.toNft);
    const txs: Array<{ TransactionType: string } & Record<string, unknown>> = [
      { TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenSellOffer: swap.offerId },
    ];
    if (giveBack) {
      txs.push({
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: swap.toNft,
        Amount: "0",
        Flags: TF_SELL,
        Destination: swap.fromAddress,
        Expiration: rippleHours("168"),
        Memos: [{ Memo: { MemoType: memoHex("nft-swap"), MemoData: memoHex(swap.fromNft) } }],
      });
    }
    const hashes = await submitTxs(txs);
    if (!hashes) return;
    if (giveBack) {
      const hash = txHash(hashes, 1) || txHash(hashes, 0);
      if (!hash) {
        toast.error("Their NFT was accepted. The return offer was not filed.");
        onChanged();
        return;
      }
      try {
        await recordNftSwap({ data: { hash } });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Their NFT was accepted. The return offer was not filed.");
        onChanged();
        return;
      }
    }
    toast.success(giveBack ? "Trade is in your wallet. They still have to take your NFT." : "Taking their NFT is in your wallet.");
    onChanged();
  }

  return (
    <div className="mt-3">
      {swaps.map((swap) => (
        <div key={swap.offerId} className="mt-2 border border-line bg-paper p-2">
          <p className="text-xs text-mist">
            {swap.fromAddress === me
              ? `You offered ${shortAddr(swap.fromNft)} for ${shortAddr(swap.toNft)}.`
              : `${shortAddr(swap.fromAddress)} offered ${shortAddr(swap.fromNft)} for ${shortAddr(swap.toNft)}.`}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {swap.fromAddress === me ? (
              <Button disabled={busy} onClick={() => void cancel(swap)}>
                Cancel trade
              </Button>
            ) : null}
            {swap.toAddress === me ? (
              <Button disabled={busy} onClick={() => void take(swap)}>
                {busy ? "Waiting for your wallet…" : holdIds.has(swap.toNft) ? "Sign the trade" : "Take their NFT"}
              </Button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function SwapInbox({ account, held }: { account: string; held: NftItem[] }) {
  const { swaps, reload } = useSwaps("", account);
  if (!swaps.length) return null;
  return (
    <div className="mt-4 border border-line bg-canvas p-3">
      <p className="text-sm font-semibold">NFT trades</p>
      <p className="mt-1 text-xs text-mist">A trade offers one NFT only to the other address. Taking it also offers yours back when this wallet still holds it.</p>
      <SwapList swaps={swaps} holdIds={new Set(held.map((row) => row.id))} onChanged={reload} />
    </div>
  );
}

function Amount({ value, onChange, label }: { value: string; onChange: (value: string) => void; label: string }) {
  return (
    <label className="mt-3 block text-xs text-mist">
      {label}
      <input
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        className="num mt-1 h-11 w-full border border-line bg-paper px-3 text-base outline-none focus:border-azure"
      />
    </label>
  );
}

function HourPick({ hours, onChange }: { hours: string; onChange: (value: string) => void }) {
  return (
    <div className="mt-2 grid grid-cols-4 gap-1">
      {["1", "6", "24", "72"].map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} className={cn("h-8 text-xs font-semibold", hours === n ? "bg-azure text-ink" : "bg-ice text-mist")}>
          {n}h
        </button>
      ))}
    </div>
  );
}

function xrpDrops(value: string) {
  const n = Number(value);
  if (!(n > 0) || !Number.isFinite(n)) return null;
  const drops = Math.round(n * 1_000_000);
  if (drops <= 0 || drops > 100_000_000 * 1_000_000) return null;
  return String(drops);
}

function rippleHours(hours: string) {
  const n = Number(hours);
  const span = Number.isFinite(n) && n > 0 ? Math.min(24 * 30, n) : 24;
  return Math.floor(Date.now() / 1000) - RIPPLE_EPOCH + Math.round(span * 3600);
}
