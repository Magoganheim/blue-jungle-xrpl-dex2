import { createServerFn } from "@tanstack/react-start";

const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;
const NFT_ID = /^[A-F0-9]{64}$/;
const CLIO = ["https://s2-clio.ripple.com", "https://xrplcluster.com"];
const LEDGER = ["https://xrplcluster.com", "https://s1.ripple.com:51234"];

export type NftOffer = {
  id: string;
  owner: string;
  xrp: number;
  drops: string;
  destination: string;
  expiration: number;
  sell: boolean;
};

export type NftItem = {
  id: string;
  issuer: string;
  owner: string;
  taxon: number;
  serial: number;
  name: string;
  image: string;
  royaltyPct: number;
  sell: NftOffer | null;
  bids: NftOffer[];
  yours: NftOffer[];
  valueXrp: number;
  rarityRank: number;
};

export type NftSwap = {
  id: string;
  fromAddress: string;
  fromNft: string;
  toAddress: string;
  toNft: string;
  offerId: string;
};

export type NftCollection = {
  name: string;
  issuer: string;
  taxon: number;
  volumeXrp: number;
  sales: number;
  floorXrp: number;
  supply: number;
  nftId: string;
  verified: boolean;
  image: string;
  slug: string;
  biddsId: string;
  sources: string[];
};

export const listNftCollections = createServerFn({ method: "POST" })
  .validator((input: { page?: number; query?: string }) => {
    const page = Math.floor(Number(input?.page ?? 1));
    const query = String(input?.query ?? "").trim().slice(0, 60);
    if (!Number.isFinite(page) || page < 1 || page > 400) throw new Error("Bad page.");
    return { page, query };
  })
  .handler(async ({ data }) => {
    const key = `${data.query.toLowerCase()}:${data.page}`;
    const hit = colCache.get(key);
    if (hit && Date.now() - hit.at < 120_000) return hit.body;
    const [cafe, bidds, first] = await Promise.all([pageCafe(data.page, data.query), pageBidds(data.page, data.query), pageFirst(data.page, data.query)]);
    if (!cafe.ok && bidds.length === 0 && first.length === 0) throw new Error("The collection list is not available right now.");
    const collections = mergeCollections([...cafe.collections, ...bidds, ...first]);
    const total = cafe.total || collections.length;
    const pages = cafe.pages || (bidds.length === 20 || first.length === 20 ? data.page + 1 : Math.max(data.page, 1));
    const body = { collections, page: data.page, pages, total };
    colCache.set(key, { at: Date.now(), body });
    return body;
  });

export const collectionCovers = createServerFn({ method: "POST" })
  .validator((input: { ids?: unknown }) => {
    const ids = Array.isArray(input?.ids) ? input.ids : [];
    return {
      ids: [...new Set(ids.map((id) => String(id ?? "").trim().toUpperCase()).filter((id) => /^[A-F0-9]{64}$/.test(id)))].slice(0, 24),
    };
  })
  .handler(async ({ data }) => {
    const images: Record<string, string> = {};
    await Promise.all(
      data.ids.map(async (id) => {
        images[id] = await coverFor(id);
      }),
    );
    return { images };
  });

const coverCache = new Map<string, string>();

async function coverFor(id: string) {
  const hit = coverCache.get(id);
  if (hit != null) return hit;
  try {
    const info = await clio("nft_info", { nft_id: id, ledger_index: "validated" });
    const meta = await readMeta(decodeHex(String(info?.uri ?? "")));
    coverCache.set(id, meta.image);
    return meta.image;
  } catch {
    coverCache.set(id, "");
    return "";
  }
}

const colCache = new Map<string, { at: number; body: { collections: NftCollection[]; page: number; pages: number; total: number } }>();

function fromCafe(row: unknown): NftCollection[] {
  if (!row || typeof row !== "object") return [];
  const rec = row as Record<string, unknown>;
  const issuer = String(rec.issuer ?? "");
  if (!ADDR.test(issuer)) return [];
  const taxon = Number(rec.token_taxon ?? 0);
  const floorDrops = Number(rec.FloorPrice ?? 0);
  const volDrops = Number(rec.collectionVolume24hr ?? 0);
  const supply = Number(rec.total_collection_size ?? 0);
  const slug = typeof rec.vanity_url_fragment === "string" ? rec.vanity_url_fragment.slice(0, 80) : "";
  return [
    {
      name: String(rec.collection_name ?? `Taxon ${taxon}`).slice(0, 80),
      issuer,
      taxon: Number.isFinite(taxon) ? taxon : 0,
      volumeXrp: Number.isFinite(volDrops) ? volDrops / 1_000_000 : 0,
      sales: 0,
      floorXrp: Number.isFinite(floorDrops) ? floorDrops / 1_000_000 : 0,
      supply: Number.isFinite(supply) ? supply : 0,
      nftId: "",
      verified: rec.verified === 1 || rec.verified === true,
      image: typeof rec.collection_img === "string" ? rec.collection_img : "",
      slug,
      biddsId: "",
      sources: noteSources(["xrp.cafe"], rec),
    },
  ];
}

