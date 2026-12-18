import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { formatXrp, shortAddr } from "@/lib/format";
import { FEE_DEST, TRADE_FEE_DROPS, batchTrade, deskFeeXrp, nftSaleFeeDrops, walletBatch } from "@/lib/fees";
import { loadCollection, loadHeld, loadHeldArt, loadNft, findCollectionNft, listNftCollections, listNftSwaps, collectionCovers, assertNftTrade, openAtomicTrade, finishAtomicTrade, listAtomicTrades, claimAtomicTrade, confirmAtomicTrade, dropAtomicTrade, proposeDeskSwap, answerDeskSwap, cancelDeskSwap, closeOldDeskSwaps, startDeskSwap, openDeskSignature, finishDeskSignature, aimDeskCosigner, handFirstSignature, openDeskCosign, saveDeskCosign, claimDeskSwap, confirmDeskSwap, listDeskSwaps, listOpenNftOffers, resolveNftSearch, openDeskPost, type NftCollection, type NftItem, type NftOffer, type NftSwap, type NftTrade, type DeskSwap, type OpenNftOffer } from "@/lib/nfts";
import { nextSequence } from "@/lib/ledger";
import { previewPathPrefix } from "@/lib/preview-path-prefix";
import { xamanTxDone } from "@/lib/qr-connect";
import { coSignConnected, submitConnected, submitConnectedList } from "@/lib/wallets";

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
  const [suggest, setSuggest] = useState<NftCollection[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [jumping, setJumping] = useState(false);
  const [jumped, setJumped] = useState<NftItem | null>(null);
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

  useEffect(() => {
    const open = () => {
      if (sessionStorage.getItem(NFT_TAB_KEY) !== "p2p") return;
      sessionStorage.removeItem(NFT_TAB_KEY);
      setTab("p2p");
    };
    open();
    window.addEventListener(NFT_TAB_EVENT, open);
    return () => window.removeEventListener(NFT_TAB_EVENT, open);
  }, []);

  useEffect(() => {
    if (tab !== "market" || picked) return;
    const text = query.trim();
    if (text.length < 2 || isNftLookup(text)) {
      setSuggest([]);
      setSuggesting(false);
      return;
    }
    setSuggesting(true);
    setSuggestOpen(true);
    let on = true;
    const timer = window.setTimeout(() => {
      void listNftCollections({ data: { page: 1, query: text } })
        .then((res) => {
          if (on) setSuggest(res.collections.slice(0, 8));
        })
        .catch(() => {
          if (on) setSuggest([]);
        })
        .finally(() => {
          if (on) setSuggesting(false);
        });
    }, 180);
    return () => {
      on = false;
      window.clearTimeout(timer);
    };
  }, [query, tab, picked]);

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
    if (isNftLookup(next)) {
      void jumpTo(next);
      return;
    }
    setSuggestOpen(false);
    setActiveQuery(next);
    setCollections([]);
    void moreCollections(1, next);
  }

  async function jumpTo(text: string) {
    const next = text.trim();
    if (!next) return;
    setJumping(true);
    setSuggestOpen(false);
    try {
      const res = await resolveNftSearch({ data: { query: next } });
      if (res.item) {
        setJumped(res.item);
        setPicked(null);
        setQuery("");
        setTab("market");
        return;
      }
      if (res.collection) {
        setJumped(null);
        setQuery("");
        setPriceCap("");
        setRankCap("");
        await openCollection(res.collection, { price: "", rank: "" });
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that link.");
    } finally {
      setJumping(false);
    }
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
    const raw = nftId.trim();
    const id = raw.toUpperCase().match(/[A-F0-9]{64}/)?.[0] ?? "";
    setLoading(true);
    try {
      if (!id && /^https?:\/\//i.test(raw)) {
        const foundLink = await resolveNftSearch({ data: { query: raw } });
        if (foundLink.item) {
          setOne(foundLink.item);
          setNftId(foundLink.item.id);
          return;
        }
        toast.error("That link is not one NFT. Open it from the market search.");
        return;
      }
      if (!id) {
        toast.error("Paste an NFT link or a 64-character NFT ID.");
        return;
      }
      const res = await loadNft({ data: { nftId: id } });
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
        Collections and images come from xrp.cafe, bidds.com, and nft.firstledger.net. Open one to see each NFT, its image, and its XRP price. From the market you can buy that price, make an XRP offer, or swap NFTs with any wallet on the ledger. A marketplace sale adds 0.18% for the desk, capped at 4 XRP, and the creator royalty comes out of the sale price. A swap is not a sale. You pick NFTs you hold and NFTs they hold, from any collection. Each side gives at least one, at most 4 in total, and one side can add XRP. Nothing is signed until you both agree. Then you each sign once within 30 minutes. If any NFT cannot move, nothing moves. There is no swap fee and no royalty.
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
          suggest={suggest}
          suggesting={suggesting}
          suggestOpen={suggestOpen && (isNftLookup(query.trim()) || suggest.length > 0 || suggesting)}
          jumping={jumping}
          lookup={isNftLookup(query.trim())}
          onQuery={(value) => {
            setQuery(value);
            setSuggestOpen(true);
          }}
          onSearch={(event) => findCollections(event)}
          onOpen={(row) => {
            setSuggestOpen(false);
            setQuery("");
            setJumped(null);
            setPriceCap("");
            setRankCap("");
            void openCollection(row, { price: "", rank: "" });
          }}
          onJump={() => void jumpTo(query)}
          onClose={() => setSuggestOpen(false)}
          onMore={() => void moreCollections(colPage + 1)}
        />
      ) : tab === "p2p" ? (
        <>
          <form onSubmit={(event) => void searchOne(event)} className="mt-4 grid gap-2 border border-line bg-paper p-3 sm:grid-cols-[1fr_auto]">
            <input
              value={nftId}
              onChange={(e) => setNftId(e.target.value.trim())}
              placeholder="NFT link or NFT ID"
              aria-label="NFT link or NFT ID"
              className="h-10 border border-line bg-canvas px-3 text-sm outline-none focus:border-azure"
            />
            <Button type="submit" disabled={loading}>
              {loading ? "Opening…" : "Open NFT"}
            </Button>
          </form>
          <OpenOffers account={linked?.address ?? ""} />
          {linked ? <DeskSwapInbox account={linked.address} /> : null}
          {linked ? <SwapInbox account={linked.address} held={held} /> : null}
        </>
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

      {tab === "market" && !picked && jumped ? (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold">{jumped.name || "NFT"}</p>
            <button type="button" className="text-sm font-semibold text-azure" onClick={() => setJumped(null)}>
              Close
            </button>
          </div>
          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
            <NftCard item={jumped} tab={tab} held={held} collections={collections} open onToggle={() => undefined} />
          </ul>
          {CLASSIC.test(jumped.issuer) ? (
            <button
              type="button"
              className="mt-2 text-sm font-semibold text-azure"
              onClick={() => {
                const row = collectionFromItem(jumped);
                setJumped(null);
                setPriceCap("");
                setRankCap("");
                void openCollection(row, { price: "", rank: "" });
              }}
            >
              Open its collection
            </button>
          ) : null}
        </div>
      ) : null}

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
  suggest,
  suggesting,
  suggestOpen,
  jumping,
  lookup,
  onQuery,
  onSearch,
  onOpen,
  onJump,
  onClose,
  onMore,
}: {
  rows: NftCollection[];
  total: number;
  page: number;
  pages: number;
  loading: boolean;
  query: string;
  activeQuery: string;
  suggest: NftCollection[];
  suggesting: boolean;
  suggestOpen: boolean;
  jumping: boolean;
  lookup: boolean;
  onQuery: (value: string) => void;
  onSearch: (event: FormEvent) => void;
  onOpen: (row: NftCollection) => void;
  onJump: () => void;
  onClose: () => void;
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
        <div className="relative w-full sm:w-80">
          <div className="flex w-full gap-2">
            <input
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onFocus={() => {
                if (query.trim().length >= 2) onQuery(query);
              }}
              onBlur={() => window.setTimeout(onClose, 160)}
              placeholder="Collection name, or paste an NFT link"
              aria-label="Search collections or paste an NFT link"
              aria-expanded={suggestOpen}
              aria-autocomplete="list"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              className="h-10 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            />
            <Button type="submit" disabled={loading || jumping}>
              {jumping ? "Opening…" : "Search"}
            </Button>
          </div>
          {suggestOpen ? (
            <ul className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-auto border border-line bg-paper" role="listbox">
              {lookup ? (
                <li>
                  <button
                    type="button"
                    className="block w-full px-3 py-3 text-left text-sm font-semibold text-azure"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={onJump}
                  >
                    {jumping ? "Opening…" : "Open this NFT"}
                  </button>
                </li>
              ) : suggesting && suggest.length === 0 ? (
                <li className="px-3 py-3 text-sm text-mist">Looking up collections…</li>
              ) : suggest.length === 0 ? (
                <li className="px-3 py-3 text-sm text-mist">No collection matched that yet.</li>
              ) : (
                suggest.map((row) => (
                  <li key={`${row.issuer}:${row.taxon}`}>
                    <button
                      type="button"
                      role="option"
                      className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left hover:bg-canvas"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => onOpen(row)}
                    >
                      <span className="grid size-9 shrink-0 place-items-center overflow-hidden bg-ice text-2xs font-semibold text-azure">
                        <CoverArt image={row.image} fallback={row.name.slice(0, 2)} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{row.name}</span>
                        <span className="block text-2xs text-mist">{row.floorXrp > 0 ? `Floor ${formatXrp(row.floorXrp)} XRP` : "Floor —"}</span>
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          ) : null}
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
const NFT_TAB_KEY = "jungle-nft-tab";
const NFT_TAB_EVENT = "jungle-nft-tab";

export function queueNftOpen(row: NftCollection) {
  sessionStorage.setItem(NFT_PICK_KEY, JSON.stringify(row));
  window.dispatchEvent(new Event(NFT_PICK_EVENT));
}

export function queueNftTab() {
  sessionStorage.setItem(NFT_TAB_KEY, "p2p");
  window.dispatchEvent(new Event(NFT_TAB_EVENT));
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
  const { me, busy, submitTxs } = useNftTx();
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
  const [counterparty, setCounterparty] = useState("");
  const [xrpSide, setXrpSide] = useState<"none" | "mine" | "theirs">("none");
  const [xrpText, setXrpText] = useState("");
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletPaging, setWalletPaging] = useState(false);
  const [theirLoading, setTheirLoading] = useState(false);
  const [theirPaging, setTheirPaging] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const walletGen = useRef(0);
  const theirGen = useRef(0);
  const theirFor = useRef("");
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
    if (!tradeOpen) return;
    const holder = CLASSIC.test(counterparty) ? counterparty : live.owner;
    if (!CLASSIC.test(holder) || holder === me) return;
    if (theirFor.current === holder) return;
    theirFor.current = holder;
    const gen = theirGen.current + 1;
    theirGen.current = gen;
    setTheirNfts([]);
    setTheirLabels({});
    const owner = live.owner || item.owner;
    setWanted(holder === owner ? [item.id] : []);
    setTheirLoading(true);
    setTheirPaging(true);
    void loadSide(holder, gen, "theirs");
  }, [tradeOpen, counterparty, live.owner, me, item.id, item.owner]);

  async function send(tx: { TransactionType: string } & Record<string, unknown>, done: string) {
    const hashes = await submitTxs([tx]);
    if (hashes) toast.success(done);
  }

  function buy(offer: NftOffer) {
    if (offer.owner === me) {
      toast.error("That offer is already yours.");
      return;
    }
    void sendSale({ TransactionType: "NFTokenAcceptOffer", NFTokenSellOffer: offer.id }, offer.drops, "Buy is in your wallet.");
  }

  function acceptBid(offer: NftOffer) {
    if (isTradeFeeBid(offer, me)) {
      toast.error("That is part of a trade. Sign the trade so your NFT and theirs move together, or nothing moves.");
      return;
    }
    if (!mineNow) {
      toast.error("Only the holder can accept a bid.");
      return;
    }
    void sendSale({ TransactionType: "NFTokenAcceptOffer", NFTokenBuyOffer: offer.id }, offer.drops, "Accept is in your wallet.");
  }

  async function sendSale(accept: { TransactionType: "NFTokenAcceptOffer" } & Record<string, unknown>, priceDrops: string, done: string) {
    try {
      const tx = await saleTx(me, accept, priceDrops);
      await send(tx, done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The NFT transaction was not submitted.");
    }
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

  async function p2p(sell: boolean) {
    const dest = peer.trim();
    if (!/^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(dest)) {
      toast.error("Enter the other wallet address.");
      return;
    }
    if (dest === me) {
      toast.error("That address is this wallet.");
      return;
    }
    let holder = live.owner;
    if (!CLASSIC.test(holder)) {
      try {
        const res = await loadNft({ data: { nftId: item.id } });
        holder = res.item?.owner ?? "";
        if (CLASSIC.test(holder)) setLive((cur) => ({ ...cur, owner: holder }));
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Could not read the holder.");
        return;
      }
    }
    if (sell) {
      if (holder !== me) {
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
    if (!CLASSIC.test(holder) || dest !== holder) {
      toast.error("A bid can only name the current holder.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: holder,
        Destination: holder,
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
    const holder = CLASSIC.test(counterparty) ? counterparty : live.owner;
    if (!CLASSIC.test(holder)) {
      toast.error("The holder is not on this record yet.");
      return;
    }
    if (holder === me) {
      toast.error("A swap needs two different wallets.");
      return;
    }
    if (!chosen.length || !wanted.length) {
      toast.error("Each side has to give at least one NFT.");
      return;
    }
    if (chosen.length + wanted.length > 4) {
      toast.error("One swap can move at most 4 NFTs.");
      return;
    }
    if (xrpSide !== "none" && chosen.length + wanted.length > 3) {
      toast.error("With 4 NFTs there is no room for an XRP leg. Drop an NFT or the XRP.");
      return;
    }
    const linkedNow = useDesk.getState().linked;
    if (!linkedNow) {
      setSignIn(true);
      return;
    }
    try {
      await proposeDeskSwap({
        data: {
          account: linkedNow.address,
          taker: holder,
          giveIds: chosen,
          wantIds: wanted,
          giveXrp: xrpSide === "mine" ? xrpText : "",
          wantXrp: xrpSide === "theirs" ? xrpText : "",
        },
      });
      toast.success("Swap proposed. Open Peer to peer to see it. Nothing is signed, and there is no clock until they accept.");
      setChosen([]);
      window.dispatchEvent(new CustomEvent("jungle-swap"));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap was not proposed. Nothing was signed.");
    }
  }

  const ownOffers = live.yours.filter((offer) => offer.owner === me);
  const ask = live.sell && live.sell.xrp > 0 ? live.sell : null;
  const priceXrp = ask ? ask.xrp : live.valueXrp > 0 ? live.valueXrp : item.valueXrp > 0 ? item.valueXrp : 0;
  const canBuy = !!ask && ask.owner !== me && (!ask.destination || ask.destination === me);
  const forYou = live.yours.filter((offer) => offer.sell && offer.destination === me && offer.owner !== me);
  const known = tradeOpen ? walletNfts : walletNfts.length ? walletNfts : held;
  const holderNow = CLASSIC.test(counterparty) ? counterparty : live.owner;
  const groups = collectionGroups(known, collections, walletLabels);
  const theirPool =
    holderNow === (live.owner || item.owner) && !theirNfts.some((nft) => nft.id === item.id) ? [item, ...theirNfts] : theirNfts;
  const theirGroups = collectionGroups(theirPool, collections, theirLabels);
  const tradeReady = chosen.length >= 1 && wanted.length >= 1 && chosen.length + wanted.length <= 4 && (xrpSide === "none" || chosen.length + wanted.length <= 3);
  const giveShown = chosen.map((id) => walletNfts.find((nft) => nft.id === id) ?? held.find((nft) => nft.id === id) ?? null);
  const getShown = wanted.map((id) => theirPool.find((nft) => nft.id === id) ?? (id === item.id ? item : null));
  const tradeNote =
    "Pick what you give and what you want from their wallet. Any NFT on the ledger can be in this swap, from any collection. Each side gives at least one. At most 4 NFTs move, or 3 if one side also adds XRP. Nothing is signed now. They accept or decline with no clock. When you both start, one wallet signs first in Xaman or Joey and the other signs and posts in Xaman or Joey within 30 minutes. The approval screen shows the NFTs both ways and any XRP. If any NFT cannot move, nothing moves. No swap fee and no royalty.";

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
          {forYou.length ? (
            <div className="mt-2">
              <p className="text-xs font-semibold">Offered to you</p>
              {forYou.map((offer) => (
                <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className="num">
                    {offer.xrp > 0 ? `${formatXrp(offer.xrp)} XRP` : "Transfer"}
                    <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
                  </span>
                  <button type="button" className="text-xs font-semibold text-azure" disabled={busy} onClick={() => buy(offer)}>
                    {offer.xrp > 0 ? "Take" : "Take transfer"}
                  </button>
                </div>
              ))}
            </div>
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
                  {mineNow && !(isTradeFeeBid(offer, me)) ? (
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
              <label className="block text-xs text-mist">
                Their wallet
                <input
                  value={counterparty}
                  onChange={(e) => {
                    setCounterparty(e.target.value.trim());
                    theirFor.current = "";
                  }}
                  placeholder={live.owner || "r..."}
                  aria-label="Wallet you want to swap with"
                  className="mt-1 h-11 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
                />
              </label>
              <TradePreview
                give={giveShown.length ? giveShown : [null]}
                get={getShown.length ? getShown : [null]}
                giveXrp={xrpSide === "mine" ? xrpText : ""}
                getXrp={xrpSide === "theirs" ? xrpText : ""}
              />
              <div className="mt-2 grid grid-cols-3 gap-1">
                {(
                  [
                    ["none", "No XRP"],
                    ["mine", "I add XRP"],
                    ["theirs", "They add XRP"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setXrpSide(id)}
                    className={cn("h-11 border text-xs font-semibold", xrpSide === id ? "border-azure bg-azure text-ink" : "border-line bg-paper text-mist")}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {xrpSide !== "none" ? <Amount value={xrpText} onChange={setXrpText} label={xrpSide === "mine" ? "XRP you add" : "XRP they add"} /> : null}
              <Button className="mt-2 w-full" disabled={busy || !tradeReady} onClick={() => void sendTrade()}>
                {busy ? "Waiting for your wallet…" : "Propose swap"}
              </Button>
              <p className="mt-2 text-xs text-mist">{tradeNote}</p>
              <p className="mt-3 text-xs font-semibold">NFTs you hold</p>
              {walletLoading && !groups.length ? <p className="mt-2 text-xs text-faint">Reading your NFTs…</p> : null}
              {!walletLoading && !groups.length ? <p className="mt-2 text-xs text-faint">This wallet has no other NFTs to offer.</p> : null}
              {groups.some((group) => group.source === "xrpl") || theirGroups.some((group) => group.source === "xrpl") ? (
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
                    if (cur.length >= 3 || cur.length + wanted.length >= 4) {
                      toast.error("One swap moves at most 4 NFTs, and each side gives at least one.");
                      return cur;
                    }
                    return [...cur, id];
                  })
                }
              />
              {walletPaging && groups.length ? <p className="mt-2 text-xs text-faint">Loading the rest of this wallet…</p> : null}
              <p className="mt-3 text-xs font-semibold">NFTs they hold</p>
              {theirLoading && !theirGroups.length ? <p className="mt-2 text-xs text-faint">Reading their NFTs…</p> : null}
              {!theirLoading && !theirGroups.length ? <p className="mt-2 text-xs text-faint">This wallet has no NFTs on the ledger.</p> : null}
              <PickGroups
                groups={theirGroups}
                picked={wanted}
                onPick={(id) =>
                  setWanted((cur) => {
                    if (cur.includes(id)) return cur.filter((row) => row !== id);
                    if (cur.length >= 3 || cur.length + chosen.length >= 4) {
                      toast.error("One swap moves at most 4 NFTs, and each side gives at least one.");
                      return cur;
                    }
                    return [...cur, id];
                  })
                }
              />
              {theirPaging && theirGroups.length ? <p className="mt-2 text-xs text-faint">Loading the rest of their wallet…</p> : null}
            </div>
          ) : null}
          <Amount value={price} onChange={setPrice} label="Peer price, XRP (0 transfers it)" />
          <label className="mt-3 block text-xs text-mist">
            One wallet
            <input
              value={peer}
              onChange={(e) => setPeer(e.target.value.trim())}
              placeholder="r..."
              aria-label="Wallet to offer this NFT to"
              className="mt-1 h-11 w-full border border-line bg-paper px-3 text-sm outline-none focus:border-azure"
            />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-1">
            <Button disabled={busy} onClick={() => void p2p(true)}>
              Offer to them
            </Button>
            <Button disabled={busy} onClick={() => void p2p(false)}>
              Bid for holder
            </Button>
          </div>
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
              {mineNow && !(isTradeFeeBid(offer, me)) ? (
                <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                  Accept · {formatXrp(deskFeeXrp(offer.xrp, "sell"))} fee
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
            <Button disabled={busy} onClick={() => void p2p(true)}>
              Offer to them
            </Button>
            <Button disabled={busy} onClick={() => void p2p(false)}>
              Bid for holder
            </Button>
          </div>
          {forYou.length ? (
            <div className="mt-3">
              <p className="text-xs font-semibold">Offered to you</p>
              {forYou.map((offer) => (
                <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
                  <span className="num">
                    {offer.xrp > 0 ? `${formatXrp(offer.xrp)} XRP` : "Transfer"}
                    <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
                  </span>
                  <button type="button" className="text-xs font-semibold text-azure" disabled={busy} onClick={() => buy(offer)}>
                    {offer.xrp > 0 ? "Take" : "Take transfer"}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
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
              {isTradeFeeBid(offer, me) ? null : (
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

async function saleTx(me: string, accept: { TransactionType: "NFTokenAcceptOffer" } & Record<string, unknown>, priceDrops: string) {
  const fee = nftSaleFeeDrops(priceDrops);
  const take = { ...accept, Account: me };
  if (fee === "0") return take;
  const { sequence } = await nextSequence({ data: { account: me } });
  return batchTrade({ account: me, sequence, trades: [take], feeDrops: fee });
}

function isTradeFeeBid(offer: NftOffer, me: string) {
  return offer.destination === me && (offer.drops === TRADE_FEE_DROPS || offer.drops === "200000");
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
  async function signDeskFirst(id: string): Promise<"signed" | "waiting" | false> {
    if (!linked) {
      setSignIn(true);
      return false;
    }
    const local = linked.provider === "joey" || linked.provider === "katz" || linked.provider === "wc";
    setBusy(true);
    try {
      if (local) {
        try {
          await startDeskSwap({ data: { id, account: linked.address, role: "first" } });
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (!message.includes("already in its 30 minutes")) throw error;
        }
        await aimDeskCosigner({ data: { id, account: linked.address, cosigner: linked.address } });
        const opened = await openDeskCosign({ data: { id, account: linked.address } });
        const parsed: unknown = JSON.parse(opened.txJson);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("This swap can no longer be read. Nothing was signed.");
        toast("Open Joey and sign your side. Nothing is sent until the other wallet posts this trade in Joey or Xaman. Stay in Joey.");
        const signed = await coSignConnected(linked.provider, linked.address, parsed as { TransactionType: string } & Record<string, unknown>, {
          userToken: linked.userToken,
          appId: linked.appId,
          topic: linked.topic,
        });
        await saveDeskCosign({ data: { id, account: linked.address, txJson: signed.tx ? JSON.stringify(signed.tx) : "", txBlob: signed.blob ?? "" } });
        toast.success("You signed in Joey. The other wallet signs and posts in Joey or Xaman.");
        return "signed";
      }
      if (linked.provider !== "xaman") throw new Error("Sign this swap in Xaman or Joey. Nothing was submitted.");
      const pollXaman = async () => {
        const opened = await openDeskSignature({ data: { id } });
        const url = opened.url || `https://xumm.app/sign/${opened.uuid}`;
        window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name: "Xaman", url } }));
        toast("Open Xaman and sign your side. Nothing is posted until the other wallet finishes in Xaman or Joey. Stay in Xaman.");
        for (let i = 0; i < 90; i += 1) {
          const done = await finishDeskSignature({ data: { id, uuid: opened.uuid } });
          if (done.rejected) throw new Error("Xaman declined the swap. Nothing was posted.");
          if (done.ready) {
            toast.success("You signed in Xaman. The other wallet signs and posts in Xaman or Joey.");
            return "signed" as const;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        throw new Error("Open Xaman and approve your side, then try again. Nothing was posted.");
      };
      try {
        return await pollXaman();
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        if (!message.includes("not the first signer") && !message.includes("not in its signing window")) throw error;
        try {
          await startDeskSwap({ data: { id, account: linked.address, role: "post" } });
        } catch (startError) {
          const again = startError instanceof Error ? startError.message : "";
          if (!again.includes("already in its 30 minutes")) throw startError;
        }
        try {
          return await pollXaman();
        } catch (second) {
          const text = second instanceof Error ? second.message : "";
          if (!text.includes("not the first signer") && !text.includes("not in its signing window")) throw second;
          toast("Stay in Xaman. The other wallet signs first in Xaman or Joey. Then tap Sign and post here. You do not switch wallets.");
          return "waiting";
        }
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap was not signed. Nothing was posted.");
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
      setBusy(false);
    }
  }
  async function submitDeskLast(id: string) {
    if (!linked) {
      setSignIn(true);
      return false;
    }
    setBusy(true);
    try {
      const claimed = await claimDeskSwap({ data: { id, account: linked.address } });
      const parsed: unknown = JSON.parse(claimed.txJson);
      if (!parsed || typeof parsed !== "object" || (parsed as { TransactionType?: unknown }).TransactionType !== "Batch") {
        throw new Error("This swap can no longer be read. Nothing was submitted.");
      }
      if (linked.provider === "xaman") {
        const opened = await openDeskPost({ data: { id } });
        const url = opened.url || `https://xumm.app/sign/${opened.uuid}`;
        window.dispatchEvent(new CustomEvent("jungle-wallet", { detail: { name: "Xaman", url } }));
        toast("Open Xaman and approve. This posts the swap. The request lists the NFTs both ways and any XRP. Every NFT switches hands, or nothing moves.");
        let hash = "";
        let signed = false;
        for (let i = 0; i < 90; i += 1) {
          const done = await xamanTxDone({ data: { uuid: opened.uuid } });
          if (done.rejected) throw new Error("Xaman declined the swap. Nothing was posted.");
          if (done.ok) {
            signed = true;
            hash = done.hash ?? "";
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        if (!signed) throw new Error("Open Xaman and approve the swap, then try again. Nothing was posted from here.");
        for (let i = 0; i < 15; i += 1) {
          const confirmed = await confirmDeskSwap({ data: { id, hash } });
          if (confirmed.settled) {
            toast.success("Completed. The NFTs switched hands.");
            return true;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        window.dispatchEvent(new Event("jungle-swap"));
        toast("Sent from Xaman. It shows as completed once the ledger has the NFTs on both sides.");
        return false;
      }
      const wallet = linked.provider === "joey" ? "Joey" : "your wallet";
      toast(`Open ${wallet} and sign. This posts the swap. Every NFT switches hands, or nothing moves.`);
      const hash = await submitConnected(
        linked.provider,
        linked.address,
        parsed as { TransactionType: string } & Record<string, unknown>,
        { userToken: linked.userToken, appId: linked.appId, topic: linked.topic },
        { autofill: false },
      );
      for (let i = 0; i < 15; i += 1) {
        const confirmed = await confirmDeskSwap({ data: { id, hash: typeof hash === "string" ? hash : "" } });
        if (confirmed.settled) {
          toast.success("Completed. The NFTs switched hands.");
          return true;
        }
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      window.dispatchEvent(new Event("jungle-swap"));
      toast("Sent. It shows as completed once the ledger has the NFTs on both sides.");
      return false;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap was not submitted.");
      return false;
    } finally {
      window.dispatchEvent(new CustomEvent("jungle-wallet-done"));
      setBusy(false);
    }
  }
  return { me: linked?.address ?? "", busy, submitTxs, submitBatch, lockTrade, takeLocked, endLock, signDeskFirst, submitDeskLast };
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

function DeskSwapInbox({ account }: { account: string }) {
  const { busy, signDeskFirst, submitDeskLast } = useNftTx();
  const [rows, setRows] = useState<DeskSwap[]>([]);
  const [openId, setOpenId] = useState("");
  const [tick, setTick] = useState(0);
  const now = Math.floor(Date.now() / 1000) - RIPPLE_EPOCH;
  useEffect(() => {
    let on = true;
    void listDeskSwaps({ data: { account } })
      .then((res) => {
        if (on) setRows(res.swaps);
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [account, tick]);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener("jungle-swap", bump);
    return () => window.removeEventListener("jungle-swap", bump);
  }, []);
  useEffect(() => {
    if (!rows.some((swap) => swap.status === "signing" || swap.status === "cosigned")) return;
    const timer = window.setInterval(() => setTick((n) => n + 1), 8000);
    return () => window.clearInterval(timer);
  }, [rows]);
  const openRows = rows.filter((swap) => swap.status !== "settled");
  const doneRows = rows.filter((swap) => swap.status === "settled");
  const oldCount = openRows.filter((swap) => !swapWindowLive(swap, now)).length;
  async function closeOne(id: string) {
    const res = await cancelDeskSwap({ data: { id, account } });
    if (res.live) {
      toast("Closed on this list. If the 30 minutes are still running, send any other transaction from either wallet or the other side can still post it. No NFT moved from this button.");
    } else {
      toast.success("Closed. Nothing moved.");
    }
    if (openId === id) setOpenId("");
    setTick((n) => n + 1);
  }
  async function closeOld() {
    try {
      const res = await closeOldDeskSwaps({ data: { account } });
      toast.success(res.closed ? `Closed ${res.closed} old swap${res.closed === 1 ? "" : "s"}. Nothing moved.` : "No old swaps to close.");
      setOpenId("");
      setTick((n) => n + 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Those swaps were not closed.");
    }
  }
  return (
    <div className="mt-4 border border-line bg-paper p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Swaps</p>
          <p className="mt-1 text-xs text-mist">These stay on this tab only. Tap a swap to see what User 1 receives and what User 2 receives. A completed swap stays here. Open it for the transaction hash. Cancel clears one that has not finished. Close old swaps clears every unfinished one that is not inside its 30 minutes.</p>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={busy || oldCount === 0} onClick={() => void closeOld()}>
          Close old swaps
        </Button>
      </div>
      {!openRows.length ? <p className="mt-3 text-sm text-mist">No open swaps.</p> : null}
      {openRows.length ? (
        <ul className="mt-3 space-y-2">
          {openRows.map((swap) => (
            <DeskSwapRow
              key={swap.id}
              swap={swap}
              me={account}
              busy={busy}
              open={openId === swap.id}
              onToggle={() => setOpenId((cur) => (cur === swap.id ? "" : swap.id))}
              onClose={() => closeOne(swap.id)}
              onDone={() => setTick((n) => n + 1)}
              signFirst={signDeskFirst}
              signLast={submitDeskLast}
            />
          ))}
        </ul>
      ) : null}
      {doneRows.length ? (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-sm font-semibold">Completed</p>
          <p className="mt-1 text-xs text-mist">Tap one to see the transaction hash.</p>
          <ul className="mt-3 space-y-2">
            {doneRows.map((swap) => (
              <DeskSwapRow
                key={swap.id}
                swap={swap}
                me={account}
                busy={busy}
                open={openId === swap.id}
                onToggle={() => setOpenId((cur) => (cur === swap.id ? "" : swap.id))}
                onClose={() => closeOne(swap.id)}
                onDone={() => setTick((n) => n + 1)}
                signFirst={signDeskFirst}
                signLast={submitDeskLast}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function DeskSwapRow({
  swap,
  me,
  busy,
  open,
  onToggle,
  onClose,
  onDone,
  signFirst,
  signLast,
}: {
  swap: DeskSwap;
  me: string;
  busy: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => Promise<void>;
  onDone: () => void;
  signFirst: (id: string) => Promise<"signed" | "waiting" | false>;
  signLast: (id: string) => Promise<boolean>;
}) {
  const now = Math.floor(Date.now() / 1000) - RIPPLE_EPOCH;
  const step = deskStep(swap, me, now);
  const other = me === swap.maker ? swap.taker : swap.maker;
  const user1Gets = swap.takerNfts;
  const user2Gets = swap.makerNfts;
  const faces = useNftFaces([...user1Gets, ...user2Gets]);
  const you1 = me === swap.maker;
  const you2 = me === swap.taker;
  const canAccept = step === "answer";
  const canSign = step === "ready" || step === "cosign" || step === "submit";
  async function run(task: () => Promise<unknown>, done: string) {
    try {
      await task();
      toast.success(done);
      onDone();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap did not update.");
    }
  }
  async function sign() {
    try {
      if (step === "ready" || step === "cosign") {
        const signed = await signFirst(swap.id);
        if (signed === "waiting") {
          onDone();
          return;
        }
        if (!signed) throw new Error("The 30 minutes started. Sign in the wallet you already connected.");
        toast.success("Signed in this wallet.");
        onDone();
        return;
      }
      if (step === "submit") {
        const posted = await signLast(swap.id);
        if (posted) onDone();
        return;
      }
      toast(step === "answer" ? "Accept the swap before you sign." : "It is not your turn to sign yet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap was not signed.");
    }
  }
  const done = swap.status === "settled";
  return (
    <li className="border border-line bg-canvas">
      <div className="flex items-stretch">
        <button type="button" className="min-w-0 flex-1 p-2 text-left" aria-expanded={open} onClick={onToggle}>
          <p className="text-xs font-semibold">
            {done ? "Completed" : "With"} {shortAddr(other)}
            <span className="ml-1 font-normal text-faint">{open ? "Hide" : "Open"}</span>
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <MiniFaces label={you1 ? "User 1 receives · you" : "User 1 receives"} ids={user1Gets} faces={faces} xrp={swap.takerXrp} />
            <MiniFaces label={you2 ? "User 2 receives · you" : "User 2 receives"} ids={user2Gets} faces={faces} xrp={swap.makerXrp} />
          </div>
        </button>
        {done ? null : (
          <button
            type="button"
            className="min-h-11 min-w-[4.5rem] shrink-0 border-l border-line px-2 text-xs font-semibold text-mist"
            disabled={busy}
            onClick={() => void onClose().catch((error) => toast.error(error instanceof Error ? error.message : "The swap was not closed."))}
          >
            Cancel
          </button>
        )}
      </div>
      {open ? (
        <div className="border-t border-line p-2">
          <p className="text-sm font-semibold">What is swapped</p>
          <p className="mt-1 text-xs text-mist">User 1 is {shortAddr(swap.maker)}{you1 ? " (you)" : ""}. User 2 is {shortAddr(swap.taker)}{you2 ? " (you)" : ""}.</p>
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <SwapSide label={you1 ? "User 1 receives · you" : "User 1 receives"} ids={user1Gets} faces={faces} xrp={swap.takerXrp} sign="+" />
            <SwapSide label={you2 ? "User 2 receives · you" : "User 2 receives"} ids={user2Gets} faces={faces} xrp={swap.makerXrp} sign="+" />
          </div>
          <p className="mt-2 text-xs text-mist">{deskCopy(step, swap, shortAddr(other))}</p>
          {done ? <SwapHash hash={swap.hash} /> : null}
          {!done && (step === "cosign" || step === "wait_cosign" || step === "submit" || step === "wait_submit") ? (
            <p className="mt-1 text-2xs text-faint">Do not use this wallet anywhere else until this swap is done. Any other transaction from either wallet stops it, and nothing moves.</p>
          ) : null}
          {!done && me === swap.cosigner && (step === "cosign" || step === "wait_cosign") ? (
            <button
              type="button"
              className="mt-2 text-xs font-semibold text-azure"
              disabled={busy}
              onClick={() => void run(() => handFirstSignature({ data: { id: swap.id, account: me } }), "The other wallet will sign first in the wallet they connected. You sign and post in this one.")}
            >
              I'll sign and post in this wallet
            </button>
          ) : null}
          {done ? null : (
            <div className="mt-3 grid grid-cols-3 gap-1">
              <Button
                size="sm"
                className="h-11 px-1 text-xs"
                disabled={busy || !canAccept}
                onClick={() => void run(() => answerDeskSwap({ data: { id: swap.id, account: me, accept: true } }), "You agreed. Nothing is signed yet.")}
              >
                Accept
              </Button>
              <Button size="sm" className="h-11 px-1 text-xs" disabled={busy || !canSign} onClick={() => void sign()}>
                Sign
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="h-11 px-1 text-xs"
                disabled={busy}
                onClick={() => void onClose().catch((error) => toast.error(error instanceof Error ? error.message : "The swap was not closed."))}
              >
                Close swap
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}

function SwapHash({ hash }: { hash: string }) {
  const clean = /^[A-F0-9]{64}$/.test(hash) ? hash : "";
  return (
    <div className="mt-3 border border-line bg-paper p-2">
      <p className="text-2xs font-semibold tracking-brand text-faint">TRANSACTION HASH</p>
      {clean ? (
        <>
          <p className="num mt-1 break-all text-xs">{clean}</p>
          <div className="mt-2 flex flex-wrap gap-3">
            <button
              type="button"
              className="text-xs font-semibold text-azure"
              onClick={() => {
                void navigator.clipboard.writeText(clean).then(
                  () => toast.success("Hash copied."),
                  () => toast.error("Could not copy the hash."),
                );
              }}
            >
              Copy
            </button>
            <a className="text-xs font-semibold text-azure" href={`https://xrpscan.com/tx/${clean}`} target="_blank" rel="noreferrer">
              View on XRPSCan
            </a>
          </div>
        </>
      ) : (
        <p className="mt-1 text-xs text-mist">This swap completed, but the transaction hash was not stored.</p>
      )}
    </div>
  );
}

function swapWindowLive(swap: DeskSwap, now: number) {
  return (swap.status === "signing" || swap.status === "cosigned") && swap.expiration > now;
}

function MiniFaces({
  label,
  ids,
  faces,
  xrp,
}: {
  label: string;
  ids: string[];
  faces: Record<string, { name: string; image: string }>;
  xrp: string;
}) {
  const extra = dropsLabel(xrp);
  return (
    <div className="min-w-0">
      <p className="truncate text-2xs text-mist">{label}</p>
      <div className="mt-1 flex gap-1">
        {ids.slice(0, 4).map((id) => (
          <span key={id} className="size-10 shrink-0">
            <FaceArt image={faces[id]?.image ?? ""} fallback={`#${id.slice(-4)}`} />
          </span>
        ))}
      </div>
      {extra ? <p className="num mt-1 text-2xs font-semibold">+ {extra}</p> : null}
    </div>
  );
}

function dropsLabel(drops: string) {
  const n = Number(drops) / 1_000_000;
  if (!(n > 0) || !Number.isFinite(n)) return "";
  return `${formatXrp(n)} XRP`;
}

function xrpChip(amount: string, sign: "+" | "–") {
  const n = Number(amount);
  if (!(n > 0) || !Number.isFinite(n)) return "";
  return `${sign} ${formatXrp(n)} XRP`;
}

function isNftLookup(text: string) {
  if (/[A-Fa-f0-9]{64}/.test(text)) return true;
  return /^https?:\/\//i.test(text.trim());
}

function collectionFromItem(item: NftItem): NftCollection {
  return {
    name: item.collectionName || (item.taxon ? `Taxon ${item.taxon}` : "Collection"),
    issuer: item.issuer,
    taxon: item.taxon,
    volumeXrp: 0,
    sales: 0,
    floorXrp: 0,
    supply: 0,
    nftId: item.id,
    verified: false,
    image: item.collectionImage || item.image,
    slug: "",
    biddsId: "",
    sources: item.collectionSource ? [item.collectionSource] : [],
  };
}

function useNftFaces(ids: string[]) {
  const key = [...new Set(ids.filter((id) => NFT_HEX.test(id)))].sort().join(",");
  const [art, setArt] = useState<Record<string, { name: string; image: string }>>({});
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!list.length) return;
    let on = true;
    const apply = (rows: { id: string; name: string; image: string }[]) => {
      setArt((cur) => {
        const next = { ...cur };
        for (const row of rows) {
          const prev = next[row.id];
          next[row.id] = { name: row.name || prev?.name || "", image: row.image || prev?.image || "" };
        }
        return next;
      });
    };
    void loadHeldArt({ data: { ids: list.slice(0, 24), quick: true } })
      .then((res) => {
        if (!on) return;
        apply(res.art);
        const missing = list.filter((id) => !res.art.some((row) => row.id === id && row.image));
        if (!missing.length) return;
        return loadHeldArt({ data: { ids: missing.slice(0, 24), quick: false } }).then((slow) => {
          if (on) apply(slow.art);
        });
      })
      .catch(() => undefined);
    return () => {
      on = false;
    };
  }, [key]);
  return art;
}

function SwapSide({
  label,
  ids,
  faces,
  xrp,
  sign,
}: {
  label: string;
  ids: string[];
  faces: Record<string, { name: string; image: string }>;
  xrp: string;
  sign: "+" | "–";
}) {
  const extra = dropsLabel(xrp);
  return (
    <div>
      <p className="text-2xs text-mist">{label}</p>
      <div className={cn("mt-1 grid gap-1", ids.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {ids.map((id) => {
          const face = faces[id];
          return (
            <div key={id} className="border border-line bg-paper p-1">
              <FaceArt image={face?.image ?? ""} fallback={`#${id.slice(-4)}`} />
              <span className="mt-1 block truncate text-2xs">{face?.name || shortAddr(id)}</span>
            </div>
          );
        })}
      </div>
      {extra ? <p className="num mt-1 text-xs font-semibold">{sign} {extra}</p> : null}
    </div>
  );
}

function FaceArt({ image, fallback }: { image: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [image]);
  const src = image && !failed ? artSrc(image) : "";
  return (
    <span className="grid aspect-square place-items-center overflow-hidden bg-ice text-2xs font-semibold text-azure">
      {src ? (
        <img src={src} alt="" className="size-full object-cover" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        fallback
      )}
    </span>
  );
}

function OpenOffers({ account }: { account: string }) {
  const { me, busy, submitTxs } = useNftTx();
  const setSignIn = useDesk((s) => s.setSignIn);
  const [offers, setOffers] = useState<OpenNftOffer[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const faces = useNftFaces(offers.map((offer) => offer.nftId));
  const now = Math.floor(Date.now() / 1000) - RIPPLE_EPOCH;

  useEffect(() => {
    if (!account) {
      setOffers([]);
      return;
    }
    let on = true;
    setLoading(true);
    void listOpenNftOffers({ data: { account } })
      .then((res) => {
        if (!on) return;
        setOffers(res.offers);
        setPicked([]);
      })
      .catch((error) => {
        if (on) toast.error(error instanceof Error ? error.message : "Could not read open offers.");
      })
      .finally(() => {
        if (on) setLoading(false);
      });
    return () => {
      on = false;
    };
  }, [account, tick]);

  function oldIds() {
    return offers.filter((offer) => (offer.expiration > 0 && offer.expiration <= now) || (offer.sell && offer.xrp === 0 && !offer.token)).map((offer) => offer.id);
  }

  async function cancel(ids: string[]) {
    if (!me) {
      setSignIn(true);
      return;
    }
    const unique = [...new Set(ids)].slice(0, 32);
    if (!unique.length) {
      toast.error("Tick the offers to cancel, or there are no old ones.");
      return;
    }
    const txs: Array<{ TransactionType: string } & Record<string, unknown>> = [];
    for (let i = 0; i < unique.length; i += 8) {
      txs.push({ TransactionType: "NFTokenCancelOffer", Account: me, NFTokenOffers: unique.slice(i, i + 8) });
    }
    const hashes = await submitTxs(txs);
    if (!hashes) return;
    toast.success(unique.length === 1 ? "Cancel is in your wallet." : `Cancel for ${unique.length} offers is in your wallet.`);
    setTick((n) => n + 1);
  }

  return (
    <div className="mt-3 border border-line bg-paper p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold">Your open offers</p>
          <p className="mt-1 text-xs text-mist">These are already on the ledger. Remove old offers cancels the ones you tick. That does not move an NFT.</p>
        </div>
        <Button
          type="button"
          disabled={busy || !account}
          onClick={() => {
            if (!account) {
              setSignIn(true);
              return;
            }
            const ids = picked.length ? picked : oldIds();
            void cancel(ids);
          }}
        >
          {busy ? "Waiting for your wallet…" : "Remove old offers"}
        </Button>
      </div>
      {!account ? <p className="mt-3 text-sm text-mist">Connect a wallet to see offers you can cancel.</p> : null}
      {account && loading && offers.length === 0 ? <p className="mt-3 text-sm text-mist">Reading your offers…</p> : null}
      {account && !loading && offers.length === 0 ? <p className="mt-3 text-sm text-mist">No open NFT offers on this wallet.</p> : null}
      {offers.length > 0 ? (
        <>
          <button
            type="button"
            className="mt-3 text-xs font-semibold text-azure"
            onClick={() => setPicked((cur) => (cur.length === offers.length ? [] : offers.map((offer) => offer.id)))}
          >
            {picked.length === offers.length ? "Clear selection" : "Select all"}
          </button>
          <ul className="mt-2 space-y-2">
            {offers.map((offer) => {
              const face = faces[offer.nftId];
              const on = picked.includes(offer.id);
              const expired = offer.expiration > 0 && offer.expiration <= now;
              const stale = expired || (offer.sell && offer.xrp === 0 && !offer.token);
              const price = offer.token ? offer.token : offer.xrp > 0 ? `${formatXrp(offer.xrp)} XRP` : "0 XRP";
              return (
                <li key={offer.id} className="flex items-center gap-2 border border-line bg-canvas p-2">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-azure"
                    checked={on}
                    aria-label={`Select offer ${offer.id.slice(-4)}`}
                    onChange={() => setPicked((cur) => (cur.includes(offer.id) ? cur.filter((id) => id !== offer.id) : [...cur, offer.id]))}
                  />
                  <span className="size-14 shrink-0">
                    <FaceArt image={face?.image ?? ""} fallback={`#${offer.nftId.slice(-4)}`} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{face?.name || `NFT …${offer.nftId.slice(-4)}`}</span>
                    <span className="mt-0.5 block text-xs text-mist">
                      {offer.sell ? "Sell" : "Bid"} · {price}
                      {offer.destination ? ` · ${shortAddr(offer.destination)}` : ""}
                      {expired ? " · Expired" : ""}
                      {stale && !expired ? " · Old" : ""}
                    </span>
                  </span>
                  <button type="button" className="min-h-11 shrink-0 px-2 text-xs font-semibold text-azure" disabled={busy} onClick={() => void cancel([offer.id])}>
                    Cancel
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function deskStep(swap: DeskSwap, me: string, now: number) {
  if (swap.status === "proposed") return me === swap.taker ? "answer" : "wait_answer";
  if (swap.status === "agreed" || swap.status === "expired") return "ready";
  if (swap.status === "signing") {
    if (swap.expiration < now + 180) return "ready";
    return me === swap.cosigner ? "cosign" : "wait_cosign";
  }
  if (swap.status === "cosigned") {
    if (swap.expiration <= now) return "ready";
    return me === swap.submitter ? "submit" : "wait_submit";
  }
  return "done";
}

function deskCopy(step: string, swap: DeskSwap, other: string) {
  if (step === "answer") return `${other} offered you this swap. Nothing is signed, and there is no clock until you both say you are ready.`;
  if (step === "wait_answer") return `Waiting for ${other} to accept or decline. Nothing is signed yet.`;
  if (step === "ready") {
    return swap.status === "agreed"
      ? "You both agreed. Tap Sign. You stay in the wallet you connected. One wallet signs first. The other signs and posts. Joey to Joey, Xaman to Xaman, or one of each."
      : "This version finished and nothing moved. Start it again for a fresh 30 minutes.";
  }
  if (step === "cosign") return "Sign your side in this wallet. Nothing is posted until the other wallet finishes in the wallet they connected.";
  if (step === "wait_cosign") return "The other wallet signs first in Xaman or Joey, whichever they connected. You stay here and post after that.";
  if (step === "submit") return `${other} has signed. Sign and post in this wallet. The approval lists both sides. If any NFT cannot move, nothing moves.`;
  if (step === "wait_submit") return `You have signed in this wallet. ${other} signs and posts in the wallet they connected.`;
  if (swap.status === "settled") return "Done. The NFTs swapped in one go. No swap fee and no royalty.";
  return "This swap is finished.";
}

function SwapForm({ item, held, mine, locked }: { item: NftItem; held: NftItem[]; mine: boolean; locked: boolean }) {
  const { me, busy } = useNftTx();
  const [give, setGive] = useState("");
  const [want, setWant] = useState("");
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
    const linkedNow = useDesk.getState().linked;
    if (!linkedNow) {
      useDesk.getState().setSignIn(true);
      return;
    }
    try {
      await proposeDeskSwap({ data: { account: me, taker: dest, giveIds: [giveId], wantIds: [wantId], giveXrp: "", wantXrp: "" } });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The swap was not proposed. Nothing was signed.");
      return;
    }
    toast.success("Swap proposed. It is on the Peer to peer tab. Nothing is signed, and there is no clock until they accept.");
    window.dispatchEvent(new CustomEvent("jungle-swap"));
  }

  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="text-xs font-semibold">NFT for NFT</p>
      <p className="mt-1 text-xs text-mist">Nothing is signed. Paste any NFT on the ledger. They accept or decline with no clock. Then you each sign once within 30 minutes, or nothing moves. No swap fee and no royalty.</p>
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
    </div>
  );
}

function TradePreview({ give, get, giveXrp, getXrp }: { give: (NftItem | null)[]; get: (NftItem | null)[]; giveXrp: string; getXrp: string }) {
  return (
    <div className="mt-2 border border-line bg-paper p-2">
      <p className="text-xs font-semibold">Trade preview</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <PreviewSide label="You give" items={give} xrp={giveXrp} sign="–" />
        <PreviewSide label="You get" items={get} xrp={getXrp} sign="+" />
      </div>
    </div>
  );
}

function PreviewSide({ label, items, xrp, sign }: { label: string; items: (NftItem | null)[]; xrp: string; sign: "+" | "–" }) {
  const chip = xrpChip(xrp, sign);
  return (
    <div>
      <p className="text-2xs text-mist">{label}</p>
      <div className={cn("mt-1 grid gap-1", items.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
        {items.map((nft, index) => (
          <PreviewSlot key={nft?.id ?? `${label}-${index}`} nft={nft} />
        ))}
      </div>
      {chip ? <p className="num mt-1 text-xs font-semibold">{chip}</p> : null}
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
