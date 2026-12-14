import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { formatXrp, shortAddr } from "@/lib/format";
import { loadCollection, loadHeld, loadNft, listNftCollections, collectionCovers, type NftCollection, type NftItem, type NftOffer } from "@/lib/nfts";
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

  async function openCollection(row: NftCollection) {
    setPicked(row);
    setIssuer(row.issuer);
    setTaxon(String(row.taxon));
    setLoading(true);
    setOpen("");
    try {
      const res = await loadCollection({ data: { issuer: row.issuer, taxon: String(row.taxon) } });
      setItems(res.items);
      if (!res.items.length) toast.error("That collection has no NFTs on the ledger.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not open that collection.");
    } finally {
      setLoading(false);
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

  const shown = tab === "market" ? items.filter((item) => item.sell) : items;

  return (
    <div className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-5">
      <p className="text-sm font-semibold tracking-tight text-azure">trade without monkey business</p>
      <h1 className="mt-1 text-lg font-semibold tracking-tight">NFTs</h1>
      <p className="mt-1 max-w-xl text-sm text-mist">
        Buy, sell, auction, and trade peer to peer on the XRP Ledger. Every move waits for your wallet. Prices are in XRP.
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
          onOpen={(row) => void openCollection(row)}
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
        <button type="button" onClick={() => setPicked(null)} className="mt-4 text-sm font-semibold text-azure">
          All collections
        </button>
      ) : null}

      {tab === "market" && !picked ? null : loading ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Reading the ledger…</p>
      ) : tab === "p2p" ? (
        one ? (
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            <NftCard item={one} tab={tab} open onToggle={() => undefined} />
          </ul>
        ) : (
          <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">Paste an NFT ID to offer it to one address, or to bid only that owner can take.</p>
        )
      ) : shown.length === 0 ? (
        <p className="mt-3 border border-line bg-paper px-4 py-10 text-center text-sm text-mist">
          {tab === "market" && items.length > 0 ? "None of these have an open XRP listing." : "Nothing to show yet."}
        </p>
      ) : (
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((item) => (
            <NftCard key={item.id} item={item} tab={tab} open={open === item.id} onToggle={() => setOpen((cur) => (cur === item.id ? "" : item.id))} />
          ))}
        </ul>
      )}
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