async function pageCafe(page: number, query: string) {
  try {
    const params = new URLSearchParams({ search: query, pageNumber: String(page - 1) });
    const response = await fetch(`https://api.xrp.cafe/api/collections?${params}`, {
      headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0", referer: "https://xrp.cafe/collections" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return { ok: false, collections: [] as NftCollection[], total: 0, pages: 0 };
    const json = (await response.json()) as { collections?: unknown; totalAmount?: unknown };
    const collections = Array.isArray(json.collections) ? json.collections.flatMap((row) => fromCafe(row)) : [];
    const total = Number(json.totalAmount ?? 0) || collections.length;
    const pages = total > 0 ? Math.ceil(total / 20) : page;
    return { ok: true, collections, total, pages };
  } catch {
    return { ok: false, collections: [] as NftCollection[], total: 0, pages: 0 };
  }
}

async function pageBidds(page: number, query: string) {
  try {
    const params = new URLSearchParams({
      chain_id: "xrpl",
      page: String(page),
      per_page: "20",
      sort: "daily_volume_all",
      order: "desc",
      period: "day",
      "filters[status]": "active",
      "filters[listed_nfts]": "true",
    });
    if (query) params.set("search", query);
    const response = await fetch(`https://api.bidds.com/api/collections?${params}`, {
      headers: { accept: "application/json", origin: "https://bidds.com", referer: "https://bidds.com/collections", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { data?: unknown };
    return Array.isArray(json.data) ? json.data.flatMap((row) => fromBidds(row)) : [];
  } catch {
    return [];
  }
}

async function pageFirst(page: number, query: string) {
  const urls = [
    `https://nft.firstledger.net/api/collections?search=${encodeURIComponent(query)}&page=${page}`,
    `https://nft.firstledger.net/api/v1/collections?search=${encodeURIComponent(query)}&page=${page}`,
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { accept: "application/json", referer: "https://nft.firstledger.net/", "user-agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as unknown;
      const rows = asRows(json);
      const collections = rows.flatMap((row) => fromFirst(row));
      if (collections.length) return collections;
    } catch {
      /* try the next First Ledger path */
    }
  }
  return [];
}

function fromBidds(row: unknown): NftCollection[] {
  if (!row || typeof row !== "object") return [];
  const rec = row as Record<string, unknown>;
  const issuer = String(rec.issuer_wallet ?? "");
  if (!ADDR.test(issuer) || (rec.chain_id != null && rec.chain_id !== "xrpl")) return [];
  const taxon = Number(rec.nft_taxon ?? 0);
  const floorType = String(rec.floor_price_type ?? "xrp").toLowerCase();
  const floor = Number(rec.floor_price ?? 0);
  const volume = Number(rec.daily_volume_all ?? rec.daily_volume ?? 0);
  const supply = Number(rec.nfts_count ?? 0);
  const slug = typeof rec.slug === "string" ? rec.slug.slice(0, 80) : "";
  return [
    {
      name: String(rec.name ?? slug ?? `Taxon ${taxon}`).slice(0, 80),
      issuer,
      taxon: Number.isFinite(taxon) ? taxon : 0,
      volumeXrp: Number.isFinite(volume) ? volume : 0,
      sales: Number(rec.sales_count_daily_all ?? 0) || 0,
      floorXrp: floorType === "xrp" || floorType === "" ? (Number.isFinite(floor) ? floor : 0) : 0,
      supply: Number.isFinite(supply) ? supply : 0,
      nftId: "",
      verified: rec.validation_status === "partner" || rec.validation_status === "validated",
      image: typeof rec.picture_url === "string" ? rec.picture_url : "",
      slug,
      biddsId: String(rec.id ?? "").replace(/\D/g, "").slice(0, 16),
      sources: noteSources(["bidds"], rec),
    },
  ];
}

function fromFirst(row: unknown): NftCollection[] {
  if (!row || typeof row !== "object") return [];
  const rec = row as Record<string, unknown>;
  const issuer = String(rec.issuer ?? rec.issuer_wallet ?? rec.issuerAddress ?? "");
  if (!ADDR.test(issuer)) return [];
  const taxon = Number(rec.taxon ?? rec.nft_taxon ?? rec.token_taxon ?? 0);
  const floor = Number(rec.floorXrp ?? rec.floor_price ?? rec.floor ?? 0);
  const volume = Number(rec.volumeXrp ?? rec.volume24h ?? rec.volume ?? 0);
  const image = [rec.image, rec.image_url, rec.picture_url, rec.thumbnail, rec.logo].find((value) => typeof value === "string") ?? "";
  const slug = typeof rec.slug === "string" ? rec.slug.slice(0, 80) : "";
  return [
    {
      name: String(rec.name ?? rec.collection_name ?? slug ?? `Taxon ${taxon}`).slice(0, 80),
      issuer,
      taxon: Number.isFinite(taxon) ? taxon : 0,
      volumeXrp: Number.isFinite(volume) ? volume : 0,
      sales: 0,
      floorXrp: Number.isFinite(floor) ? floor : 0,
      supply: Number(rec.supply ?? rec.items ?? 0) || 0,
      nftId: "",
      verified: false,
      image: String(image),
      slug,
      biddsId: "",
      sources: ["firstledger"],
    },
  ];
}

function noteSources(base: string[], rec: Record<string, unknown>) {
  const site = [rec.website, rec.external_url, rec.url, rec.twitter_url, rec.bio].filter((value) => typeof value === "string").join(" ").toLowerCase();
  const sources = [...base];
  if (site.includes("firstledger.net")) sources.push("firstledger");
  if (site.includes("bidds.com")) sources.push("bidds");
  if (site.includes("xrp.cafe")) sources.push("xrp.cafe");
  return [...new Set(sources)];
}

function mergeCollections(rows: NftCollection[]) {
  const map = new Map<string, NftCollection>();
  for (const row of rows) {
    const key = `${row.issuer}:${row.taxon}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...row, sources: [...row.sources] });
      continue;
    }
    prev.sources = [...new Set([...prev.sources, ...row.sources])];
    if (!prev.image && row.image) prev.image = row.image;
    if (!prev.slug && row.slug) prev.slug = row.slug;
    if (!prev.biddsId && row.biddsId) prev.biddsId = row.biddsId;
    if (!(prev.floorXrp > 0) && row.floorXrp > 0) prev.floorXrp = row.floorXrp;
    if (row.volumeXrp > prev.volumeXrp) prev.volumeXrp = row.volumeXrp;
    if (row.supply > prev.supply) prev.supply = row.supply;
    if (row.verified) prev.verified = true;
    if (prev.name.startsWith("r") && row.name && !row.name.startsWith("r")) prev.name = row.name;
  }
  return [...map.values()].sort((a, b) => b.volumeXrp - a.volumeXrp || b.floorXrp - a.floorXrp);
}

function asRows(json: unknown) {
  if (Array.isArray(json)) return json;
  if (!json || typeof json !== "object") return [];
  const rec = json as Record<string, unknown>;
  if (Array.isArray(rec.collections)) return rec.collections;
  if (Array.isArray(rec.data)) return rec.data;
  if (rec.data && typeof rec.data === "object" && Array.isArray((rec.data as { collections?: unknown }).collections)) {
    return (rec.data as { collections: unknown[] }).collections;
  }
  return [];
}

export const loadCollection = createServerFn({ method: "POST" })
  .validator((input: { issuer?: string; taxon?: string; slug?: string; biddsId?: string; maxPrice?: number; maxRank?: number; marker?: string }) => {
    const issuer = (input?.issuer ?? "").trim();
    const taxonText = (input?.taxon ?? "").trim();
    if (!ADDR.test(issuer)) throw new Error("Enter the issuer address.");
    let taxon: number | null = null;
    if (taxonText) {
      if (!/^\d+$/.test(taxonText)) throw new Error("Taxon is a whole number.");
      taxon = Number(taxonText);
      if (taxon > 0xffffffff) throw new Error("That taxon is too large.");
    }
    const slug = String(input?.slug ?? "").trim().slice(0, 80);
    if (slug && !/^[A-Za-z0-9-]+$/.test(slug)) throw new Error("Bad collection.");
    const biddsId = String(input?.biddsId ?? "").replace(/\D/g, "").slice(0, 16);
    const maxPrice = Number(input?.maxPrice ?? 0);
    const maxRank = Math.floor(Number(input?.maxRank ?? 0));
    if (!Number.isFinite(maxPrice) || maxPrice < 0 || maxPrice > 1_000_000_000) throw new Error("Bad price.");
    if (!Number.isFinite(maxRank) || maxRank < 0 || maxRank > 1_000_000) throw new Error("Bad rarity.");
    const marker = String(input?.marker ?? "").trim().toUpperCase();
    if (marker && !NFT_ID.test(marker)) throw new Error("Bad page.");
    return { issuer, taxon, slug, biddsId, maxPrice, maxRank, marker };
  })
  .handler(async ({ data }) => {
    const key = `${data.issuer}:${data.taxon ?? "*"}:${data.maxPrice}:${data.maxRank}:${data.marker}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 30_000) return { items: hit.items, marker: hit.marker };
    const biddsId = data.biddsId || (await resolveBidds(data.slug, data.issuer));
    const [listedCafe, listedBidds] = await Promise.all([cafeListings(data.slug), biddsItems(biddsId, data.maxPrice, data.maxRank)]);
    let poolItems = mergeListed(listedCafe, listedBidds, data.issuer, data.taxon);
    if (!poolItems.length) {
      const walked = await walkIssuer(data, new Map(listedBidds.map((row) => [row.id, row])));
      cache.set(key, { at: Date.now(), items: walked.items, marker: walked.marker });
      return walked;
    }
    poolItems = poolItems.filter((item) => {
      if (data.maxPrice > 0 && !(item.valueXrp > 0 && item.valueXrp <= data.maxPrice)) return false;
      if (data.maxRank > 0 && !(item.rarityRank > 0 && item.rarityRank <= data.maxRank)) return false;
      return true;
    });
    let start = 0;
    if (data.marker) {
      const at = poolItems.findIndex((item) => item.id === data.marker);
      start = at >= 0 ? at + 1 : 0;
    }
    const page = poolItems.slice(start, start + 24);
    const marker = start + 24 < poolItems.length && page.length ? page[page.length - 1].id : "";
    const items = await pool(page, 6, attachSell);
    const body = { items, marker };
    cache.set(key, { at: Date.now(), items, marker });
    return body;
  });

export const loadHeld = createServerFn({ method: "POST" })
  .validator((input: { account?: string }) => {
    const account = (input?.account ?? "").trim();
    if (!ADDR.test(account)) throw new Error("Bad account.");
    return { account };
  })
  .handler(async ({ data }) => {
    const listed = await ledger("account_nfts", { account: data.account, limit: 20, ledger_index: "validated" });
    const rows = asArray(listed?.account_nfts);
    const items = await Promise.all(
      rows.map((row) =>
        toItem({
          nft_id: row.NFTokenID,
          issuer: row.Issuer,
          owner: data.account,
          nft_taxon: row.NFTokenTaxon,
          nft_serial: row.nft_serial,
          uri: row.URI,
          transfer_fee: row.TransferFee ?? row.transfer_fee,
          is_burned: false,
        }),
      ),
    );
    return { items: items.filter((item): item is NftItem => item != null) };
  });

export const loadNft = createServerFn({ method: "POST" })
  .validator((input: { nftId?: string }) => {
    const nftId = (input?.nftId ?? "").trim().toUpperCase();
    if (!NFT_ID.test(nftId)) throw new Error("An NFT ID is 64 hex characters.");
    return { nftId };
  })
  .handler(async ({ data }) => {
    const info = await clio("nft_info", { nft_id: data.nftId, ledger_index: "validated" });
    if (!info || info.error) return { item: null as NftItem | null };
    const item = await toItem(info);
    return { item };
  });

const TX_HASH = /^[A-F0-9]{64}$/;

export const recordNftSwap = createServerFn({ method: "POST" })
  .validator((input: { hash?: string }) => {
    const hash = String(input?.hash ?? "").trim().toUpperCase().replace(/^0X/, "");
    if (!TX_HASH.test(hash)) throw new Error("Bad transaction.");
    return { hash };
  })
  .handler(async ({ data }) => {
    const tx = await waitTx(data.hash);
    const parsed = parseSwapTx(tx);
    if (!parsed) throw new Error("That transaction is not an NFT-for-NFT offer.");
    const info = await clio("nft_info", { nft_id: parsed.toNft, ledger_index: "validated" });
    const holder = String(info?.owner ?? info?.Owner ?? "");
    if (ADDR.test(holder) && holder !== parsed.toAddress) throw new Error("The NFT you asked for is not held by that address.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const id = crypto.randomUUID();
    await sql`
      insert into nft_swaps (id, from_address, from_nft, to_address, to_nft, offer_id)
      values (${id}, ${parsed.fromAddress}, ${parsed.fromNft}, ${parsed.toAddress}, ${parsed.toNft}, ${parsed.offerId})
      on conflict (offer_id) do nothing
    `;
    const rows = await sql<SwapRow>`select id, from_address, from_nft, to_address, to_nft, offer_id from nft_swaps where offer_id = ${parsed.offerId} limit 1`;
    const swap = rows[0] ? asSwap(rows[0]) : { id, ...parsed };
    return { swap };
  });

export const listNftSwaps = createServerFn({ method: "POST" })
  .validator((input: { nftId?: string; account?: string }) => {
    const nftId = String(input?.nftId ?? "").trim().toUpperCase();
    const account = String(input?.account ?? "").trim();
    if (nftId && !NFT_ID.test(nftId)) throw new Error("Bad NFT.");
    if (account && !ADDR.test(account)) throw new Error("Bad account.");
    if (!nftId && !account) throw new Error("Nothing to look up.");
    return { nftId, account };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<SwapRow>`
      select id, from_address, from_nft, to_address, to_nft, offer_id
      from nft_swaps
      where to_nft = ${data.nftId} or from_nft = ${data.nftId} or to_address = ${data.account} or from_address = ${data.account}
      order by created_at desc
      limit 30
    `;
    const byNft = new Map<string, SwapRow[]>();
    for (const row of rows) {
      const group = byNft.get(row.from_nft) ?? [];
      group.push(row);
      byNft.set(row.from_nft, group);
    }
    const swaps: NftSwap[] = [];
    const dead: string[] = [];
    for (const [nftId, group] of byNft) {
      const sells = await sellOffers(nftId);
      if (!sells) {
        swaps.push(...group.map(asSwap));
        continue;
      }
      const open = new Set(sells.filter((offer) => offer.drops === "0" && offer.destination).map((offer) => offer.id));
      for (const row of group) {
        if (open.has(row.offer_id.toUpperCase())) swaps.push(asSwap(row));
        else dead.push(row.offer_id);
      }
    }
    for (const offerId of dead) await sql`delete from nft_swaps where offer_id = ${offerId}`;
    return { swaps };
  });

type SwapRow = { id: string; from_address: string; from_nft: string; to_address: string; to_nft: string; offer_id: string };

function asSwap(row: SwapRow): NftSwap {
  return {
    id: row.id,
    fromAddress: row.from_address,
    fromNft: row.from_nft,
    toAddress: row.to_address,
    toNft: row.to_nft,
    offerId: row.offer_id.toUpperCase(),
  };
}

async function waitTx(hash: string) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await ledger("tx", { transaction: hash, binary: false });
    const body = txBody(result);
    const meta = (body?.meta ?? null) as { TransactionResult?: string } | null;
    if (body && body.validated === true && meta?.TransactionResult === "tesSUCCESS") return body;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  throw new Error("The offer is not on the ledger yet.");
}

function txBody(result: Record<string, unknown> | null) {
  if (!result) return null;
  const nested = result.tx_json;
  if (nested && typeof nested === "object") {
    return { ...(nested as Record<string, unknown>), meta: result.meta ?? result.metaData, validated: result.validated, Memos: (nested as { Memos?: unknown }).Memos ?? result.Memos };
  }
  return result;
}

function parseSwapTx(tx: Record<string, unknown> | null) {
  if (!tx || tx.TransactionType !== "NFTokenCreateOffer") return null;
  const flags = Number(tx.Flags ?? 0);
  if ((flags & 1) !== 1) return null;
  if (String(tx.Amount ?? "") !== "0") return null;
  const fromAddress = String(tx.Account ?? "");
  const fromNft = String(tx.NFTokenID ?? "").toUpperCase();
  const toAddress = String(tx.Destination ?? "");
  const toNft = memoNft(tx.Memos);
  const offerId = createdOfferId(tx.meta);
  if (!ADDR.test(fromAddress) || !ADDR.test(toAddress) || !NFT_ID.test(fromNft) || !toNft || toNft === fromNft || !offerId) return null;
  return { fromAddress, fromNft, toAddress, toNft, offerId };
}

function memoNft(memos: unknown) {
  if (!Array.isArray(memos)) return "";
  for (const row of memos) {
    if (!row || typeof row !== "object") continue;
    const memo = (row as { Memo?: Record<string, unknown> }).Memo;
    if (!memo) continue;
    if (memoText(memo.MemoType).toLowerCase() !== "nft-swap") continue;
    const data = memoText(memo.MemoData).toUpperCase();
    if (NFT_ID.test(data)) return data;
  }
  return "";
}

function memoText(value: unknown) {
  const raw = String(value ?? "");
  if (/^[A-Fa-f0-9]+$/.test(raw) && raw.length % 2 === 0) {
    const text = decodeHex(raw);
    if (text) return text;
  }
  return raw;
}

function createdOfferId(meta: unknown) {
  if (!meta || typeof meta !== "object") return "";
  const nodes = (meta as { AffectedNodes?: unknown }).AffectedNodes;
  if (!Array.isArray(nodes)) return "";
  for (const node of nodes) {
    const created = (node as { CreatedNode?: { LedgerEntryType?: string; LedgerIndex?: string } })?.CreatedNode;
    if (created?.LedgerEntryType !== "NFTokenOffer") continue;
    const id = String(created.LedgerIndex ?? "").toUpperCase();
    if (NFT_ID.test(id)) return id;
  }
  return "";
}

async function sellOffers(nftId: string) {
  const result = await ledger("nft_sell_offers", { nft_id: nftId, ledger_index: "validated" });
  if (!result || result.error) return null;
  return asArray(result.offers)
    .map((row) => readOffer(row, true))
    .filter((offer): offer is NftOffer => offer != null);
}

const cache = new Map<string, { at: number; items: NftItem[]; marker: string }>();

type BiddsHit = { id: string; taxon: number; item: NftItem; image: string; name: string; valueXrp: number; rarityRank: number };

async function resolveBidds(slug: string, issuer: string) {
  if (!slug) return "";
  try {
    const response = await fetch(`https://api.bidds.com/api/collections/${encodeURIComponent(slug)}`, {
      headers: { accept: "application/json", origin: "https://bidds.com", referer: "https://bidds.com/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return "";
    const json = (await response.json()) as { data?: Record<string, unknown> };
    const row = json.data;
    if (!row || String(row.issuer_wallet ?? "") !== issuer) return "";
    return String(row.id ?? "").replace(/\D/g, "").slice(0, 16);
  } catch {
    return "";
  }
}

async function biddsItems(biddsId: string, maxPrice: number, maxRank: number) {
  if (!biddsId) return [] as BiddsHit[];
  try {
    const params = new URLSearchParams({
      page: "1",
      per_page: "24",
      sort: maxRank > 0 ? "rarity_rank" : "fixed_price",
      order: "asc",
      "filters[collections]": biddsId,
    });
    if (maxPrice > 0) params.set("filters[range_to]", String(maxPrice));
    if (maxRank > 0) params.set("filters[rank_range_to]", String(Math.floor(maxRank)));
    const response = await fetch(`https://api.bidds.com/api/nfts?${params}`, {
      headers: { accept: "application/json", origin: "https://bidds.com", referer: "https://bidds.com/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { data?: unknown };
    if (!Array.isArray(json.data)) return [];
    return json.data.flatMap((row) => fromBiddsNft(row));
  } catch {
    return [];
  }
}

function fromBiddsNft(row: unknown): BiddsHit[] {
  if (!row || typeof row !== "object") return [];
  const rec = row as Record<string, unknown>;
  const id = String(rec.token_id ?? "").toUpperCase();
  if (!NFT_ID.test(id)) return [];
  const image = firstArt(rec.picture_url, rec.picture_url_thumbnail, rec.ipfs_url, rec.picture_url_original);
  const name = typeof rec.name === "string" ? rec.name.slice(0, 80) : "";
  const valueXrp = xrpAmount(rec.fixed_price);
  const rarityRank = positiveInt(rec.rarity_rank);
  const taxon = Number(rec.taxon ?? 0);
  const offerId = String(rec.sell_offer_index ?? "").toUpperCase();
  const owner = nestedAddr(rec.owner);
  const sell = valueXrp > 0 && NFT_ID.test(offerId) && ADDR.test(owner) ? { id: offerId, owner, xrp: valueXrp, drops: String(Math.round(valueXrp * 1_000_000)), destination: "", expiration: 0, sell: true } : null;
  return [
    {
      id,
      taxon: Number.isFinite(taxon) ? taxon : 0,
      image,
      name,
      valueXrp,
      rarityRank,
      item: {
        id,
        issuer: "",
        owner,
        taxon: Number.isFinite(taxon) ? taxon : 0,
        serial: Number(rec.serial ?? 0) || 0,
        name,
        image,
        royaltyPct: Number(rec.royalty_percentage ?? 0) || 0,
        sell,
        bids: [],
        yours: [],
        valueXrp,
        rarityRank,
      },
    },
  ];
}

async function cafeListings(slug: string) {
  if (!slug) return [] as NftItem[];
  try {
    const response = await fetch(`https://api.xrp.cafe/api/collection/${encodeURIComponent(slug)}/listings?pageNumber=0`, {
      headers: { accept: "application/json", referer: "https://xrp.cafe/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) return [];
    const json = (await response.json()) as { listings?: unknown };
    return Array.isArray(json.listings) ? json.listings.flatMap((row) => fromCafeListing(row)) : [];
  } catch {
    return [];
  }
}

function fromCafeListing(row: unknown): NftItem[] {
  if (!row || typeof row !== "object") return [];
  const rec = row as Record<string, unknown>;
  const id = String(rec.nft_id ?? "").toUpperCase();
  if (!NFT_ID.test(id)) return [];
  const ownerText = String(rec.actualowner ?? rec.offerowner ?? "");
  const owner = ADDR.test(ownerText) ? ownerText : "";
  const valueXrp = xrpAmount(rec.amount);
  return [
    {
      id,
      issuer: "",
      owner,
      taxon: 0,
      serial: 0,
      name: typeof rec.item_name === "string" ? rec.item_name.slice(0, 80) : "",
      image: firstArt(rec.media_url_sm, rec.media_url),
      royaltyPct: royaltyFromId(id),
      sell: null,
      bids: [],
      yours: [],
      valueXrp,
      rarityRank: positiveInt(rec.ranking),
    },
  ];
}

function mergeListed(cafe: NftItem[], bidds: BiddsHit[], issuer: string, taxon: number | null) {
  const extra = new Map(bidds.map((row) => [row.id, row]));
  const seen = new Set<string>();
  const items: NftItem[] = [];
  for (const item of cafe) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    const hit = extra.get(item.id);
    items.push({
      ...item,
      issuer: issuer || item.issuer,
      taxon: taxon ?? item.taxon,
      image: item.image || hit?.image || "",
      name: item.name || hit?.name || "",
      rarityRank: item.rarityRank || hit?.rarityRank || 0,
      valueXrp: item.valueXrp || hit?.valueXrp || 0,
    });
  }
  for (const hit of bidds) {
    if (seen.has(hit.id) || !(hit.valueXrp > 0)) continue;
    seen.add(hit.id);
    items.push({ ...hit.item, issuer: issuer || hit.item.issuer, taxon: taxon ?? hit.taxon, royaltyPct: hit.item.royaltyPct || royaltyFromId(hit.id) });
  }
  return items.sort((a, b) => (a.valueXrp || 1e12) - (b.valueXrp || 1e12) || (a.rarityRank || 1e9) - (b.rarityRank || 1e9) || a.name.localeCompare(b.name));
}

async function attachSell(item: NftItem) {
  const sell = await lowestSell(item.id);
  if (!sell) return item;
  return { ...item, sell, valueXrp: sell.xrp || item.valueXrp, owner: item.owner || sell.owner };
}

async function walkIssuer(data: { issuer: string; taxon: number | null; maxPrice: number; maxRank: number; marker: string }, bidds: Map<string, BiddsHit>) {
  const items: NftItem[] = [];
  let marker = data.marker;
  let pages = 0;
  while (items.length < 24 && pages < 4) {
    const params: Record<string, unknown> = { issuer: data.issuer, limit: 20, ledger_index: "validated" };
    if (data.taxon != null) params.nft_taxon = data.taxon;
    if (marker) params.marker = marker;
    const page = await clio("nfts_by_issuer", params);
    pages += 1;
    const rows = asArray(page?.nfts).filter((row) => !row.is_burned);
    const built = await pool(rows, 6, (row) => marketItem(row, bidds));
    let filled = false;
    for (let i = 0; i < built.length; i += 1) {
      const item = built[i];
      if (!item) continue;
      if (data.maxPrice > 0 && !(item.valueXrp > 0 && item.valueXrp <= data.maxPrice)) continue;
      if (data.maxRank > 0 && !(item.rarityRank > 0 && item.rarityRank <= data.maxRank)) continue;
      items.push(item);
      if (items.length >= 24) {
        const next = typeof page?.marker === "string" ? page.marker.toUpperCase() : "";
        marker = i < built.length - 1 ? item.id : NFT_ID.test(next) ? next : "";
        filled = true;
        break;
      }
    }
    if (filled) break;
    const next = typeof page?.marker === "string" ? page.marker.toUpperCase() : "";
    marker = NFT_ID.test(next) ? next : "";
    if (!marker || rows.length === 0) break;
  }
  return { items, marker };
}

function royaltyFromId(id: string) {
  const fee = Number.parseInt(id.slice(4, 8), 16);
  return Number.isFinite(fee) ? fee / 1000 : 0;
}

async function marketItem(row: Record<string, unknown>, bidds: Map<string, BiddsHit>): Promise<NftItem | null> {
  const id = String(row.nft_id ?? row.NFTokenID ?? "").toUpperCase();
  if (!NFT_ID.test(id)) return null;
  const [cafe, sell] = await Promise.all([cafeNft(id), lowestSell(id)]);
  const extra = bidds.get(id);
  const valueXrp = sell?.xrp || cafe?.valueXrp || extra?.valueXrp || 0;
  return {
    id,
    issuer: String(row.issuer ?? row.Issuer ?? ""),
    owner: String(row.owner ?? extra?.item.owner ?? ""),
    taxon: Number(row.nft_taxon ?? row.NFTokenTaxon ?? extra?.taxon ?? 0),
    serial: Number(row.nft_serial ?? 0),
    name: cafe?.name || extra?.name || "",
    image: cafe?.image || extra?.image || "",
    royaltyPct: Number(row.transfer_fee ?? row.TransferFee ?? 0) / 1000,
    sell: sell ?? extra?.item.sell ?? null,
    bids: [],
    yours: [],
    valueXrp,
    rarityRank: cafe?.rarityRank || extra?.rarityRank || 0,
  };
}

const cafeNftCache = new Map<string, { at: number; body: { name: string; image: string; valueXrp: number; rarityRank: number } | null }>();

async function cafeNft(id: string) {
  const hit = cafeNftCache.get(id);
  if (hit && Date.now() - hit.at < 120_000) return hit.body;
  try {
    const response = await fetch(`https://api.xrp.cafe/api/nft/${id}`, {
      headers: { accept: "application/json", referer: "https://xrp.cafe/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      cafeNftCache.set(id, { at: Date.now(), body: null });
      return null;
    }
    const json = (await response.json()) as { nft?: Record<string, unknown> };
    const nft = json.nft;
    if (!nft) {
      cafeNftCache.set(id, { at: Date.now(), body: null });
      return null;
    }
    const body = {
      name: typeof nft.item_name === "string" ? nft.item_name.slice(0, 80) : "",
      image: firstArt(nft.media_url_sm, nft.media_url),
      valueXrp: xrpAmount(nft.amount),
      rarityRank: positiveInt(nft.ranking),
    };
    cafeNftCache.set(id, { at: Date.now(), body });
    return body;
  } catch {
    return null;
  }
}

async function lowestSell(id: string) {
  const sells = await offers("nft_sell_offers", id, true);
  return sells.filter((offer) => !offer.destination).sort((a, b) => a.xrp - b.xrp)[0] ?? null;
}

function firstArt(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (text.startsWith("https://") || text.startsWith("http://") || text.startsWith("ipfs://")) return text;
  }
  return "";
}

function xrpAmount(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return !Number.isInteger(value) || value < 1_000_000 ? value : value / 1_000_000;
  }
  if (typeof value !== "string" || !/^\d+(\.\d+)?$/.test(value)) return 0;
  const n = Number(value);
  if (!(n > 0)) return 0;
  return value.includes(".") || n < 1_000_000 ? n : n / 1_000_000;
}

function positiveInt(value: unknown) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function nestedAddr(value: unknown) {
  if (typeof value === "string" && ADDR.test(value)) return value;
  if (value && typeof value === "object") {
    const addr = String((value as { wallet_address?: unknown; address?: unknown }).wallet_address ?? (value as { address?: unknown }).address ?? "");
    if (ADDR.test(addr)) return addr;
  }
  return "";
}

async function pool<T, R>(rows: T[], size: number, fn: (row: T) => Promise<R>) {
  const out: R[] = new Array(rows.length);
  let index = 0;
  async function worker() {
    while (index < rows.length) {
      const current = index;
      index += 1;
      out[current] = await fn(rows[current]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, rows.length) }, () => worker()));
  return out;
}

async function toItem(row: Record<string, unknown>): Promise<NftItem | null> {
  const id = String(row.nft_id ?? row.NFTokenID ?? "").toUpperCase();
  if (!NFT_ID.test(id)) return null;
  const [sells, buys, meta] = await Promise.all([
    offers("nft_sell_offers", id, true),
    offers("nft_buy_offers", id, false),
    readMeta(decodeHex(String(row.uri ?? row.URI ?? ""))),
  ]);
  const owner = String(row.owner ?? "");
  const publicSells = sells.filter((offer) => !offer.destination).sort((a, b) => a.xrp - b.xrp);
  return {
    id,
    issuer: String(row.issuer ?? row.Issuer ?? ""),
    owner,
    taxon: Number(row.nft_taxon ?? row.NFTokenTaxon ?? 0),
    serial: Number(row.nft_serial ?? 0),
    name: meta.name,
    image: meta.image,
    royaltyPct: Number(row.transfer_fee ?? row.TransferFee ?? 0) / 1000,
    sell: publicSells[0] ?? null,
    bids: buys.filter((offer) => !offer.destination || offer.destination === owner).sort((a, b) => b.xrp - a.xrp),
    yours: [...sells, ...buys],
    valueXrp: publicSells[0]?.xrp ?? 0,
    rarityRank: 0,
  };
}

async function offers(method: "nft_sell_offers" | "nft_buy_offers", nftId: string, sell: boolean) {
  const result = await ledger(method, { nft_id: nftId, ledger_index: "validated" });
  return asArray(result?.offers)
    .map((row) => readOffer(row, sell))
    .filter((offer): offer is NftOffer => offer != null);
}

function readOffer(row: Record<string, unknown>, sell: boolean): NftOffer | null {
  if (typeof row.amount !== "string" || !/^[0-9]+$/.test(row.amount)) return null;
  const id = String(row.nft_offer_index ?? "").toUpperCase();
  const owner = String(row.owner ?? "");
  if (!NFT_ID.test(id) || !ADDR.test(owner)) return null;
  const drops = BigInt(row.amount);
  return {
    id,
    owner,
    drops: drops.toString(),
    xrp: Number(drops) / 1_000_000,
    destination: typeof row.destination === "string" ? row.destination : "",
    expiration: typeof row.expiration === "number" ? row.expiration : 0,
    sell,
  };
}

function decodeHex(hex: string) {
  if (!hex || hex.length % 2 || !/^[A-Fa-f0-9]+$/.test(hex)) return "";
  let text = "";
  for (let i = 0; i < hex.length; i += 2) text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return text;
}

function gateway(uri: string) {
  const text = uri.trim();
  if (text.startsWith("ipfs://ipfs/")) return `https://ipfs.io/ipfs/${encodeURI(text.slice(12))}`;
  if (text.startsWith("ipfs://")) return `https://ipfs.io/ipfs/${encodeURI(text.slice(7))}`;
  if (text.startsWith("https://")) return text;
  return "";
}

async function readMeta(uri: string) {
  const url = gateway(uri);
  if (!url) return { name: "", image: "" };
  if (/\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url.split("#")[0])) return { name: "", image: url };
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), headers: { accept: "application/json" } });
    if (!response.ok) return { name: "", image: "" };
    const type = response.headers.get("content-type") ?? "";
    if (type.startsWith("image/")) return { name: "", image: url };
    const json = (await response.json()) as { name?: unknown; image?: unknown };
    const name = typeof json.name === "string" ? json.name.slice(0, 80) : "";
    const image = typeof json.image === "string" ? gateway(json.image) : "";
    return { name, image };
  } catch {
    return { name: "", image: "" };
  }
}

function asArray(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter((row): row is Record<string, unknown> => !!row && typeof row === "object");
}

async function clio(method: string, params: Record<string, unknown>) {
  return rpc(CLIO, method, params);
}

async function ledger(method: string, params: Record<string, unknown>) {
  return rpc(LEDGER, method, params);
}

async function rpc(hosts: string[], method: string, params: Record<string, unknown>) {
  for (const host of hosts) {
    try {
      const response = await fetch(host, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "XRPLJungleDex/1.0" },
        body: JSON.stringify({ method, params: [params] }),
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) continue;
      const json = (await response.json()) as { result?: Record<string, unknown> };
      return json.result ?? null;
    } catch {
      /* next host */
    }
  }
  return null;
}
