import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { formatXrp, shortAddr } from "@/lib/format";
import { FEE_DEST, TRADE_FEE_DROPS, deskFeeXrp, nftSaleFeeDrops, walletBatch } from "@/lib/fees";
import { loadCollection, loadHeld, loadHeldArt, loadNft, findCollectionNft, listNftCollections, listNftSwaps, collectionCovers, assertNftTrade, openAtomicTrade, finishAtomicTrade, listAtomicTrades, claimAtomicTrade, confirmAtomicTrade, dropAtomicTrade, type NftCollection, type NftItem, type NftOffer, type NftSwap, type NftTrade } from "@/lib/nfts";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { submitConnected, submitConnectedList } from "@/lib/wallets";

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
  const [pieceTab, setPieceTab] = useState<"list" | "find">("list");
  const [pieceQuery, setPieceQuery] = useState("");
  const [found, setFound] = useState<NftItem[]>([]);
  const [finding, setFinding] = useState(false);
  const [findNote, setFindNote] = useState("");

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
      setPieceTab("list");
      setFound([]);
      setFindNote("");
      setPieceQuery("");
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

  async function findPiece(event: FormEvent) {
    event.preventDefault();
    if (!picked) return;
    const query = pieceQuery.trim();
    if (!query) {
      setFound([]);
      setFindNote("Paste a link to the NFT, or its number in this collection.");
      return;
    }
    setFinding(true);
    setFindNote("");
    setFound([]);
    try {
      const res = await findCollectionNft({
        data: { issuer: picked.issuer, taxon: String(picked.taxon), slug: picked.slug, biddsId: picked.biddsId, query },
      });
      setFound(res.items);
      setOpen(res.items.length === 1 ? res.items[0]?.id ?? "" : "");
      if (res.items.length > 1) setFindNote("More than one NFT in this collection uses that number.");
    } catch (error) {
      setFindNote(error instanceof Error ? error.message : "Could not find that NFT.");
    } finally {
      setFinding(false);
    }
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
        Collections and images come from xrp.cafe, bidds.com, and nft.firstledger.net. Open one to see each NFT, its image, and its XRP price. From the market you can buy that price, make an XRP offer, or trade 1 for 1, 2 for 1, or 1 for 2. A marketplace sale adds 0.18% for the desk, capped at 4 XRP, and the creator royalty comes out of the sale price. Trade lists every NFT in your wallet, with its image, under its collection. A 1 for 2 also lists the holder's NFTs the same way. The 0.1 XRP desk fee is in that same transaction. Both sides move, or the ledger keeps every NFT where it is. Every move waits for your wallet.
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
          <div className="mt-3 flex gap-1 overflow-x-auto">
            {(
              [
                ["list", "NFTs"],
                ["find", "Search for NFT"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPieceTab(id)}
                className={cn("h-11 shrink-0 border px-3 text-sm font-medium", pieceTab === id ? "border-azure bg-ice text-ink" : "border-line bg-paper text-mist")}
              >
                {label}
              </button>
            ))}
          </div>
          {pieceTab === "list" ? (
            <>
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
              <p className="mt-1 text-xs text-faint">Leave a box empty to skip it. Rank 1 is the rarest. Open an NFT to buy it, make an offer, or trade NFTs you hold.</p>
            </>
          ) : (
            <>
              <form onSubmit={(event) => void findPiece(event)} className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
                <input
                  value={pieceQuery}
                  onChange={(e) => setPieceQuery(e.target.value)}
                  placeholder="Link or NFT number"
                  aria-label="NFT link or number"
                  className="h-11 border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
                />
                <Button type="submit" disabled={finding}>
                  {finding ? "Searching…" : "Find NFT"}
                </Button>
              </form>
              <p className="mt-1 text-xs text-faint">Paste a link to the NFT you want, or type its number in {picked.name}.</p>
            </>
          )}
        </div>
      ) : null}

      {linked && (tab === "p2p" || tab === "yours") ? <SwapInbox account={linked.address} held={held} /> : null}

      {tab === "market" && picked && pieceTab === "find" ? (
        finding && found.length === 0 ? (
          <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Looking through this collection…</p>
        ) : found.length === 0 ? (
          <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
            {findNote || `Paste a link, or the number of the NFT you want in ${picked.name}.`}
          </p>
        ) : (
          <>
            {findNote ? <p className="mt-3 text-sm text-mist">{findNote}</p> : null}
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {found.map((item) => (
                <NftCard
                  key={item.id}
                  item={item}
                  tab={tab}
                  held={held}
                  collections={collections}
                  open={found.length === 1 || open === item.id}
                  onToggle={() => setOpen((cur) => (cur === item.id ? "" : item.id))}
                />
              ))}
            </ul>
          </>
        )
      ) : tab === "market" && !picked ? null : loading && items.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Reading the ledger…</p>
      ) : tab === "p2p" ? (
        one ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            <NftCard item={one} tab={tab} held={held} collections={collections} open onToggle={() => undefined} />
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
            <NftCard key={item.id} item={item} tab={tab} held={held} collections={collections} open={open === item.id} onToggle={() => setOpen((cur) => (cur === item.id ? "" : item.id))} />
          ))}
        </ul>
      )}
      {tab === "market" && picked && pieceTab === "list" && itemMarker ? (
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

export function queueNftOpen(row: NftCollection) {
  sessionStorage.setItem(NFT_PICK_KEY, JSON.stringify(row));
  window.dispatchEvent(new Event(NFT_PICK_EVENT));
}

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
                onClick={() => queueNftOpen(row)}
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

export function NftThumb({ image, fallback, className }: { image: string; fallback: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = artSrc(image);
  const frame = cn("size-5 shrink-0", className);
  if (!src || failed) return <span className={cn("grid place-items-center bg-ice text-[8px] font-semibold text-azure", frame)}>{fallback}</span>;
  return <img src={src} alt="" className={cn("object-cover", frame)} referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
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

function NftCard({ item, tab, held, collections, open, onToggle }: { item: NftItem; tab: Tab; held: NftItem[]; collections: NftCollection[]; open: boolean; onToggle: () => void }) {
  const marketOpen = open && tab === "market";
  return (
    <li className="border border-line bg-paper">
      <button type="button" onClick={onToggle} className="block w-full text-left">
        <NftArt item={item} />
        {marketOpen ? null : (
          <div className="px-3 py-2">
            <p className="truncate font-semibold">{item.name || `#${item.serial || "NFT"}`}</p>
            <p className="mt-0.5 text-2xs text-mist">
              {item.rarityRank > 0 ? `Rarity rank ${item.rarityRank.toLocaleString("en-US")}` : "Rarity —"}
              {item.royaltyPct > 0 ? ` · royalty ${item.royaltyPct}%` : ""}
            </p>
            <p className="num mt-1 text-sm">{item.valueXrp > 0 ? `${formatXrp(item.valueXrp)} XRP` : item.sell ? `${formatXrp(item.sell.xrp)} XRP` : "No XRP price"}</p>
          </div>
        )}
      </button>
      {open ? <NftDesk item={item} tab={tab} held={held} collections={collections} /> : null}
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

function NftDesk({ item, tab, held, collections }: { item: NftItem; tab: Tab; held: NftItem[]; collections: NftCollection[] }) {
  const { me, busy, submitTxs, lockTrade } = useNftTx();
  const setSignIn = useDesk((s) => s.setSignIn);
  const [live, setLive] = useState(item);
  const [price, setPrice] = useState("");
  const [peer, setPeer] = useState("");
  const [hours, setHours] = useState("24");
  const [offerOpen, setOfferOpen] = useState(false);
  const [tradeOpen, setTradeOpen] = useState(false);
  const [walletNfts, setWalletNfts] = useState<NftItem[]>([]);
  const [walletLabels, setWalletLabels] = useState<Record<string, string>>({});
  const [theirNfts, setTheirNfts] = useState<NftItem[]>([]);
  const [theirLabels, setTheirLabels] = useState<Record<string, string>>({});
  const [wanted, setWanted] = useState<string[]>([]);
  const [shape, setShape] = useState<"11" | "21" | "12">("11");
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletPaging, setWalletPaging] = useState(false);
  const [theirLoading, setTheirLoading] = useState(false);
  const [theirPaging, setTheirPaging] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const walletGen = useRef(0);
  const theirGen = useRef(0);
  const theirFor = useRef("");
  const { swaps, reload } = useSwaps(item.id, "");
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

  useEffect(() => {
    if (!tradeOpen || shape !== "12") return;
    const holder = live.owner;
    if (!CLASSIC.test(holder) || holder === me) return;
    if (theirFor.current === holder) return;
    theirFor.current = holder;
    const gen = theirGen.current + 1;
    theirGen.current = gen;
    setTheirNfts([]);
    setTheirLabels({});
    setWanted([]);
    setTheirLoading(true);
    setTheirPaging(true);
    void loadSide(holder, gen, "theirs");
  }, [tradeOpen, shape, live.owner, me]);

  async function send(tx: { TransactionType: string } & Record<string, unknown>, done: string) {
    const hashes = await submitTxs([tx]);
    if (hashes) toast.success(done);
  }

  function buy(offer: NftOffer) {
    if (offer.owner === me) {
      toast.error("That offer is already yours.");
      return;
    }
    void send(saleTx(me, { TransactionType: "NFTokenAcceptOffer", NFTokenSellOffer: offer.id }, offer.drops), "Buy is in your wallet.");
  }

  function acceptBid(offer: NftOffer) {
    if (offer.drops === TRADE_FEE_DROPS && offer.destination === me) {
      toast.error("That is part of a trade. Sign the trade so your NFT and theirs move together, or nothing moves.");
      return;
    }
    if (!mineNow) {
      toast.error("Only the holder can accept a bid.");
      return;
    }
    void send(saleTx(me, { TransactionType: "NFTokenAcceptOffer", NFTokenBuyOffer: offer.id }, offer.drops), "Accept is in your wallet.");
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

  function openTrade() {
    setOfferOpen(false);
    setTradeOpen((open) => !open);
    if (!me) {
      setSignIn(true);
      return;
    }
    if (walletNfts.length || walletLoading) return;
    const gen = walletGen.current + 1;
    walletGen.current = gen;
    setWalletLoading(true);
    setWalletPaging(true);
    void loadSide(me, gen, "mine");
  }

  async function loadSide(account: string, gen: number, side: "mine" | "theirs") {
    const current = () => (side === "mine" ? walletGen : theirGen).current;
    const setItems = side === "mine" ? setWalletNfts : setTheirNfts;
    const setLabels = side === "mine" ? setWalletLabels : setTheirLabels;
    const setLoading = side === "mine" ? setWalletLoading : setTheirLoading;
    const setPaging = side === "mine" ? setWalletPaging : setTheirPaging;
    try {
      let marker = "";
      const seen = new Set<string>();
      for (let page = 0; page < 20; page += 1) {
        const res = await loadHeld({ data: { account, picker: true, marker } });
        if (current() !== gen) return;
        const fresh = res.items.filter((nft) => {
          if (seen.has(nft.id)) return false;
          seen.add(nft.id);
          return true;
        });
        if (page === 0) setLoading(false);
        if (fresh.length) {
          setItems((cur) => [...cur, ...fresh]);
          void paintArt(fresh, gen, side);
        }
        if (res.labels.length) {
          setLabels((cur) => {
            const next = { ...cur };
            for (const label of res.labels) if (label.name) next[label.key] = label.name;
            return next;
          });
        }
        marker = res.marker;
        if (!marker) break;
      }
    } catch (error) {
      if (current() === gen) {
        if (side === "theirs") theirFor.current = "";
        toast.error(error instanceof Error ? error.message : "Could not read the NFTs in this wallet.");
      }
    } finally {
      if (current() === gen) {
        setLoading(false);
        setPaging(false);
      }
    }
  }

  async function paintArt(nfts: NftItem[], gen: number, side: "mine" | "theirs") {
    const current = () => (side === "mine" ? walletGen : theirGen).current;
    const ids = nfts.filter((nft) => !nft.image).map((nft) => nft.id);
    const byId = new Map(nfts.map((nft) => [nft.id, nft]));
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 24) chunks.push(ids.slice(i, i + 24));
    let cursor = 0;
    async function worker() {
      while (cursor < chunks.length) {
        const chunk = chunks[cursor];
        cursor += 1;
        if (!chunk) return;
        try {
          const quick = await loadHeldArt({ data: { ids: chunk, quick: true } });
          if (current() !== gen) return;
          applyArt(quick.art, byId, side);
          const missing = chunk.filter((id) => !quick.art.some((row) => row.id === id && row.image));
          if (!missing.length) continue;
          const slow = await loadHeldArt({ data: { ids: missing, quick: false } });
          if (current() !== gen) return;
          applyArt(slow.art, byId, side);
        } catch {
          /* The tile still shows the serial if the image does not arrive. */
        }
      }
    }
    await Promise.all([worker(), worker()]);
  }

  function applyArt(art: { id: string; name: string; image: string; collection: string }[], byId: Map<string, NftItem>, side: "mine" | "theirs") {
    const setLabels = side === "mine" ? setWalletLabels : setTheirLabels;
    const setItems = side === "mine" ? setWalletNfts : setTheirNfts;
    const labels: Record<string, string> = {};
    for (const row of art) {
      const nft = byId.get(row.id);
      if (nft && row.collection && !nft.collectionName) labels[`${nft.issuer}:${nft.taxon}`] = row.collection;
    }
    if (Object.keys(labels).length) {
      setLabels((cur) => {
        const next = { ...cur };
        for (const [key, name] of Object.entries(labels)) if (!next[key]) next[key] = name;
        return next;
      });
    }
    setItems((cur) =>
      cur.map((nft) => {
        const row = art.find((item) => item.id === nft.id);
        if (!row) return nft;
        return { ...nft, name: row.name || nft.name, image: row.image || nft.image, collectionName: nft.collectionName || row.collection || undefined };
      }),
    );
  }

  async function sendTrade() {
    const holder = live.owner;
    if (!CLASSIC.test(holder)) {
      toast.error("The holder is not on this record yet.");
      return;
    }
    if (holder === me) {
      toast.error("You already hold this NFT.");
      return;
    }
    const giveNeed = shape === "21" ? 2 : 1;
    const mine = walletNfts.filter((nft) => chosen.includes(nft.id) && nft.id !== item.id);
    if (mine.length !== giveNeed) {
      toast.error(giveNeed === 2 ? "Select 2 NFTs you hold." : "Select 1 NFT you hold.");
      return;
    }
    const wantIds = [item.id];
    if (shape === "12") {
      const extra = theirNfts.find((nft) => nft.id === wanted[0] && nft.id !== item.id);
      if (!extra) {
        toast.error("Select 1 more NFT this holder owns.");
        return;
      }
      wantIds.push(extra.id);
    }
    const ok = await lockTrade(holder, mine.map((nft) => nft.id), wantIds);
    if (!ok) return;
    toast.success("Trade is locked. Nothing is on the ledger until they sign. They cannot take your NFTs without sending theirs. 0.1 XRP goes from you to the desk.");
    setChosen([]);
    setWanted([]);
    reload();
  }

  const ownOffers = live.yours.filter((offer) => offer.owner === me);
  const ask = live.sell && live.sell.xrp > 0 ? live.sell : null;
  const priceXrp = ask ? ask.xrp : live.valueXrp > 0 ? live.valueXrp : item.valueXrp > 0 ? item.valueXrp : 0;
  const canBuy = !!ask && ask.owner !== me && (!ask.destination || ask.destination === me);
  const known = tradeOpen ? walletNfts : walletNfts.length ? walletNfts : held;
  const groups = collectionGroups(known.filter((nft) => nft.id !== item.id), collections, walletLabels);
  const theirGroups = collectionGroups(theirNfts.filter((nft) => nft.id !== item.id), collections, theirLabels);
  const giveCap = shape === "21" ? 2 : 1;
  const giveNeed = giveCap;
  const tradeReady = chosen.length === giveNeed && (shape !== "12" || wanted.length === 1);
  const giveShown = chosen.map((id) => walletNfts.find((nft) => nft.id === id) ?? held.find((nft) => nft.id === id) ?? null);
  const getShown: (NftItem | null)[] = [item];
  if (shape === "12") {
    const extraId = wanted[0];
    getShown.push(extraId ? theirNfts.find((nft) => nft.id === extraId) ?? held.find((nft) => nft.id === extraId) ?? null : null);
  }
  const tradeLabel = shape === "21" ? "Trade 2 for 1" : shape === "12" ? "Trade 1 for 2" : "Trade 1 for 1";
  const tradeNote =
    shape === "21"
      ? "Select 2 NFTs you hold. You give those 2. They give this 1. 0.1 XRP goes from you to the desk in the same transaction. If any NFT cannot move, nothing moves."
      : shape === "12"
        ? "Select 1 NFT you hold, and 1 more this holder owns. You give 1. They give this NFT and that one. 0.1 XRP goes from you to the desk in the same transaction. If any NFT cannot move, nothing moves."
        : "Select 1 NFT you hold. You give that 1. They give this 1. 0.1 XRP goes from you to the desk in the same transaction. If any NFT cannot move, nothing moves.";

  return (
    <div className={tab === "market" ? "px-3 py-3" : "border-t border-line bg-canvas px-3 py-3"}>
      {tab === "market" ? (
        <>
          <p className="num text-sm font-semibold">{priceXrp > 0 ? `${formatXrp(priceXrp)} XRP` : "No XRP price"}</p>
          {priceXrp > 0 ? (
            <p className="mt-1 text-2xs text-mist">
              Desk fee {formatXrp(deskFeeXrp(priceXrp, "sell"))} XRP (0.18%, max 4) goes to rsrrvV8LPFsXdiJeMVK1Vbg9rTP6jjZgpB.
              {item.royaltyPct > 0 ? ` Creator royalty ${royaltyText(item.royaltyPct)}% comes out of the sale price.` : " Creator royalty, when this NFT has one, comes out of the sale price."}
            </p>
          ) : null}
          <Button
            className="mt-2 w-full"
            disabled={busy}
            onClick={() => {
              if (!canBuy || !ask) {
                toast.error(ask?.destination ? "That listing is locked to another wallet." : "This NFT is not listed for an XRP buy.");
                return;
              }
              buy(ask);
            }}
          >
            {busy ? "Waiting for your wallet…" : "Buy"}
          </Button>
          <Button
            className="mt-2 w-full"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setTradeOpen(false);
              setOfferOpen((open) => !open);
            }}
          >
            Offer
          </Button>
          {offerOpen ? (
            <>
              <Amount value={price} onChange={setPrice} label="Your offer, XRP" />
              <Button className="mt-2 w-full" disabled={busy} onClick={marketOffer}>
                {busy ? "Waiting for your wallet…" : "Sign offer"}
              </Button>
              {live.bids.slice(0, 3).map((offer) => (
                <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className="num">
                    {formatXrp(offer.xrp)} XRP
                    <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
                  </span>
                  {mineNow && !(offer.drops === TRADE_FEE_DROPS && offer.destination === me) ? (
                    <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                      Accept · {formatXrp(deskFeeXrp(offer.xrp, "sell"))} fee
                    </button>
                  ) : null}
                </div>
              ))}
            </>
          ) : null}
          <Button className="mt-2 w-full" variant="outline" disabled={busy} onClick={openTrade}>
            Trade
          </Button>
          {tradeOpen ? (
            <div className="mt-2">
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ["11", "1 for 1"],
                    ["21", "2 for 1"],
                    ["12", "1 for 2"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setShape(id);
                      setChosen((cur) => (id === "21" ? cur.slice(0, 2) : cur.slice(0, 1)));
                      if (id !== "12") setWanted([]);
                    }}
                    className={cn("h-11 border text-xs font-semibold", shape === id ? "border-azure bg-azure text-ink" : "border-line bg-paper text-mist")}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <TradePreview give={padSlots(giveShown, giveNeed)} get={padSlots(getShown, shape === "12" ? 2 : 1)} />
              <Button className="mt-2 w-full" disabled={busy || !tradeReady} onClick={() => void sendTrade()}>
                {busy ? "Waiting for your wallet…" : tradeLabel}
              </Button>
              <p className="mt-2 text-xs text-mist">{tradeNote}</p>
              <p className="mt-3 text-xs font-semibold">NFTs you hold</p>
              {walletLoading && !groups.length ? <p className="mt-2 text-xs text-faint">Reading your NFTs…</p> : null}
              {!walletLoading && !groups.length ? <p className="mt-2 text-xs text-faint">This wallet has no other NFTs to offer.</p> : null}
              {groups.some((group) => group.source === "xrpl") ? (
                <p className="mt-2 text-2xs text-faint">
                  Some collection names are from{" "}
                  <a className="underline" href="https://xrpl.to" target="_blank" rel="noreferrer">
                    xrpl.to
                  </a>
                  .
                </p>
              ) : null}
              <PickGroups
                groups={groups}
                picked={chosen}
                onPick={(id) =>
                  setChosen((cur) => {
                    if (cur.includes(id)) return cur.filter((row) => row !== id);
                    if (cur.length >= giveCap) {
                      toast.error(giveCap === 2 ? "A 2 for 1 trade offers 2 NFTs." : "This trade offers 1 NFT.");
                      return cur;
                    }
                    return [...cur, id];
                  })
                }
              />
              {walletPaging && groups.length ? <p className="mt-2 text-xs text-faint">Loading the rest of this wallet…</p> : null}
              {shape === "12" ? (
                <>
                  <p className="mt-3 text-xs font-semibold">One more NFT they hold</p>
                  {theirLoading && !theirGroups.length ? <p className="mt-2 text-xs text-faint">Reading their NFTs…</p> : null}
                  {!theirLoading && !theirGroups.length ? <p className="mt-2 text-xs text-faint">This holder has no other NFTs.</p> : null}
                  <PickGroups
                    groups={theirGroups}
                    picked={wanted}
                    onPick={(id) =>
                      setWanted((cur) => {
                        if (cur.includes(id)) return cur.filter((row) => row !== id);
                        if (cur.length >= 1) {
                          toast.error("A 1 for 2 trade asks for this NFT and one more.");
                          return cur;
                        }
                        return [...cur, id];
                      })
                    }
                  />
                  {theirPaging && theirGroups.length ? <p className="mt-2 text-xs text-faint">Loading the rest of their wallet…</p> : null}
                </>
              ) : null}
            </div>
          ) : null}
          <SwapList swaps={swaps} holdIds={new Set(known.map((nft) => nft.id))} known={known} onChanged={reload} />
          <AtomicList nftId={item.id} account={me} known={known} holdIds={new Set(known.map((nft) => nft.id).concat(mineNow ? [item.id] : []))} />
        </>
      ) : null}
      {tab === "auction" ? (
        <>
          <p className="mt-2 text-xs text-mist">A bid expires. Buy now is a sell offer that expires. Accepting a bid pays a 0.18% desk fee, capped at 4 XRP. The creator royalty comes out of the bid.</p>
          {live.bids.slice(0, 4).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className="num">
                {formatXrp(offer.xrp)} XRP
                <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
              </span>
              {mineNow && !(offer.drops === TRADE_FEE_DROPS && offer.destination === me) ? (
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
          <p className="mt-1 text-2xs text-mist">When someone buys this, they pay a 0.18% desk fee, capped at 4 XRP. The creator royalty comes out of the sale price.</p>
          <Button className="mt-3 w-full" disabled={busy} onClick={() => listSell(false)}>
            {busy ? "Waiting for your wallet…" : "Sign sell offer"}
          </Button>
          {live.bids.slice(0, 3).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between text-sm">
              <span className="num">Bid {formatXrp(offer.xrp)} XRP</span>
              {offer.drops === TRADE_FEE_DROPS && offer.destination === me ? null : (
              <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                Accept · {formatXrp(deskFeeXrp(offer.xrp, "sell"))} fee
              </button>
              )}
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

function saleTx(me: string, accept: { TransactionType: "NFTokenAcceptOffer" } & Record<string, unknown>, priceDrops: string) {
  const fee = nftSaleFeeDrops(priceDrops);
  const take = { ...accept, Account: me };
  if (fee === "0") return take;
  return walletBatch(me, [take, { TransactionType: "Payment", Account: me, Destination: FEE_DEST, Amount: fee }]);
}

function royaltyText(pct: number) {
  return pct.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function tradeAcceptTxs(me: string, buyOfferId: string, sellOfferIds: string[]) {
  return [
    { TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenBuyOffer: buyOfferId },
    ...sellOfferIds.map((id) => ({ TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenSellOffer: id })),
    { TransactionType: "Payment", Account: me, Destination: FEE_DEST, Amount: TRADE_FEE_DROPS },
  ];
}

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
  async function submitBatch(txs: Array<{ TransactionType: string } & Record<string, unknown>>, note: string) {
    if (!linked) {
      setSignIn(true);
      return null;
    }
    if (txs.length < 2 || txs.length > 8) {
      toast.error("This trade cannot fit in one transaction.");
      return null;
    }
    setBusy(true);
    try {
      toast(note);
      return await submitConnected(linked.provider, linked.address, walletBatch(linked.address, txs), {
        userToken: linked.userToken,
        appId: linked.appId,
        topic: linked.topic,
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The trade was not submitted.");
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function lockTrade(holder: string, giveIds: string[], wantIds: string[]) {
    if (!linked) {
      setSignIn(true);
      return false;
    }
    if (linked.provider !== "xaman") {
      toast.error("Start this trade in Xaman. Nothing was submitted, so the other wallet cannot take an NFT on its own.");
      return false;
    }
    setBusy(true);
    try {
      const opened = await openAtomicTrade({ data: { holder, wantIds, giveIds } });
      const steps = opened.steps.length ? opened.steps : [{ uuid: opened.uuid, url: opened.url }];
      const uuids = steps.map((step) => step.uuid);
      for (let signed = 0; signed < steps.length; signed += 1) {
        const step = steps[signed];
        if (!step) break;
        const url = step.url || `https://xumm.app/sign/${step.uuid}`;
        const note = steps.length > 1 ? `Signature ${signed + 1} of ${steps.length}. Nothing is posted until every signature is done.` : "";
        window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name: "Xaman", url, note } }));
        toast(
          steps.length === 1
            ? "Open Xaman and approve the lock. Nothing is posted, and nothing moves until they sign the same transaction."
            : `Open Xaman and approve signature ${signed + 1} of ${steps.length}. Nothing is posted until every signature is done.`,
        );
        let advanced = false;
        for (let i = 0; i < 90; i += 1) {
          const done = await finishAtomicTrade({ data: { uuids } });
          if (done.rejected) throw new Error("Xaman declined the lock. Nothing was posted.");
          if (done.ready) return true;
          if (done.signed > signed) {
            advanced = true;
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        if (!advanced) throw new Error("Open Xaman and approve the lock, then try again. Nothing was posted.");
      }
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The trade was not locked. Nothing was posted.");
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
      setBusy(false);
    }
  }
  async function takeLocked(id: string) {
    if (!linked) {
      setSignIn(true);
      return false;
    }
    setBusy(true);
    try {
      let lastSeq: number | null = null;
      for (let round = 0; round < 4; round += 1) {
        for (let wait = 0; wait < (lastSeq == null ? 1 : 8); wait += 1) {
          const confirmed = await confirmAtomicTrade({ data: { id } });
          if (confirmed.settled) return true;
          let claimed: { txJson: string; done: boolean };
          try {
            claimed = await claimAtomicTrade({ data: { id, holder: linked.address } });
          } catch (error) {
            const message = error instanceof Error ? error.message : "";
            const lag =
              message.includes("no longer matches") || message.includes("was cancelled") || message.includes("Could not read a wallet sequence");
            if (lastSeq != null && lag && wait < 7) {
              await new Promise((resolve) => setTimeout(resolve, 1500));
              continue;
            }
            throw error;
          }
          if (claimed.done || !claimed.txJson) {
            if (lastSeq != null && wait < 7) {
              await new Promise((resolve) => setTimeout(resolve, 1500));
              continue;
            }
            throw new Error("The wallet finished, but the NFTs did not all move. Check both wallets before trying again.");
          }
          const parsed: unknown = JSON.parse(claimed.txJson);
          if (!parsed || typeof parsed !== "object" || (parsed as { TransactionType?: unknown }).TransactionType !== "Batch") {
            throw new Error("This lock can no longer be read. Nothing was submitted.");
          }
          const seq = Number((parsed as { Sequence?: unknown }).Sequence);
          if (lastSeq != null && seq === lastSeq) {
            if (wait < 7) {
              await new Promise((resolve) => setTimeout(resolve, 1500));
              continue;
            }
            throw new Error("The wallet finished, but the next signature is not ready yet. Check both wallets before trying again.");
          }
          toast("Open your wallet and approve this trade. Every NFT switches hands and 0.1 XRP goes to the desk, or nothing moves.");
          await submitConnected(
            linked.provider,
            linked.address,
            parsed as { TransactionType: string } & Record<string, unknown>,
            { userToken: linked.userToken, appId: linked.appId, topic: linked.topic },
            { autofill: false },
          );
          lastSeq = seq;
          break;
        }
      }
      const confirmed = await confirmAtomicTrade({ data: { id } });
      if (confirmed.settled) return true;
      throw new Error("The wallet finished, but the NFTs did not all move. Check both wallets before trying again.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The trade was not submitted.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function endLock(id: string) {
    const hashes = await submitTxs([{ TransactionType: "AccountSet", Account: linked?.address ?? "" }]);
    if (!hashes) return false;
    try {
      await dropAtomicTrade({ data: { id } });
    } catch {
      /* The sequence bump is what stops the lock. Hiding the row can fail and the lock still dies. */
    }
    return true;
  }
  return { me: linked?.address ?? "", busy, submitTxs, submitBatch, lockTrade, takeLocked, endLock };
}

function txHash(hashes: string[] | null, index: number) {
  const hash = String(hashes?.[index] ?? "").trim().toUpperCase().replace(/^0X/, "");
  return NFT_HEX.test(hash) ? hash : "";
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
  const { me, busy, lockTrade } = useNftTx();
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
    const hash = await lockTrade(dest, [giveId], [wantId]);
    if (!hash) return;
    toast.success("Trade is locked. Nothing is on the ledger until they sign. They cannot take your NFT without sending theirs.");
    reload();
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-semibold">NFT for NFT</p>
      <p className="mt-1 text-xs text-mist">Nothing is listed. You sign a lock in Xaman. When they sign that same transaction, both NFTs move and 0.1 XRP goes from you to the desk. If either NFT cannot move, nothing moves.</p>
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
      <AtomicList nftId={item.id} account={me} known={held} holdIds={holdIds} />
    </div>
  );
}

function padSlots(items: (NftItem | null)[], count: number) {
  const next = items.slice(0, count);
  while (next.length < count) next.push(null);
  return next;
}

function TradePreview({ give, get }: { give: (NftItem | null)[]; get: (NftItem | null)[] }) {
  return (
    <div className="mt-2 border border-line bg-paper p-2">
      <p className="text-xs font-semibold">Trade preview</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <PreviewSide label="You give" items={give} />
        <PreviewSide label="You get" items={get} />
      </div>
    </div>
  );
}

function PreviewSide({ label, items }: { label: string; items: (NftItem | null)[] }) {
  return (
    <div>
      <p className="text-2xs text-mist">{label}</p>
      <div className={cn("mt-1 grid gap-1", items.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {items.map((nft, index) => (
          <PreviewSlot key={nft?.id ?? `${label}-${index}`} nft={nft} />
        ))}
      </div>
    </div>
  );
}

function PreviewSlot({ nft }: { nft: NftItem | null }) {
  if (!nft) {
    return (
      <div className="border border-dashed border-line bg-canvas p-1">
        <span className="grid aspect-square place-items-center text-2xs text-faint">Choose</span>
      </div>
    );
  }
  return (
    <div className="border border-line bg-canvas p-1">
      <PickFace nft={nft} />
      <span className="mt-1 block truncate text-2xs">{nft.name || `#${nft.serial || "NFT"}`}</span>
    </div>
  );
}

function PickGroups({
  groups,
  picked,
  onPick,
}: {
  groups: { key: string; name: string; image: string; items: NftItem[] }[];
  picked: string[];
  onPick: (id: string) => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div key={group.key} className="mt-3">
          <p className="flex items-center gap-2 text-xs font-semibold">
            {group.image ? <img src={artSrc(group.image)} alt="" className="size-6 shrink-0 object-cover" referrerPolicy="no-referrer" /> : null}
            <span className="truncate">
              {group.name}
              <span className="ml-1 font-normal text-faint">{group.items.length}</span>
            </span>
          </p>
          <div className="mt-1 grid grid-cols-3 gap-1">
            {group.items.map((nft) => {
              const on = picked.includes(nft.id);
              return (
                <button
                  key={nft.id}
                  type="button"
                  onClick={() => onPick(nft.id)}
                  className={cn("border p-1 text-left", on ? "border-azure bg-ice" : "border-line bg-paper")}
                >
                  <PickFace nft={nft} />
                  <span className="mt-1 block truncate text-2xs">{nft.name || `#${nft.serial || "NFT"}`}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
}

function PickFace({ nft }: { nft: NftItem }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [nft.image]);
  const src = nft.image && !failed ? artSrc(nft.image) : "";
  return (
    <span className="grid aspect-square place-items-center overflow-hidden bg-ice text-2xs font-semibold text-azure">
      {src ? (
        <img src={src} alt="" className="size-full object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        `#${nft.serial || nft.id.slice(0, 4)}`
      )}
    </span>
  );
}

function collectionGroups(items: NftItem[], collections: NftCollection[], labels: Record<string, string> = {}) {
  const map = new Map<string, { key: string; name: string; image: string; source: string; items: NftItem[] }>();
  for (const nft of items) {
    const key = `${nft.issuer}:${nft.taxon}`;
    const known = collections.find((row) => row.issuer === nft.issuer && row.taxon === nft.taxon);
    const named = nft.collectionName || labels[key] || known?.name || "";
    const fallback = nft.taxon ? `Taxon ${nft.taxon}` : "Other NFTs";
    const group = map.get(key) ?? {
      key,
      name: named || fallback,
      image: nft.collectionImage || known?.image || "",
      source: nft.collectionSource || "",
      items: [],
    };
    if (named && (group.name.startsWith("Taxon ") || group.name === "Other NFTs")) group.name = named;
    if (!group.image && (nft.collectionImage || known?.image)) group.image = nft.collectionImage || known?.image || "";
    if (!group.source && nft.collectionSource) group.source = nft.collectionSource;
    group.items.push(nft);
    map.set(key, group);
  }
  for (const group of map.values()) group.items.sort((a, b) => a.serial - b.serial || a.name.localeCompare(b.name));
  return [...map.values()].sort(
    (a, b) => Number(a.name.startsWith("Taxon ") || a.name === "Other NFTs") - Number(b.name.startsWith("Taxon ") || b.name === "Other NFTs") || a.name.localeCompare(b.name),
  );
}

function groupTrades(swaps: NftSwap[]) {
  const map = new Map<string, NftSwap[]>();
  for (const swap of swaps) {
    const key = `${swap.fromAddress}:${swap.toAddress}:${swap.toNft}`;
    const group = map.get(key) ?? [];
    group.push(swap);
    map.set(key, group);
  }
  return [...map.values()];
}

function nftFace(id: string, known: NftItem[]) {
  return known.find((nft) => nft.id === id) ?? null;
}

function SwapList({ swaps, holdIds, known = [], onChanged }: { swaps: NftSwap[]; holdIds: Set<string>; known?: NftItem[]; onChanged: () => void }) {
  const { me, busy, submitTxs, submitBatch } = useNftTx();
  const groups = groupTrades(swaps);
  if (!groups.length) return null;

  async function cancel(group: NftSwap[]) {
    const first = group[0];
    const ids = group.map((swap) => swap.offerId);
    if (first) {
      try {
        const res = await loadNft({ data: { nftId: first.toNft } });
        const fee = res.item?.bids.find((bid) => bid.owner === first.fromAddress && bid.destination === first.toAddress && bid.drops === TRADE_FEE_DROPS);
        if (fee) ids.push(fee.id);
      } catch {
        /* Cancel the NFT offers even if the 0.1 XRP offer cannot be read. */
      }
    }
    const hashes = await submitTxs([{ TransactionType: "NFTokenCancelOffer", Account: me, NFTokenOffers: ids.slice(0, 8) }]);
    if (!hashes) return;
    toast.success("Cancel is in your wallet.");
    onChanged();
  }

  async function take(group: NftSwap[]) {
    const swap = group[0];
    if (!swap || me !== swap.toAddress) {
      toast.error("Only the wallet they named can take this trade.");
      return;
    }
    if (!holdIds.has(swap.toNft)) {
      toast.error("You no longer hold the NFT they asked for. Nothing was submitted.");
      return;
    }
    let feeId = "";
    try {
      const checked = await assertNftTrade({
        data: {
          holder: me,
          from: swap.fromAddress,
          wantId: swap.toNft,
          legs: group.map((row) => ({ nftId: row.fromNft, offerId: row.offerId })),
        },
      });
      feeId = checked.feeId;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "This trade would not move every NFT, so nothing was submitted.");
      return;
    }
    const hash = await submitBatch(
      tradeAcceptTxs(me, feeId, group.map((row) => row.offerId)),
      "Open your wallet and approve this trade. Your NFT goes to them and their NFTs come to you, or nothing moves. 0.1 XRP goes to the desk wallet.",
    );
    if (!hash) return;
    toast.success("The NFTs moved in one transaction. 0.1 XRP went to the desk wallet.");
    onChanged();
  }

  return (
    <div className="mt-3">
      {groups.map((group) => {
        const swap = group[0];
        if (!swap) return null;
        return (
          <div key={group.map((row) => row.offerId).join("-")} className="mt-2 border border-line bg-paper p-2">
            <p className="text-xs font-semibold">Trade</p>
            <p className="mt-1 text-xs text-mist">{swap.fromAddress === me ? "You offered" : `${shortAddr(swap.fromAddress)} offered`}</p>
            <ul className="mt-2 grid grid-cols-3 gap-1">
              {group.map((row) => {
                const face = nftFace(row.fromNft, known);
                return (
                  <li key={row.offerId} className="border border-line bg-canvas p-1">
                    <span className="grid aspect-square place-items-center overflow-hidden bg-ice text-2xs font-semibold text-azure">
                      {face?.image ? <img src={artSrc(face.image)} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : shortAddr(row.fromNft)}
                    </span>
                    <span className="mt-1 block truncate text-2xs">{face?.name || shortAddr(row.fromNft)}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 break-all text-xs text-mist">To {swap.toAddress}</p>
            <p className="mt-1 text-2xs text-faint">This older offer is already on the ledger. Cancel it if you do not want it up. Signing here still sends your NFT only together with theirs, but a wallet outside this desk could take the listed NFT alone.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {swap.fromAddress === me ? (
                <Button disabled={busy} onClick={() => void cancel(group)}>
                  Cancel trade
                </Button>
              ) : null}
              {swap.toAddress === me ? (
                <Button disabled={busy} onClick={() => void take(group)}>
                  {busy ? "Waiting for your wallet…" : "Sign the trade"}
                </Button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AtomicList({ nftId, account, known, holdIds }: { nftId: string; account: string; known: NftItem[]; holdIds: Set<string> }) {
  const { trades, reload } = useAtomic(nftId, account);
  const { me, busy, takeLocked, endLock } = useNftTx();
  if (!trades.length) return null;
  return (
    <div className="mt-3">
      {trades.map((trade) => (
        <div key={trade.id} className="mt-2 border border-line bg-paper p-2">
          <p className="text-xs font-semibold">Trade</p>
          <p className="mt-1 text-xs text-mist">{trade.fromAddress === me ? "You locked" : `${shortAddr(trade.fromAddress)} locked`}</p>
          <ul className="mt-2 grid grid-cols-3 gap-1">
            {trade.giveIds.map((id) => {
              const face = nftFace(id, known);
              return (
                <li key={id} className="border border-line bg-canvas p-1">
                  <span className="grid aspect-square place-items-center overflow-hidden bg-ice text-2xs font-semibold text-azure">
                    {face?.image ? <img src={artSrc(face.image)} alt="" className="size-full object-cover" referrerPolicy="no-referrer" /> : shortAddr(id)}
                  </span>
                  <span className="mt-1 block truncate text-2xs">{face?.name || shortAddr(id)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 break-all text-xs text-mist">To {trade.toAddress}</p>
          <p className="mt-1 text-2xs text-faint">
            Nothing is listed. Signing moves every NFT on both sides, and 0.1 XRP from the locker to the desk, or the ledger keeps every NFT where it is.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {trade.fromAddress === me ? (
              <Button
                disabled={busy}
                onClick={() =>
                  void endLock(trade.id).then((ok) => {
                    if (!ok) return;
                    toast.success("Approve that update. Once it is on the ledger, this lock cannot be submitted.");
                    reload();
                  })
                }
              >
                End lock
              </Button>
            ) : null}
            {trade.toAddress === me ? (
              <Button
                disabled={busy || (holdIds.size > 0 && (trade.wantIds.length ? trade.wantIds : [trade.toNft]).every((id) => !holdIds.has(id)))}
                onClick={() => {
                  const wants = trade.wantIds.length ? trade.wantIds : [trade.toNft];
                  if (holdIds.size > 0 && wants.every((id) => !holdIds.has(id))) {
                    toast.error("You no longer hold an NFT they asked for. Nothing was submitted.");
                    return;
                  }
                  void takeLocked(trade.id).then((ok) => {
                    if (!ok) return;
                    toast.success("The NFTs moved in one transaction. 0.1 XRP went to the desk wallet.");
                    reload();
                  });
                }}
              >
                {busy ? "Waiting for your wallet…" : "Sign the trade"}
              </Button>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}

function useAtomic(nftId: string, account: string) {
  const [trades, setTrades] = useState<NftTrade[]>([]);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!nftId && !account) return;
    let on = true;
    void listAtomicTrades({ data: { nftId, account } })
      .then((res) => {
        if (on) setTrades(res.trades);
      })
      .catch((error) => {
        if (on) toast.error(error instanceof Error ? error.message : "Could not read NFT trades.");
      });
    return () => {
      on = false;
    };
  }, [nftId, account, tick]);
  return { trades, reload: () => setTick((n) => n + 1) };
}

function SwapInbox({ account, held }: { account: string; held: NftItem[] }) {
  const { swaps, reload } = useSwaps("", account);
  const atomic = useAtomic("", account);
  if (!swaps.length && !atomic.trades.length) return null;
  return (
    <div className="mt-4 border border-line bg-canvas p-3">
      <p className="text-sm font-semibold">NFT trades</p>
      <p className="mt-1 text-xs text-mist">A locked trade is not listed. It is 1 for 1, 2 for 1, or 1 for 2. Signing it moves both sides and the 0.1 XRP desk fee, or nothing. Older offers already on the ledger can still be cancelled here.</p>
      <AtomicList nftId="" account={account} known={held} holdIds={new Set(held.map((row) => row.id))} />
      <SwapList swaps={swaps} holdIds={new Set(held.map((row) => row.id))} known={held} onChanged={reload} />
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