function CoverArt({ image, fallback }: { image: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  const src = cafeImage(image);
  if (!src || failed) return fallback;
  return <img src={src} alt="" className="size-full object-cover" onError={() => setFailed(true)} />;
}

function cafeImage(image: string) {
  const name = image.match(/cdn\.xrp\.cafe\/([a-z0-9-]+\.webp)/i)?.[1];
  if (!name) return image;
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

function NftCard({ item, tab, open, onToggle }: { item: NftItem; tab: Tab; open: boolean; onToggle: () => void }) {
  const linked = useDesk((s) => s.linked);
  const mine = linked?.address === item.owner;
  return (
    <li className="border border-line bg-paper">
      <button type="button" onClick={onToggle} className="block w-full text-left">
        <NftArt item={item} />
        <div className="px-3 py-2">
          <p className="truncate font-semibold">{item.name || `#${item.serial || "NFT"}`}</p>
          <p className="mt-0.5 text-2xs text-mist">
            {shortAddr(item.owner)} · taxon {item.taxon}
            {item.royaltyPct > 0 ? ` · royalty ${item.royaltyPct}%` : ""}
          </p>
          <p className="num mt-1 text-sm">{item.sell ? `${formatXrp(item.sell.xrp)} XRP` : item.bids[0] ? `Bid ${formatXrp(item.bids[0].xrp)} XRP` : "No XRP listing"}</p>
        </div>
      </button>
      {open ? <NftDesk item={item} tab={tab} mine={mine} /> : null}
    </li>
  );
}

function NftArt({ item }: { item: NftItem }) {
  const [failed, setFailed] = useState(false);
  return (
    <div className="grid aspect-square place-items-center bg-ice text-sm font-semibold text-azure">
      {item.image && !failed ? (
        <img src={item.image} alt="" className="size-full object-cover" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      ) : (
        `#${item.serial || item.id.slice(0, 4)}`
      )}
    </div>
  );
}

function NftDesk({ item, tab, mine }: { item: NftItem; tab: Tab; mine: boolean }) {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const [price, setPrice] = useState("");
  const [peer, setPeer] = useState("");
  const [hours, setHours] = useState("24");
  const [busy, setBusy] = useState(false);
  const me = linked?.address ?? "";

  async function send(tx: { TransactionType: string } & Record<string, unknown>, done: string) {
    if (!linked) {
      setSignIn(true);
      return;
    }
    setBusy(true);
    try {
      toast("Open your wallet and approve this NFT transaction.");
      await submitConnectedList(linked.provider, me, [tx], { userToken: linked.userToken, appId: linked.appId, topic: linked.topic });
      toast.success(done);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The NFT transaction was not submitted.");
    } finally {
      setBusy(false);
    }
  }

  function buy(offer: NftOffer) {
    if (offer.owner === me) {
      toast.error("That offer is already yours.");
      return;
    }
    void send({ TransactionType: "NFTokenAcceptOffer", Account: me, NFTokenSellOffer: offer.id }, "Buy is in your wallet.");
  }

  function acceptBid(offer: NftOffer) {
    if (!mine) {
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
    if (!mine) {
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
    if (mine) {
      toast.error("You already hold this NFT.");
      return;
    }
    if (!item.owner) {
      toast.error("The holder is not on this record yet.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: item.owner,
        Destination: item.owner,
        Expiration: rippleHours(hours),
      },
      "Bid is in your wallet.",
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
      if (!mine) {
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
    if (!item.owner || dest !== item.owner) {
      toast.error("A bid can only name the current holder.");
      return;
    }
    void send(
      {
        TransactionType: "NFTokenCreateOffer",
        Account: me,
        NFTokenID: item.id,
        Amount: drops,
        Owner: item.owner,
        Destination: item.owner,
      },
      "Peer bid is in your wallet.",
    );
  }

  const ownOffers = item.yours.filter((offer) => offer.owner === me);

  return (
    <div className="border-t border-line bg-canvas px-3 py-3">
      <p className="break-all text-2xs text-faint">{item.id}</p>
      {tab === "market" && item.sell ? (
        <Button className="mt-3 w-full" disabled={busy} onClick={() => buy(item.sell!)}>
          {busy ? "Waiting for your wallet…" : `Buy for ${formatXrp(item.sell.xrp)} XRP`}
        </Button>
      ) : null}
      {tab === "auction" ? (
        <>
          <p className="mt-2 text-xs text-mist">A bid expires. Buy now is a sell offer that expires. The holder accepts a bid.</p>
          {item.bids.slice(0, 4).map((offer) => (
            <div key={offer.id} className="mt-2 flex items-center justify-between gap-2 text-sm">
              <span className="num">
                {formatXrp(offer.xrp)} XRP
                <span className="ml-1 text-2xs text-faint">{shortAddr(offer.owner)}</span>
              </span>
              {mine ? (
                <button type="button" className="text-xs font-semibold text-azure" onClick={() => acceptBid(offer)}>
                  Accept
                </button>
              ) : null}
            </div>
          ))}
          <Amount value={price} onChange={setPrice} label={mine ? "Buy-now price, XRP" : "Your bid, XRP"} />
          <HourPick hours={hours} onChange={setHours} />
          <Button className="mt-3 w-full" disabled={busy} onClick={() => (mine ? listSell(true) : bid())}>
            {busy ? "Waiting for your wallet…" : mine ? "Sign buy now" : "Sign bid"}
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
        </>
      ) : null}
      {tab === "yours" && mine ? (
        <>
          <Amount value={price} onChange={setPrice} label="Sell price, XRP" />
          <Button className="mt-3 w-full" disabled={busy} onClick={() => listSell(false)}>
            {busy ? "Waiting for your wallet…" : "Sign sell offer"}
          </Button>
          {item.bids.slice(0, 3).map((offer) => (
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
