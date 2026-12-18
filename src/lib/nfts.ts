import { createServerFn } from "@tanstack/react-start";
import { TRADE_FEE_DROPS } from "@/lib/fees";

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
  collectionName?: string;
  collectionImage?: string;
  collectionSource?: "cafe" | "xrpl";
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

export const FEATURED_SEAL_COLLECTIONS: NftCollection[] = [
  {
    name: "SEAL on XRP",
    issuer: "rst9Sq8mVxK8b7BbgFs4VmnVtfm7N2qN4j",
    taxon: 1,
    volumeXrp: 0,
    sales: 0,
    floorXrp: 198.999,
    supply: 0,
    nftId: "",
    verified: true,
    image: "https://cdn.xrp.cafe/3c5d63351a66-43ec-af01-765b023167dc.webp",
    slug: "seal-on-xrpl-cto",
    biddsId: "",
    sources: ["xrp.cafe"],
  },
  {
    name: "SEAL: Unsealed",
    issuer: "rUSdvkwdGnU8qpfRR2sa1h7JExzBi7fUHr",
    taxon: 2,
    volumeXrp: 0,
    sales: 0,
    floorXrp: 127,
    supply: 0,
    nftId: "",
    verified: true,
    image: "https://cdn.xrp.cafe/04d8d9337536-4d3d-8b79-e61a8e8b3e1d.webp",
    slug: "seal-cto-scrolls",
    biddsId: "",
    sources: ["xrp.cafe"],
  },
];

const featuredCache: { at: number; collections: NftCollection[] } = { at: 0, collections: [] };

export const featuredNftCollections = createServerFn({ method: "GET" }).handler(async () => {
  if (featuredCache.collections.length && Date.now() - featuredCache.at < 120_000) return { collections: featuredCache.collections };
  const live = await Promise.all(FEATURED_SEAL_COLLECTIONS.map((row) => cafeBySlug(row.slug)));
  const collections = FEATURED_SEAL_COLLECTIONS.map((fallback, index) => live[index] ?? fallback);
  featuredCache.at = Date.now();
  featuredCache.collections = collections;
  return { collections };
});

async function cafeBySlug(slug: string) {
  try {
    const response = await fetch(`https://api.xrp.cafe/api/collection/${encodeURIComponent(slug)}`, {
      headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0", referer: `https://xrp.cafe/collection/${slug}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as unknown;
    const row = Array.isArray(json) ? json[0] : json;
    return fromCafe(row)[0] ?? null;
  } catch {
    return null;
  }
}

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
  .validator((input: { account?: string; picker?: boolean; marker?: string }) => {
    const account = (input?.account ?? "").trim();
    if (!ADDR.test(account)) throw new Error("Bad account.");
    const marker = String(input?.marker ?? "").trim();
    if (marker.length > 200) throw new Error("Bad page.");
    return { account, picker: input?.picker === true, marker };
  })
  .handler(async ({ data }) => {
    if (!data.picker) {
      const listed = await ledger("account_nfts", { account: data.account, limit: 20, ledger_index: "validated" });
      const items = await Promise.all(asArray(listed?.account_nfts).map((row) => toItem({ ...row, owner: data.account, uri: row.URI, nft_id: row.NFTokenID, issuer: row.Issuer, nft_taxon: row.NFTokenTaxon })));
      return { items: items.filter((item): item is NftItem => item != null), marker: "", labels: [] as { key: string; name: string }[] };
    }
    const listed = await ledger("account_nfts", {
      account: data.account,
      limit: 400,
      ledger_index: "validated",
      ...(data.marker ? { marker: data.marker } : {}),
    });
    if (!listed || listed.error) throw new Error("Could not read the NFTs in this wallet.");
    const items = asArray(listed.account_nfts)
      .map((row) => heldShell(row, data.account))
      .filter((item): item is NftItem => item != null);
    const samples = new Map<string, string>();
    for (const item of items) {
      const key = `${item.issuer}:${item.taxon}`;
      if (!samples.has(key)) samples.set(key, item.id);
    }
    const labeled = await labelSamples([...samples.entries()]);
    const byKey = new Map(labeled.map((row) => [row.key, row]));
    const ready = items.map((item) => {
      const label = byKey.get(`${item.issuer}:${item.taxon}`);
      const next = { ...item };
      if (label?.name) {
        next.collectionName = label.name;
        if (label.image) next.collectionImage = label.image;
        if (label.source === "cafe" || label.source === "xrpl") next.collectionSource = label.source;
      }
      if (label && label.sampleId === item.id) {
        if (!next.image && label.sampleImage) next.image = label.sampleImage;
        if (!next.name && label.sampleName) next.name = label.sampleName;
      }
      return next;
    });
    const marker = typeof listed?.marker === "string" ? listed.marker.slice(0, 200) : "";
    return {
      items: ready,
      marker,
      labels: labeled.filter((row) => row.name).map((row) => ({ key: row.key, name: row.name })),
    };
  });

export const loadHeldArt = createServerFn({ method: "POST" })
  .validator((input: { ids?: string[]; quick?: boolean }) => {
    const ids = [...new Set((Array.isArray(input?.ids) ? input.ids : []).map((id) => String(id ?? "").trim().toUpperCase()).filter((id) => NFT_ID.test(id)))].slice(0, 24);
    if (!ids.length) throw new Error("No NFTs.");
    return { ids, quick: input?.quick !== false };
  })
  .handler(async ({ data }) => {
    const art = await pool(data.ids, data.quick ? 12 : 6, (id) => heldArt(id, data.quick));
    return { art };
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

export type OpenNftOffer = {
  id: string;
  nftId: string;
  xrp: number;
  drops: string;
  token: string;
  sell: boolean;
  destination: string;
  expiration: number;
};

export const listOpenNftOffers = createServerFn({ method: "POST" })
  .validator((input: { account?: string }) => {
    const account = String(input?.account ?? "").trim();
    if (!ADDR.test(account)) throw new Error("Connect a wallet first.");
    return { account };
  })
  .handler(async ({ data }) => {
    const offers: OpenNftOffer[] = [];
    let marker: unknown;
    for (let page = 0; page < 3 && offers.length < 60; page += 1) {
      const params: Record<string, unknown> = { account: data.account, type: "nft_offer", ledger_index: "validated", limit: 100 };
      if (marker) params.marker = marker;
      const result = await ledger("account_objects", params);
      const rows = asArray(result?.account_objects);
      for (const row of rows) {
        const id = String(row.index ?? "").toUpperCase();
        const nftId = String(row.NFTokenID ?? "").toUpperCase();
        if (!NFT_ID.test(id) || !NFT_ID.test(nftId)) continue;
        const flags = Number(row.Flags ?? 0);
        const sell = (flags & 1) === 1;
        let drops = "";
        let xrp = 0;
        let token = "";
        if (typeof row.Amount === "string" && /^[0-9]+$/.test(row.Amount)) {
          drops = row.Amount;
          xrp = Number(BigInt(row.Amount)) / 1_000_000;
        } else if (row.Amount && typeof row.Amount === "object") {
          const amt = row.Amount as { currency?: unknown; value?: unknown };
          token = `${typeof amt.value === "string" ? amt.value : ""} ${typeof amt.currency === "string" ? amt.currency : ""}`.trim();
        }
        offers.push({
          id,
          nftId,
          xrp,
          drops,
          token,
          sell,
          destination: typeof row.Destination === "string" && ADDR.test(row.Destination) ? row.Destination : "",
          expiration: typeof row.Expiration === "number" ? row.Expiration : 0,
        });
      }
      marker = result?.marker;
      if (!marker || rows.length === 0) break;
    }
    return { offers };
  });

export const findCollectionNft = createServerFn({ method: "POST" })
  .validator((input: { issuer?: string; taxon?: string; slug?: string; biddsId?: string; query?: string }) => {
    const issuer = String(input?.issuer ?? "").trim();
    const taxonText = String(input?.taxon ?? "").trim();
    const query = String(input?.query ?? "").trim().slice(0, 500);
    if (!ADDR.test(issuer) || !/^\d+$/.test(taxonText)) throw new Error("Bad collection.");
    const taxon = Number(taxonText);
    if (taxon > 0xffffffff) throw new Error("Bad collection.");
    const slug = String(input?.slug ?? "").trim().slice(0, 80);
    if (slug && !/^[A-Za-z0-9-]+$/.test(slug)) throw new Error("Bad collection.");
    const biddsId = String(input?.biddsId ?? "").replace(/\D/g, "").slice(0, 16);
    if (!query) throw new Error("Paste a link to the NFT, or its number in this collection.");
    return { issuer, taxon, slug, biddsId, query };
  })
  .handler(async ({ data }) => {
    const parsed = readNftQuery(data.query);
    if (!parsed.id && parsed.number == null) throw new Error("Paste a link to the NFT, or its number in this collection.");
    if (parsed.id) {
      const item = await openFound(parsed.id);
      if (!item) throw new Error("That NFT is not on the ledger.");
      if (!sameCollection(item, data.issuer, data.taxon)) throw new Error("That NFT is not in this collection.");
      return { items: [item] };
    }
    const number = parsed.number ?? 0;
    const biddsId = data.biddsId || (await resolveBidds(data.slug, data.issuer));
    let ids = await biddsIdsByNumber(biddsId, number);
    if (!ids.length) ids = await ledgerIdsByNumber(data.issuer, data.taxon, number);
    if (!ids.length) throw new Error("No NFT with that number is in this collection.");
    const opened = await pool(ids.slice(0, 6), 4, openFound);
    const items = opened.filter((item): item is NftItem => item != null && sameCollection(item, data.issuer, data.taxon));
    if (!items.length) throw new Error("No NFT with that number is in this collection.");
    return { items };
  });

export const resolveNftSearch = createServerFn({ method: "POST" })
  .validator((input: { query?: string }) => {
    const query = String(input?.query ?? "").trim().slice(0, 500);
    if (query.length < 2) throw new Error("Paste an NFT link, or type a collection name.");
    return { query };
  })
  .handler(async ({ data }) => {
    const parsed = readNftQuery(data.query);
    if (parsed.id) {
      const item = await openFound(parsed.id);
      if (!item) throw new Error("That NFT is not on the ledger.");
      return { item, collection: null as NftCollection | null };
    }
    const located = locateCollection(data.query);
    if (located.slug) {
      const row = await cafeBySlug(located.slug);
      if (row) return { item: null as NftItem | null, collection: row };
    }
    if (located.issuer && located.taxon != null) {
      return { item: null as NftItem | null, collection: bareCollection(located.issuer, located.taxon, located.name) };
    }
    const name = located.name.trim();
    if (name) {
      const [cafe, bidds, first] = await Promise.all([pageCafe(1, name), pageBidds(1, name), pageFirst(1, name)]);
      const collections = mergeCollections([...cafe.collections, ...bidds, ...first]);
      const exact = collections.find((row) => row.name.toLowerCase() === name.toLowerCase()) ?? collections[0];
      if (exact) return { item: null as NftItem | null, collection: exact };
    }
    throw new Error("That link is not an NFT or a collection this desk can open.");
  });

function bareCollection(issuer: string, taxon: number, name: string): NftCollection {
  return {
    name: name || `Taxon ${taxon}`,
    issuer,
    taxon,
    volumeXrp: 0,
    sales: 0,
    floorXrp: 0,
    supply: 0,
    nftId: "",
    verified: false,
    image: "",
    slug: "",
    biddsId: "",
    sources: [],
  };
}

function locateCollection(raw: string): { slug: string; issuer: string; taxon: number | null; name: string } {
  const text = raw.trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { slug: "", issuer: "", taxon: null, name: text.slice(0, 60) };
  }
  const host = url.hostname.replace(/^www\./, "");
  const parts = url.pathname.split("/").filter(Boolean).map((part) => {
    try {
      return decodeURIComponent(part);
    } catch {
      return part;
    }
  });
  for (let i = 0; i < parts.length - 1; i += 1) {
    const issuer = parts[i] ?? "";
    const taxonText = parts[i + 1] ?? "";
    if (ADDR.test(issuer) && /^\d+$/.test(taxonText)) {
      return { slug: "", issuer, taxon: Number(taxonText), name: "" };
    }
  }
  if (host.endsWith("xrp.cafe")) {
    const index = parts.findIndex((part) => part === "collection");
    const slug = index >= 0 ? (parts[index + 1] ?? "") : "";
    if (slug && !NFT_ID.test(slug.toUpperCase())) return { slug: slug.slice(0, 80), issuer: "", taxon: null, name: slug };
  }
  const last = parts[parts.length - 1] ?? "";
  if (last && !NFT_ID.test(last.toUpperCase()) && !ADDR.test(last)) {
    return { slug: "", issuer: "", taxon: null, name: last.replace(/[-_]+/g, " ").slice(0, 60) };
  }
  return { slug: "", issuer: "", taxon: null, name: parts.join(" ").slice(0, 60) };
}

function sameCollection(item: NftItem, issuer: string, taxon: number) {
  return item.issuer === issuer && item.taxon === taxon;
}

function readNftQuery(raw: string): { id: string; number: number | null } {
  const text = raw.trim().slice(0, 500);
  const idMatch = text.toUpperCase().match(/[A-F0-9]{64}/);
  if (idMatch && NFT_ID.test(idMatch[0])) return { id: idMatch[0], number: null };
  const bare = text.match(/^#?\s*(\d{1,9})$/);
  if (bare) return { id: "", number: Number(bare[1]) };
  let tailSource = text;
  try {
    const url = new URL(text);
    tailSource = `${url.pathname}${url.search}`;
  } catch {
    /* A name or a number, not a link. */
  }
  const parts = tailSource.split(/[/?#=&_\s-]+/).filter(Boolean);
  const tail = parts[parts.length - 1] ?? "";
  if (/^\d{1,9}$/.test(tail) && Number(tail) > 0) return { id: "", number: Number(tail) };
  return { id: "", number: trailingNumber(text) };
}

function trailingNumber(label: string) {
  const stem = label.trim().replace(/\.[a-z0-9]{1,5}$/i, "");
  const match = stem.match(/(?:^|[^0-9])(\d{1,9})$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

async function openFound(id: string) {
  const info = await clio("nft_info", { nft_id: id, ledger_index: "validated" });
  if (!info || info.error || info.is_burned) return null;
  const item = await toItem(info);
  if (!item) return null;
  const cafe = await cafeNft(id);
  if (!cafe) return item;
  return {
    ...item,
    name: item.name || cafe.name,
    image: item.image || cafe.image,
    valueXrp: item.valueXrp || cafe.valueXrp,
    rarityRank: item.rarityRank || cafe.rarityRank,
  };
}

async function biddsIdsByNumber(biddsId: string, number: number) {
  if (!biddsId) return [] as string[];
  const ids: string[] = [];
  try {
    for (let page = 1; page <= 2 && ids.length < 6; page += 1) {
      const params = new URLSearchParams({ page: String(page), per_page: "100", search: String(number) });
      params.set("filters[collections]", biddsId);
      const response = await fetch(`https://api.bidds.com/api/nfts?${params}`, {
        headers: { accept: "application/json", origin: "https://bidds.com", referer: "https://bidds.com/", "user-agent": "XRPLJungleDex/1.0" },
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) return ids;
      const json = (await response.json()) as { data?: unknown; meta?: { last_page?: number } };
      if (!Array.isArray(json.data)) return ids;
      for (const row of json.data) {
        if (!row || typeof row !== "object") continue;
        const rec = row as Record<string, unknown>;
        const id = String(rec.token_id ?? "").toUpperCase();
        const name = typeof rec.name === "string" ? rec.name : "";
        if (NFT_ID.test(id) && trailingNumber(name) === number && !ids.includes(id)) ids.push(id);
      }
      const last = Number(json.meta?.last_page ?? page);
      if (!Number.isFinite(last) || page >= last) break;
    }
  } catch {
    return ids;
  }
  return ids;
}

async function ledgerIdsByNumber(issuer: string, taxon: number, number: number) {
  let marker = "";
  const serials: string[] = [];
  for (let page = 0; page < 15; page += 1) {
    const params: Record<string, unknown> = { issuer, nft_taxon: taxon, limit: 400, ledger_index: "validated" };
    if (marker) params.marker = marker;
    const result = await clio("nfts_by_issuer", params);
    const rows = asArray(result?.nfts);
    for (const row of rows) {
      if (row.is_burned) continue;
      const id = String(row.nft_id ?? "").toUpperCase();
      if (!NFT_ID.test(id)) continue;
      let file = decodeHex(String(row.uri ?? ""));
      try {
        file = decodeURIComponent(file);
      } catch {
        /* The URI is already plain text. */
      }
      const name = file.split("?")[0]?.split("/").pop() ?? "";
      if (trailingNumber(name) === number) return [id];
      if (Number(row.nft_serial) === number && !serials.includes(id)) serials.push(id);
    }
    const next = typeof result?.marker === "string" ? result.marker : "";
    if (!next || next === marker || rows.length === 0) break;
    marker = next;
  }
  return serials.slice(0, 1);
}

const TX_HASH = /^[A-F0-9]{64}$/;

export const recordNftSwap = createServerFn({ method: "POST" })
  .validator((input: { hash?: string }) => {
    const hash = String(input?.hash ?? "").trim().toUpperCase().replace(/^0X/, "");
    if (!TX_HASH.test(hash)) throw new Error("Bad transaction.");
    return { hash };
  })
  .handler(async ({ data }) => {
    const tx = await waitTx(data.hash);
    const parsedList = tx?.TransactionType === "Batch" ? await rowsFromBatch(tx, data.hash) : parseSwapTx(tx) ? [parseSwapTx(tx)!] : [];
    if (!parsedList.length) throw new Error("That transaction is not an NFT-for-NFT offer.");
    const want = parsedList[0]?.toNft ?? "";
    const info = await clio("nft_info", { nft_id: want, ledger_index: "validated" });
    const holder = String(info?.owner ?? info?.Owner ?? "");
    if (ADDR.test(holder) && parsedList.some((row) => row.toAddress !== holder)) throw new Error("The NFT you asked for is not held by that address.");
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const swaps: NftSwap[] = [];
    for (const parsed of parsedList) {
      const id = crypto.randomUUID();
      await sql`
        insert into nft_swaps (id, from_address, from_nft, to_address, to_nft, offer_id)
        values (${id}, ${parsed.fromAddress}, ${parsed.fromNft}, ${parsed.toAddress}, ${parsed.toNft}, ${parsed.offerId})
        on conflict (offer_id) do nothing
      `;
      const rows = await sql<SwapRow>`select id, from_address, from_nft, to_address, to_nft, offer_id from nft_swaps where offer_id = ${parsed.offerId} limit 1`;
      swaps.push(rows[0] ? asSwap(rows[0]) : { id, ...parsed });
    }
    return { swap: swaps[0], swaps };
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

export const assertNftTrade = createServerFn({ method: "POST" })
  .validator((input: { holder?: string; from?: string; wantId?: string; legs?: { nftId?: string; offerId?: string }[] }) => {
    const holder = String(input?.holder ?? "").trim();
    const from = String(input?.from ?? "").trim();
    const wantId = String(input?.wantId ?? "").trim().toUpperCase();
    const legs = Array.isArray(input?.legs) ? input.legs : [];
    if (!ADDR.test(holder) || !ADDR.test(from) || holder === from) throw new Error("Bad trade.");
    if (!NFT_ID.test(wantId)) throw new Error("Bad NFT.");
    if (legs.length < 1 || legs.length > 6) throw new Error("This trade would not move every NFT, so it was not submitted.");
    const clean = legs.map((leg) => {
      const nftId = String(leg?.nftId ?? "").trim().toUpperCase();
      const offerId = String(leg?.offerId ?? "").trim().toUpperCase();
      if (!NFT_ID.test(nftId) || !NFT_ID.test(offerId) || nftId === wantId) throw new Error("Bad NFT.");
      return { nftId, offerId };
    });
    if (new Set(clean.map((leg) => leg.nftId)).size !== clean.length) throw new Error("Bad trade.");
    return { holder, from, wantId, legs: clean };
  })
  .handler(async ({ data }) => {
    const info = await clio("nft_info", { nft_id: data.wantId, ledger_index: "validated" });
    const owner = String(info?.owner ?? info?.Owner ?? "");
    if (owner !== data.holder) throw new Error("You no longer hold the NFT they asked for. Nothing was submitted.");
    const buys = await offers("nft_buy_offers", data.wantId, false);
    const fee =
      buys.find((bid) => bid.owner === data.from && bid.destination === data.holder && bid.drops === TRADE_FEE_DROPS) ??
      buys.find((bid) => bid.owner === data.from && bid.destination === data.holder && bid.drops === "200000");
    if (!fee) throw new Error("Your NFT cannot move to them in this trade, so nothing was submitted.");
    for (const leg of data.legs) {
      const sells = await sellOffers(leg.nftId);
      const hit = sells?.find((offer) => offer.id === leg.offerId);
      if (!hit || hit.drops !== "0" || hit.destination !== data.holder || hit.owner !== data.from) {
        throw new Error("One of the offered NFTs cannot move, so nothing was submitted.");
      }
    }
    return { feeId: fee.id };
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

async function rowsFromBatch(outer: Record<string, unknown>, outerHash: string) {
  const fromAddress = String(outer.Account ?? "");
  if (!ADDR.test(fromAddress)) return [];
  const inners = await batchInners(outerHash, fromAddress, outer);
  let want = "";
  let dest = "";
  const sells: Array<{ fromAddress: string; fromNft: string; toAddress: string; toNft: string; offerId: string }> = [];
  for (const inner of inners) {
    if (inner.TransactionType !== "NFTokenCreateOffer") continue;
    const flags = Number(inner.Flags ?? 0);
    const amount = String(inner.Amount ?? "");
    const nft = String(inner.NFTokenID ?? "").toUpperCase();
    const destination = String(inner.Destination ?? "");
    if ((flags & 1) === 0 && amount === "200000" && NFT_ID.test(nft) && ADDR.test(destination)) {
      want = nft;
      dest = destination;
      continue;
    }
    const memo = parseSwapTx(inner);
    if (memo && memo.fromAddress === fromAddress) {
      sells.push(memo);
      continue;
    }
    const offerId = createdOfferId(inner.meta);
    if ((flags & 1) === 1 && amount === "0" && offerId && NFT_ID.test(nft) && ADDR.test(destination)) {
      sells.push({ fromAddress, fromNft: nft, toAddress: destination, toNft: "", offerId });
    }
  }
  if (!want || !dest || !sells.length) return [];
  return sells.filter((row) => row.toAddress === dest && row.fromNft !== want).map((row) => ({ ...row, toNft: want }));
}

async function batchInners(outerHash: string, account: string, outer: Record<string, unknown>) {
  const embedded = embeddedInnerHashes(outer);
  if (embedded.length) {
    const bodies: Record<string, unknown>[] = [];
    for (const hash of embedded) {
      try {
        bodies.push(await waitTx(hash));
      } catch {
        /* The outer transaction can still list the inners through account history. */
      }
    }
    if (bodies.length) return bodies;
  }
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const result = await ledger("account_tx", { account, binary: false, limit: 20, forward: false });
    const found: Record<string, unknown>[] = [];
    for (const row of asArray(result?.transactions)) {
      const source = ((row.tx_json ?? row.tx ?? {}) as Record<string, unknown>) ?? {};
      if (String(source.ParentBatchID ?? "").toUpperCase() !== outerHash) continue;
      const meta = (row.meta ?? source.meta) as { TransactionResult?: string } | undefined;
      if (meta?.TransactionResult && meta.TransactionResult !== "tesSUCCESS") continue;
      found.push({ ...source, meta: row.meta ?? source.meta, validated: true });
    }
    if (found.length) return found;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return [];
}

function embeddedInnerHashes(outer: Record<string, unknown>) {
  const raw = outer.RawTransactions;
  if (!Array.isArray(raw)) return [];
  const hashes: string[] = [];
  for (const row of raw) {
    const hash = String((row as { RawTransaction?: { hash?: unknown } })?.RawTransaction?.hash ?? "").toUpperCase();
    if (TX_HASH.test(hash)) hashes.push(hash);
  }
  return hashes;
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
    if (memoText(memo.MemoType).toLowerCase() !== "nft-swap" && memoText(memo.MemoType).toLowerCase() !== "trade") continue;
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

const artCache = new Map<string, { name: string; image: string; collection: string }>();
const labelCache = new Map<string, { at: number; name: string; image: string; source: "" | "cafe" | "xrpl" }>();
let xrplPauseUntil = 0;

type HeldLabel = {
  key: string;
  name: string;
  image: string;
  source: "" | "cafe" | "xrpl";
  sampleId: string;
  sampleName: string;
  sampleImage: string;
};

async function labelSamples(samples: [string, string][]) {
  const rows: HeldLabel[] = new Array(samples.length);
  let cursor = 0;
  async function worker() {
    while (cursor < samples.length) {
      const current = cursor;
      cursor += 1;
      const pair = samples[current];
      if (!pair) continue;
      rows[current] = await oneLabel(pair[0], pair[1]);
    }
  }
  const workers = Array.from({ length: Math.min(8, samples.length) }, () => worker());
  await Promise.race([Promise.all(workers), new Promise((resolve) => setTimeout(resolve, 2500))]);
  return rows.filter((row) => row != null);
}

async function oneLabel(key: string, id: string): Promise<HeldLabel> {
  const cached = labelCache.get(key);
  if (cached && Date.now() - cached.at < (cached.name ? 600_000 : 60_000)) {
    return { key, name: cached.name, image: cached.image, source: cached.source, sampleId: id, sampleName: "", sampleImage: "" };
  }
  const art = await cafePick(id, 1500);
  if (art?.collection) {
    labelCache.set(key, { at: Date.now(), name: art.collection, image: art.image, source: "cafe" });
    return { key, name: art.collection, image: art.image, source: "cafe", sampleId: id, sampleName: art.name, sampleImage: art.image };
  }
  const split = key.split(":");
  const issuer = split[0] ?? "";
  const taxon = Number(split[1]);
  const fallback = ADDR.test(issuer) && Number.isInteger(taxon) ? await xrplCollection(issuer, taxon) : { name: "", image: "", known: false };
  if (fallback.name) {
    labelCache.set(key, { at: Date.now(), name: fallback.name, image: fallback.image, source: "xrpl" });
    return {
      key,
      name: fallback.name,
      image: fallback.image,
      source: "xrpl",
      sampleId: id,
      sampleName: art?.name ?? "",
      sampleImage: art?.image ?? "",
    };
  }
  if (art && fallback.known) labelCache.set(key, { at: Date.now(), name: "", image: "", source: "" });
  return { key, name: "", image: "", source: "", sampleId: id, sampleName: art?.name ?? "", sampleImage: art?.image ?? "" };
}

async function xrplCollection(issuer: string, taxon: number) {
  const key = `${issuer}:${taxon}`;
  const hit = labelCache.get(key);
  if (hit && Date.now() - hit.at < (hit.name ? 600_000 : 60_000)) return { name: hit.name, image: hit.image, known: true };
  if (Date.now() < xrplPauseUntil) return { name: "", image: "", known: false };
  try {
    const response = await fetch(`https://api.xrpl.to/v1/nft/collections/${issuer}:${taxon}?lightweight=true`, {
      headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(1200),
    });
    if (response.status === 429) {
      xrplPauseUntil = Date.now() + 60_000;
      return { name: "", image: "", known: false };
    }
    if (!response.ok) return { name: "", image: "", known: true };
    const json = (await response.json()) as Record<string, unknown>;
    const nested = json.collection && typeof json.collection === "object" ? (json.collection as Record<string, unknown>) : json;
    const name = typeof nested.name === "string" ? nested.name.slice(0, 80) : "";
    const logo = typeof nested.logoImage === "string" ? nested.logoImage : "";
    const image = logo && !logo.includes("/") ? `https://api.xrpl.to/v1/nft-collection-thumb/${encodeURIComponent(logo)}` : "";
    return { name, image, known: true };
  } catch {
    return { name: "", image: "", known: false };
  }
}

function nftSerial(id: string, raw: unknown) {
  const fromRow = Number(raw);
  if (Number.isInteger(fromRow) && fromRow > 0) return fromRow;
  const n = Number.parseInt(id.slice(-8), 16);
  return Number.isFinite(n) ? n : 0;
}

function heldShell(row: Record<string, unknown>, owner: string): NftItem | null {
  const id = String(row.NFTokenID ?? "").toUpperCase();
  if (!NFT_ID.test(id)) return null;
  const uri = gateway(decodeHex(String(row.URI ?? "")));
  const direct = /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(uri.split("#")[0]) ? uri : "";
  const taxon = Number(row.NFTokenTaxon ?? 0);
  return {
    id,
    issuer: String(row.Issuer ?? ""),
    owner,
    taxon: Number.isFinite(taxon) ? taxon : 0,
    serial: nftSerial(id, row.nft_serial),
    name: "",
    image: direct,
    royaltyPct: Number(row.TransferFee ?? row.transfer_fee ?? 0) / 1000,
    sell: null,
    bids: [],
    yours: [],
    valueXrp: 0,
    rarityRank: 0,
  };
}

async function cafePick(id: string, timeout = 3500) {
  const hit = artCache.get(id);
  if (hit) return hit;
  try {
    const response = await fetch(`https://api.xrp.cafe/api/nft/${id}`, {
      headers: { accept: "application/json", referer: "https://xrp.cafe/", "user-agent": "XRPLJungleDex/1.0" },
      signal: AbortSignal.timeout(timeout),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { nft?: Record<string, unknown> };
    const nft = json.nft;
    if (!nft) return null;
    const body = {
      name: typeof nft.item_name === "string" ? nft.item_name.slice(0, 80) : "",
      image: firstArt(nft.media_url_sm, nft.media_url, nft.original_media_url),
      collection: typeof nft.collection_name === "string" ? nft.collection_name.slice(0, 80) : "",
    };
    if (body.image || body.name || body.collection) artCache.set(id, body);
    return body;
  } catch {
    return null;
  }
}

async function heldArt(id: string, quick: boolean) {
  const hit = artCache.get(id);
  if (hit?.image) return { id, name: hit.name, image: hit.image, collection: hit.collection };
  const cafe = hit ?? (await cafePick(id));
  if (quick || cafe?.image) return { id, name: cafe?.name ?? "", image: cafe?.image ?? "", collection: cafe?.collection ?? "" };
  try {
    const response = await fetch("https://xrplcluster.com", {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": "XRPLJungleDex/1.0" },
      body: JSON.stringify({ method: "nft_info", params: [{ nft_id: id, ledger_index: "validated" }] }),
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return { id, name: cafe?.name ?? "", image: "", collection: cafe?.collection ?? "" };
    const json = (await response.json()) as { result?: { uri?: unknown } };
    const meta = await readMeta(decodeHex(String(json.result?.uri ?? "")));
    const body = { name: meta.name || cafe?.name || "", image: meta.image, collection: cafe?.collection ?? "" };
    if (body.image || body.name) artCache.set(id, body);
    return { id, ...body };
  } catch {
    return { id, name: cafe?.name ?? "", image: "", collection: cafe?.collection ?? "" };
  }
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

const RIPPLE_EPOCH = 946684800;
const MASTER_OFF = 0x00100000;

export type NftTrade = {
  id: string;
  fromAddress: string;
  toAddress: string;
  toNft: string;
  wantIds: string[];
  giveIds: string[];
  expiration: number;
};

type TradeRow = {
  id: string;
  from_address: string;
  to_address: string;
  to_nft: string;
  give_ids: string;
  from_sequence: number;
  to_sequence: number;
  expiration: number;
  batch_json: string;
};

function asTrade(row: TradeRow): NftTrade {
  const wantIds = row.to_nft.split(",").map((id) => id.trim()).filter(Boolean);
  return {
    id: row.id,
    fromAddress: row.from_address,
    toAddress: row.to_address,
    toNft: wantIds[0] ?? "",
    wantIds,
    giveIds: row.give_ids.split(",").filter(Boolean),
    expiration: Number(row.expiration),
  };
}

async function nftOwner(id: string) {
  const info = await clio("nft_info", { nft_id: id, ledger_index: "validated" });
  return String(info?.owner ?? info?.Owner ?? "");
}

async function accountRoot(address: string) {
  const result = await ledger("account_info", { account: address, ledger_index: "validated" });
  const data = result?.account_data as Record<string, unknown> | undefined;
  if (!data || !Number.isInteger(Number(data.Sequence))) return null;
  return {
    sequence: Number(data.Sequence),
    balance: BigInt(String(data.Balance ?? "0")),
    regularKey: typeof data.RegularKey === "string" ? data.RegularKey : "",
    masterDisabled: (Number(data.Flags ?? 0) & MASTER_OFF) === MASTER_OFF,
  };
}

async function rippleClock() {
  const result = await ledger("ledger", { ledger_index: "validated" });
  const body = (result?.ledger ?? null) as Record<string, unknown> | null;
  const close = Number(body?.close_time ?? 0);
  const index = Number(body?.ledger_index ?? result?.ledger_index ?? 0);
  return {
    close: Number.isInteger(close) && close > 0 ? close : Math.floor(Date.now() / 1000) - RIPPLE_EPOCH,
    index: Number.isInteger(index) ? index : 0,
  };
}

async function outerFee(innerCount: number) {
  const result = await ledger("fee", {});
  const drops = result?.drops as { open_ledger_fee?: string; base_fee?: string } | undefined;
  const base = BigInt(drops?.open_ledger_fee || drops?.base_fee || "10");
  const need = base * BigInt(2 + innerCount + 1) * 2n;
  if (need <= 0n || need > 200_000n) throw new Error("The network fee is too high for this trade. Nothing was submitted.");
  return need.toString();
}

async function ownersMatch(holder: string, initiator: string, wantIds: string[], giveIds: string[]) {
  const owners = await Promise.all([...wantIds, ...giveIds].map((id) => nftOwner(id)));
  for (let i = 0; i < wantIds.length; i += 1) {
    if (owners[i] !== holder) return "One of the NFTs on their side cannot move, so nothing was submitted.";
  }
  for (let i = 0; i < giveIds.length; i += 1) {
    if (owners[wantIds.length + i] !== initiator) return "One of the offered NFTs cannot move, so nothing was submitted.";
  }
  return "";
}

function tradeIds(ids: string[]) {
  const clean = ids.map((id) => id.toUpperCase());
  if (clean.length < 1 || clean.length > 2 || clean.some((id) => !NFT_ID.test(id))) {
    throw new Error("Only 1 for 1, 2 for 1, and 1 for 2 trades are allowed.");
  }
  if (new Set(clean).size !== clean.length) throw new Error("Bad trade.");
  return clean;
}

function tradeShapeOk(give: number, want: number) {
  return (want === 1 && (give === 1 || give === 2)) || (give === 1 && want === 2);
}

export const openAtomicTrade = createServerFn({ method: "POST" })
  .validator((input: { holder?: string; wantId?: string; wantIds?: string[]; giveIds?: string[] }) => {
    const holder = String(input?.holder ?? "").trim();
    const listed = Array.isArray(input?.wantIds) ? input.wantIds.map((id) => String(id ?? "")) : [];
    const single = String(input?.wantId ?? "").trim();
    const wantIds = tradeIds(listed.length ? listed : single ? [single] : []);
    const giveIds = tradeIds(Array.isArray(input?.giveIds) ? input.giveIds.map((id) => String(id ?? "")) : []);
    if (!ADDR.test(holder) || !tradeShapeOk(giveIds.length, wantIds.length) || wantIds.some((id) => giveIds.includes(id))) {
      throw new Error("Only 1 for 1, 2 for 1, and 1 for 2 trades are allowed.");
    }
    return { holder, wantIds, giveIds };
  })
  .handler(async ({ data }) => {
    const { tradeSigner, pushTradeLock } = await import("@/lib/xaman-session.server");
    const { buildAtomicTrade, LOCK_SECONDS } = await import("@/lib/nft-atomic");
    const initiator = await tradeSigner();
    if (initiator === data.holder) throw new Error("You already hold the NFT you asked for.");
    const owned = await ownersMatch(data.holder, initiator, data.wantIds, data.giveIds);
    if (owned) throw new Error(owned);
    const from = await accountRoot(initiator);
    const to = await accountRoot(data.holder);
    if (!from || !to) throw new Error("Could not read a wallet sequence. Nothing was submitted.");
    if (from.balance < 200_000n) throw new Error("This wallet does not have the 0.1 XRP desk fee. Nothing was submitted.");
    const clock = await rippleClock();
    const trade = buildAtomicTrade({
      initiator,
      holder: data.holder,
      giveIds: data.giveIds,
      wantIds: data.wantIds,
      initiatorSequence: from.sequence,
      holderSequence: to.sequence,
      expiration: clock.close + LOCK_SECONDS,
    });
    const batch = trade.batches[0];
    if (!batch || trade.batches.length !== 1) throw new Error("This trade cannot fit in one transaction.");
    const opened = await pushTradeLock(
      batch as Record<string, unknown>,
      "Lock this NFT trade. Nothing moves until the other wallet signs the same transaction. 0.1 XRP goes from you to the desk. If any NFT cannot move, nothing moves.",
    );
    return { steps: [{ uuid: opened.uuid, url: opened.url }], uuid: opened.uuid, url: opened.url };
  });

export const finishAtomicTrade = createServerFn({ method: "POST" })
  .validator((input: { uuid?: string; uuids?: string[] }) => {
    const raw = Array.isArray(input?.uuids) && input.uuids.length ? input.uuids : [input?.uuid];
    const uuids = raw.map((id) => String(id ?? "").trim());
    if (uuids.length < 1 || uuids.length > 3 || uuids.some((id) => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Bad sign request.");
    return { uuids };
  })
  .handler(async ({ data }) => {
    const { tradeLockHex, tradeSigner } = await import("@/lib/xaman-session.server");
    const hexes: string[] = [];
    for (const uuid of data.uuids) {
      const signed = await tradeLockHex(uuid);
      if (signed.rejected) return { ready: false, rejected: true, id: "", signed: hexes.length };
      if (!signed.hex) return { ready: false, rejected: false, id: "", signed: hexes.length };
      hexes.push(signed.hex);
    }
    const { decode } = await import("ripple-binary-codec");
    const { readAtomicTrade, signerOwnsKey } = await import("@/lib/nft-atomic");
    const decoded: unknown[] = [];
    for (const hex of hexes) {
      try {
        decoded.push(decode(hex));
      } catch {
        throw new Error("Xaman signed, but the lock could not be read. Nothing was posted.");
      }
    }
    const parts = readAtomicTrade(decoded);
    if (!parts) throw new Error("That signature is not a locked trade. Nothing was posted.");
    const initiator = await tradeSigner();
    if (parts.initiator !== initiator) throw new Error("That lock is for a different wallet. Nothing was posted.");
    const from = await accountRoot(initiator);
    const to = await accountRoot(parts.holder);
    if (!from || !to) throw new Error("Could not read a wallet sequence. Nothing was posted.");
    if (!signerOwnsKey(parts.pub, initiator, from.regularKey, from.masterDisabled)) {
      throw new Error("Xaman signed with a key this account does not use. Nothing was posted.");
    }
    if (from.sequence !== parts.initiatorSequence || to.sequence !== parts.holderSequence) {
      throw new Error("A wallet sent another transaction, so this lock no longer matches. Nothing was posted.");
    }
    const clock = await rippleClock();
    if (parts.expiration < clock.close + 60) throw new Error("This lock has ended. Nothing was posted.");
    const owned = await ownersMatch(parts.holder, initiator, parts.wantIds, parts.giveIds);
    if (owned) throw new Error(owned);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const giveIds = parts.giveIds.join(",");
    const wantIds = parts.wantIds.join(",");
    const existing = await sql<TradeRow>`
      select id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json
      from nft_trades
      where from_address = ${initiator} and to_address = ${parts.holder} and to_nft = ${wantIds}
        and give_ids = ${giveIds} and from_sequence = ${parts.initiatorSequence} and to_sequence = ${parts.holderSequence}
      limit 1
    `;
    if (existing[0]) return { ready: true, rejected: false, id: existing[0].id, signed: hexes.length };
    const stored = decoded.map((row) => {
      const tx = row as Record<string, unknown>;
      return {
        TransactionType: "Batch",
        Account: tx.Account,
        Sequence: tx.Sequence,
        Flags: tx.Flags,
        RawTransactions: tx.RawTransactions,
        BatchSigners: tx.BatchSigners,
      };
    });
    const id = crypto.randomUUID();
    await sql`
      insert into nft_trades (id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json)
      values (${id}, ${initiator}, ${parts.holder}, ${wantIds}, ${giveIds}, ${parts.initiatorSequence}, ${parts.holderSequence}, ${parts.expiration}, ${JSON.stringify(stored.length === 1 ? stored[0] : stored)})
    `;
    return { ready: true, rejected: false, id, signed: hexes.length };
  });

export const listAtomicTrades = createServerFn({ method: "POST" })
  .validator((input: { account?: string; nftId?: string }) => {
    const account = String(input?.account ?? "").trim();
    const nftId = String(input?.nftId ?? "").trim().toUpperCase();
    if (account && !ADDR.test(account)) throw new Error("Bad account.");
    if (nftId && !NFT_ID.test(nftId)) throw new Error("Bad NFT.");
    if (!account && !nftId) throw new Error("Nothing to look up.");
    return { account, nftId };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const now = Math.floor(Date.now() / 1000) - RIPPLE_EPOCH;
    await sql`delete from nft_trades where expiration < ${now}`;
    const rows = data.account
      ? await sql<TradeRow>`
          select id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json
          from nft_trades
          where from_address = ${data.account} or to_address = ${data.account}
            or (${data.nftId} <> '' and (to_nft like ${"%" + data.nftId + "%"} or give_ids like ${"%" + data.nftId + "%"}))
          order by created_at desc
          limit 30
        `
      : await sql<TradeRow>`
          select id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json
          from nft_trades
          where to_nft like ${"%" + data.nftId + "%"} or give_ids like ${"%" + data.nftId + "%"}
          order by created_at desc
          limit 30
        `;
    const trades = rows.map(asTrade).filter((row) => !data.nftId || row.wantIds.includes(data.nftId) || row.giveIds.includes(data.nftId));
    return { trades };
  });

export const claimAtomicTrade = createServerFn({ method: "POST" })
  .validator((input: { id?: string; holder?: string }) => {
    const id = String(input?.id ?? "").trim();
    const holder = String(input?.holder ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id) || !ADDR.test(holder)) throw new Error("Bad trade.");
    return { id, holder };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const { describeTradeBatch, withSubmitFields } = await import("@/lib/nft-atomic");
    const sql = await getSql();
    const rows = await sql<TradeRow>`
      select id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json
      from nft_trades where id = ${data.id} limit 1
    `;
    const row = rows[0];
    if (!row || row.to_address !== data.holder) throw new Error("That trade is not for this wallet. Nothing was submitted.");
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.batch_json);
    } catch {
      throw new Error("This lock can no longer be read. Nothing was submitted.");
    }
    const list = Array.isArray(parsed) ? parsed : parsed && typeof parsed === "object" ? [parsed] : [];
    if (list.length !== 1) throw new Error("This lock can no longer be read. Nothing was submitted.");
    const part = describeTradeBatch(list[0]);
    const batch = list[0];
    if (!part || part.kind !== "settlement" || part.holder !== data.holder || !batch || typeof batch !== "object" || Array.isArray(batch)) {
      throw new Error("This lock can no longer be read. Nothing was submitted.");
    }
    const body = batch as Record<string, unknown>;
    const innerCount = Array.isArray(body.RawTransactions) ? body.RawTransactions.length : 0;
    if (innerCount < 2 || innerCount > 8) throw new Error("This lock can no longer be read. Nothing was submitted.");
    const from = await accountRoot(part.initiator);
    const to = await accountRoot(part.holder);
    if (!from || !to) throw new Error("Could not read a wallet sequence. Nothing was submitted.");
    const clock = await rippleClock();
    if (!clock.index || part.expiration < clock.close + 30) throw new Error("This lock has ended. Nothing was submitted.");
    const owners = await Promise.all([...part.wantIds, ...part.giveIds].map((id) => nftOwner(id)));
    const moved =
      part.wantIds.every((_, n) => owners[n] === part.initiator) &&
      part.giveIds.every((_, n) => owners[part.wantIds.length + n] === part.holder);
    if (moved) return { done: true, txJson: "" };
    if (from.sequence !== part.initiatorSequence || to.sequence !== part.holderSequence) {
      throw new Error("A wallet sent another transaction, so this lock no longer matches. Nothing was submitted.");
    }
    if (part.wantIds.some((_, n) => owners[n] !== part.holder)) {
      throw new Error("You no longer hold an NFT they asked for. Nothing was submitted.");
    }
    if (part.giveIds.some((_, n) => owners[part.wantIds.length + n] !== part.initiator)) {
      throw new Error("One of the offered NFTs cannot move, so nothing was submitted.");
    }
    const fee = await outerFee(innerCount);
    return { done: false, txJson: JSON.stringify(withSubmitFields(body, fee, clock.index + 250)) };
  });

export const confirmAtomicTrade = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = String(input?.id ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Bad trade.");
    return { id };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<TradeRow>`
      select id, from_address, to_address, to_nft, give_ids, from_sequence, to_sequence, expiration, batch_json
      from nft_trades where id = ${data.id} limit 1
    `;
    const row = rows[0];
    if (!row) return { settled: false };
    const giveIds = row.give_ids.split(",").filter(Boolean);
    const wantIds = row.to_nft.split(",").filter(Boolean);
    for (const id of wantIds) {
      if ((await nftOwner(id)) !== row.from_address) return { settled: false };
    }
    for (const id of giveIds) {
      if ((await nftOwner(id)) !== row.to_address) return { settled: false };
    }
    await sql`delete from nft_trades where id = ${data.id}`;
    return { settled: true };
  });

export const dropAtomicTrade = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = String(input?.id ?? "").trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Bad trade.");
    return { id };
  })
  .handler(async ({ data }) => {
    const { tradeSigner } = await import("@/lib/xaman-session.server");
    const me = await tradeSigner();
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from nft_trades where id = ${data.id} and from_address = ${me}`;
    return { ok: true as const };
  });


const SWAP_UUID = /^[0-9a-f-]{36}$/i;

export type DeskSwap = {
  id: string;
  maker: string;
  taker: string;
  makerNfts: string[];
  takerNfts: string[];
  makerXrp: string;
  takerXrp: string;
  status: string;
  submitter: string;
  cosigner: string;
  expiration: number;
  hash: string;
};

type DeskRow = {
  id: string;
  maker: string;
  taker: string;
  maker_nfts: string;
  taker_nfts: string;
  maker_xrp: string;
  taker_xrp: string;
  status: string;
  submitter: string;
  cosigner: string;
  prepared_json: string;
  cosigned_json: string;
  cosign_payload: string;
  outer_hash: string;
  expiration: number;
  submitter_sequence: number;
  cosigner_sequence: number;
};

function splitIds(value: string) {
  return value.split(",").map((id) => id.trim()).filter(Boolean);
}

function asDesk(row: DeskRow): DeskSwap {
  return {
    id: row.id,
    maker: row.maker,
    taker: row.taker,
    makerNfts: splitIds(row.maker_nfts),
    takerNfts: splitIds(row.taker_nfts),
    makerXrp: row.maker_xrp || "",
    takerXrp: row.taker_xrp || "",
    status: row.status,
    submitter: row.submitter || "",
    cosigner: row.cosigner || "",
    expiration: Number(row.expiration) || 0,
    hash: row.outer_hash || "",
  };
}

async function deskRow(id: string) {
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const rows = await sql<DeskRow>`select * from nft_swap_desk where id = ${id} limit 1`;
  return { sql, row: rows[0] ?? null };
}

async function ownedBy(address: string, ids: string[], who: string) {
  for (const id of ids) {
    if ((await nftOwner(id)) !== address) return `NFT …${id.slice(-6)} is not in ${who}. Nothing was submitted.`;
  }
  return "";
}

async function swapNetworkFee(innerCount: number) {
  const result = await ledger("fee", {});
  const drops = result?.drops as { base_fee?: string; open_ledger_fee?: string; minimum_fee?: string } | undefined;
  const base = BigInt(drops?.base_fee || "10");
  const open = BigInt(drops?.open_ledger_fee || drops?.minimum_fee || base.toString());
  const unit = open > base ? open : base;
  const need = unit * BigInt(2 + innerCount + 1);
  if (need <= 0n || need > 5000n) throw new Error("The network fee is too high to start this swap. Nothing was signed.");
  return need.toString();
}

function xrpSide(makerXrp: string, takerXrp: string) {
  return { maker: makerXrp || null, taker: takerXrp || null };
}

async function deskInstruction(row: DeskRow, account: string, action: "first" | "post") {
  const mine = account === row.maker;
  const give = splitIds(mine ? row.maker_nfts : row.taker_nfts);
  const get = splitIds(mine ? row.taker_nfts : row.maker_nfts);
  const pay = dropsWords(mine ? row.maker_xrp : row.taker_xrp, "–");
  const recv = dropsWords(mine ? row.taker_xrp : row.maker_xrp, "+");
  const names = await labelNfts([...give, ...get]);
  const giveText = give.map((id) => names.get(id) || `NFT …${id.slice(-4)}`).join(", ");
  const getText = get.map((id) => names.get(id) || `NFT …${id.slice(-4)}`).join(", ");
  const lead =
    action === "first"
      ? "Sign first in Xaman. Nothing is sent until the other wallet posts this same trade."
      : "Sign and post this NFT swap in Xaman.";
  return `${lead} You give ${giveText}${pay ? ` ${pay}` : ""}. You get ${getText}${recv ? ` ${recv}` : ""}. All or nothing. If any NFT cannot move, nothing moves. No swap fee.`.slice(0, 480);
}

function dropsWords(drops: string, sign: string) {
  if (!/^[0-9]+$/.test(drops)) return "";
  const whole = BigInt(drops) / 1_000_000n;
  const frac = (BigInt(drops) % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  if (whole === 0n && !frac) return "";
  return `${sign} ${frac ? `${whole.toString()}.${frac}` : whole.toString()} XRP`;
}

async function labelNfts(ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 4);
  const map = new Map<string, string>();
  await Promise.race([
    Promise.all(
      unique.map(async (id) => {
        const art = await heldArt(id, true);
        if (art.name) map.set(id, art.name.slice(0, 40));
      }),
    ),
    new Promise((resolve) => setTimeout(resolve, 1800)),
  ]);
  return map;
}

export const proposeDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { account?: string; taker?: string; giveIds?: string[]; wantIds?: string[]; giveXrp?: string; wantXrp?: string }) => {
    const account = String(input?.account ?? "").trim();
    const taker = String(input?.taker ?? "").trim();
    const giveIds = (Array.isArray(input?.giveIds) ? input.giveIds : []).map((id) => String(id ?? "").trim().toUpperCase());
    const wantIds = (Array.isArray(input?.wantIds) ? input.wantIds : []).map((id) => String(id ?? "").trim().toUpperCase());
    const giveXrp = String(input?.giveXrp ?? "").trim().slice(0, 24);
    const wantXrp = String(input?.wantXrp ?? "").trim().slice(0, 24);
    if (!ADDR.test(account) || !ADDR.test(taker) || giveIds.length > 4 || wantIds.length > 4) throw new Error("Bad swap.");
    return { account, taker, giveIds, wantIds, giveXrp, wantXrp };
  })
  .handler(async ({ data }) => {
    const { checkSwapTerms, dropsFromXrp } = await import("@/lib/nft-atomic");
    const maker = data.account;
    if (maker === data.taker) throw new Error("A swap needs two different wallets.");
    const giveDrops = data.giveXrp ? dropsFromXrp(data.giveXrp) : null;
    const wantDrops = data.wantXrp ? dropsFromXrp(data.wantXrp) : null;
    if (data.giveXrp && !giveDrops) throw new Error("The XRP amount must be a positive number with at most 6 decimals.");
    if (data.wantXrp && !wantDrops) throw new Error("The XRP amount must be a positive number with at most 6 decimals.");
    const terms = checkSwapTerms({
      maker,
      taker: data.taker,
      makerNfts: data.giveIds,
      takerNfts: data.wantIds,
      makerXrpDrops: giveDrops,
      takerXrpDrops: wantDrops,
    });
    if (!terms.ok) throw new Error(terms.reason);
    const yours = await ownedBy(maker, data.giveIds, "your wallet");
    if (yours) throw new Error(yours);
    const theirs = await ownedBy(data.taker, data.wantIds, "their wallet");
    if (theirs) throw new Error(theirs);
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const id = crypto.randomUUID();
    await sql`
      insert into nft_swap_desk (id, maker, taker, maker_nfts, taker_nfts, maker_xrp, taker_xrp, status)
      values (${id}, ${maker}, ${data.taker}, ${data.giveIds.join(",")}, ${data.wantIds.join(",")}, ${giveDrops ?? ""}, ${wantDrops ?? ""}, ${"proposed"})
    `;
    return { id };
  });

export const answerDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string; accept?: boolean }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account, accept: input?.accept === true };
  })
  .handler(async ({ data }) => {
    const { sql, row } = await deskRow(data.id);
    if (!row || row.taker !== data.account || row.status !== "proposed") throw new Error("That swap is not waiting for this wallet.");
    const status = data.accept ? "agreed" : "declined";
    await sql`update nft_swap_desk set status = ${status} where id = ${data.id} and status = ${"proposed"} and taker = ${data.account}`;
    return { ok: true as const, status };
  });

export const cancelDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account };
  })
  .handler(async ({ data }) => {
    const { sql, row } = await deskRow(data.id);
    if (!row || (row.maker !== data.account && row.taker !== data.account)) throw new Error("That swap is not yours.");
    if (row.status === "settled") throw new Error("That swap already completed. The NFTs already moved.");
    if (row.status === "cancelled" || row.status === "declined") return { ok: true as const, live: false };
    const clock = await rippleClock();
    const live = (row.status === "signing" || row.status === "cosigned") && Number(row.expiration) >= clock.close;
    await sql`update nft_swap_desk set status = ${"cancelled"} where id = ${data.id}`;
    return { ok: true as const, live };
  });

export const closeOldDeskSwaps = createServerFn({ method: "POST" })
  .validator((input: { account?: string }) => {
    const account = String(input?.account ?? "").trim();
    if (!ADDR.test(account)) throw new Error("Bad account.");
    return { account };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const clock = await rippleClock();
    const rows = await sql<{ id: string }>`
      select id from nft_swap_desk
      where (maker = ${data.account} or taker = ${data.account})
        and status not in (${"cancelled"}, ${"declined"}, ${"settled"})
        and not (status in (${"signing"}, ${"cosigned"}) and expiration >= ${clock.close})
    `;
    for (const row of rows) {
      await sql`update nft_swap_desk set status = ${"cancelled"} where id = ${row.id}`;
    }
    return { closed: rows.length };
  });

export const startDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string; role?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    const role = input?.role === "post" || input?.role === "first" ? input.role : "";
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account, role };
  })
  .handler(async ({ data }) => {
    const { sql, row } = await deskRow(data.id);
    if (!row || (row.maker !== data.account && row.taker !== data.account)) throw new Error("That swap is not yours.");
    const { buildSwapBatch, checkSwapTerms, SWAP_SIGN_SECONDS, SWAP_MIN_SIGN_SECONDS } = await import("@/lib/nft-atomic");
    const makerNfts = splitIds(row.maker_nfts);
    const takerNfts = splitIds(row.taker_nfts);
    const xrp = xrpSide(row.maker_xrp, row.taker_xrp);
    const terms = checkSwapTerms({
      maker: row.maker,
      taker: row.taker,
      makerNfts,
      takerNfts,
      makerXrpDrops: xrp.maker,
      takerXrpDrops: xrp.taker,
    });
    if (!terms.ok) throw new Error(terms.reason);
    const clock = await rippleClock();
    const live = row.status === "signing" || row.status === "cosigned";
    if (live && row.expiration >= clock.close + SWAP_MIN_SIGN_SECONDS) {
      throw new Error("This swap is already in its 30 minutes. Do not start another.");
    }
    if (!live && row.status !== "agreed" && row.status !== "expired") {
      throw new Error("Both wallets have to agree before the 30 minutes start.");
    }
    const yours = await ownedBy(row.maker, makerNfts, "the first wallet");
    if (yours) throw new Error(yours);
    const theirs = await ownedBy(row.taker, takerNfts, "the second wallet");
    if (theirs) throw new Error(theirs);
    const makerRoot = await accountRoot(row.maker);
    const takerRoot = await accountRoot(row.taker);
    if (!makerRoot || !takerRoot || !clock.index) throw new Error("Could not read a wallet sequence. Nothing was signed.");
    const payer = xrp.maker ? makerRoot : xrp.taker ? takerRoot : null;
    const paying = xrp.maker || xrp.taker;
    if (payer && paying && payer.balance < BigInt(paying) + 1_000_000n) {
      throw new Error("The wallet adding XRP does not have that much to send. Nothing was signed.");
    }
    const fee = await swapNetworkFee(terms.innerCount);
    const expiration = clock.close + SWAP_SIGN_SECONDS;
    const submitter = data.role === "post" ? data.account : data.role === "first" ? (data.account === row.maker ? row.taker : row.maker) : row.taker;
    const cosigner = submitter === row.maker ? row.taker : row.maker;
    const submitterRoot = submitter === row.maker ? makerRoot : takerRoot;
    const cosignerRoot = cosigner === row.maker ? makerRoot : takerRoot;
    const batch = buildSwapBatch({
      submitter,
      cosigner,
      submitterNfts: submitter === row.maker ? makerNfts : takerNfts,
      cosignerNfts: cosigner === row.maker ? makerNfts : takerNfts,
      submitterXrpDrops: submitter === row.maker ? xrp.maker : xrp.taker,
      cosignerXrpDrops: cosigner === row.maker ? xrp.maker : xrp.taker,
      submitterSequence: submitterRoot.sequence,
      cosignerSequence: cosignerRoot.sequence,
      expiration,
      fee,
      lastLedger: clock.index + 500,
    });
    const prepared = JSON.stringify(batch);
    const updated = await sql`
      update nft_swap_desk
      set status = ${"signing"}, submitter = ${submitter}, cosigner = ${cosigner}, prepared_json = ${prepared},
          cosigned_json = ${""}, cosign_payload = ${""}, expiration = ${expiration}, submitter_sequence = ${submitterRoot.sequence}, cosigner_sequence = ${cosignerRoot.sequence}
      where id = ${data.id} and status = ${row.status}
      returning id
    `;
    if (!updated[0]) throw new Error("This swap changed while it was starting. Nothing was signed.");
    return { id: data.id };
  });

export const openDeskSignature = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = String(input?.id ?? "").trim();
    if (!SWAP_UUID.test(id)) throw new Error("Bad swap.");
    return { id };
  })
  .handler(async ({ data }) => {
    const { xamanAddress, pushTradeLock } = await import("@/lib/xaman-session.server");
    const { explainSwapBatch, SWAP_MIN_SIGN_SECONDS } = await import("@/lib/nft-atomic");
    const maker = await xamanAddress();
    const { row } = await deskRow(data.id);
    if (!row || row.status !== "signing" || row.cosigner !== maker) throw new Error("You are not the first signer for this swap.");
    let prepared: unknown;
    try {
      prepared = JSON.parse(row.prepared_json);
    } catch {
      throw new Error("This swap can no longer be read. Nothing was signed.");
    }
    const read = explainSwapBatch(prepared);
    if (!read.ok || read.swap.cosigned) throw new Error(`The prepared swap is not one this desk would build (${read.ok ? "already signed" : read.reason}). Do not sign it.`);
    const clock = await rippleClock();
    if (row.expiration < clock.close + SWAP_MIN_SIGN_SECONDS) throw new Error("Less than 3 minutes left, not enough to sign safely. Start it again for a fresh 30 minutes.");
    if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was signed.");
    const opened = await pushTradeLock(prepared as Record<string, unknown>, await deskInstruction(row, maker, "first"), 20);
    return { uuid: opened.uuid, url: opened.url };
  });

export const finishDeskSignature = createServerFn({ method: "POST" })
  .validator((input: { id?: string; uuid?: string }) => {
    const id = String(input?.id ?? "").trim();
    const uuid = String(input?.uuid ?? "").trim();
    if (!SWAP_UUID.test(id) || !/^[0-9a-f-]{36}$/i.test(uuid)) throw new Error("Bad sign request.");
    return { id, uuid };
  })
  .handler(async ({ data }) => {
    const { tradeLockHex, xamanAddress } = await import("@/lib/xaman-session.server");
    const signed = await tradeLockHex(data.uuid);
    if (signed.rejected) return { ready: false, rejected: true };
    if (!signed.signed && !signed.hex) return { ready: false, rejected: false };
    const maker = await xamanAddress();
    if (!signed.hex) return commitDeskPayload(data.id, maker, data.uuid);
    const { decode } = await import("ripple-binary-codec");
    const { explainSwapBatch, swapSignatureOk } = await import("@/lib/nft-atomic");
    let decoded: Record<string, unknown>;
    try {
      decoded = canonicalBatch(decode(signed.hex) as Record<string, unknown>);
    } catch {
      throw new Error("The wallet signed, but the swap could not be read. Nothing was posted.");
    }
    const read = explainSwapBatch(decoded);
    if (!read.ok || !read.swap.cosigned || !swapSignatureOk(decoded)) {
      throw new Error(`The prepared swap is not one this desk would build (${read.ok ? "bad signature" : read.reason}). Do not sign it. Nothing was posted.`);
    }
    return commitDeskCosign(data.id, maker, decoded, read.swap);
  });

const BATCH_KEEP = ["TransactionType", "Account", "Flags", "Sequence", "Fee", "LastLedgerSequence", "RawTransactions", "BatchSigners"];

function canonicalBatch(tx: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const key of BATCH_KEEP) if (tx[key] !== undefined) out[key] = tx[key];
  return out;
}

async function commitDeskPayload(id: string, account: string, uuid: string) {
  const { sql, row } = await deskRow(id);
  if (!row || row.status !== "signing" || row.cosigner !== account) throw new Error("That signature is for a different swap. Nothing was posted.");
  if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was posted.");
  const updated = await sql`
    update nft_swap_desk set status = ${"cosigned"}, cosign_payload = ${uuid}
    where id = ${id} and status = ${"signing"} and cosigner = ${account}
    returning id
  `;
  if (!updated[0]) throw new Error("This swap changed while it was being signed. Nothing was posted.");
  return { ready: true as const, rejected: false };
}

async function sequencesHold(row: DeskRow) {
  if (!row.submitter || !row.cosigner) return false;
  const submitter = await accountRoot(row.submitter);
  const cosigner = await accountRoot(row.cosigner);
  if (!submitter || !cosigner) return false;
  return submitter.sequence === row.submitter_sequence && cosigner.sequence === row.cosigner_sequence;
}

async function commitDeskCosign(id: string, account: string, decoded: Record<string, unknown>, swap: import("@/lib/nft-atomic").SwapBatch) {
  const { swapMatchesTerms, signerOwnsKey } = await import("@/lib/nft-atomic");
  const { sql, row } = await deskRow(id);
  if (!row || row.status !== "signing" || row.cosigner !== account) throw new Error("That signature is for a different swap. Nothing was posted.");
  if (row.maker !== account && row.taker !== account) throw new Error("That signature is for a different swap. Nothing was posted.");
  if (swap.cosigner !== account || swap.submitter !== row.submitter) throw new Error("That signature is for a different wallet. Nothing was posted.");
  const match = swapMatchesTerms(swap, {
    maker: row.maker,
    taker: row.taker,
    makerNfts: splitIds(row.maker_nfts),
    takerNfts: splitIds(row.taker_nfts),
    makerXrp: row.maker_xrp,
    takerXrp: row.taker_xrp,
  });
  if (!match || swap.expiration !== row.expiration || swap.outerSequence !== row.submitter_sequence || swap.cosignerFirstSequence !== row.cosigner_sequence) {
    throw new Error("The prepared swap does not match the terms you agreed. Do not sign it. Nothing was posted.");
  }
  const root = await accountRoot(account);
  if (!root || !signerOwnsKey(swap.pub, account, root.regularKey, root.masterDisabled)) {
    throw new Error("That signature is not from a key this wallet uses. Nothing was posted.");
  }
  if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was posted.");
  const stored = canonicalBatch(decoded);
  const updated = await sql`
    update nft_swap_desk set status = ${"cosigned"}, cosigned_json = ${JSON.stringify(stored)}
    where id = ${id} and status = ${"signing"} and cosigner = ${account}
    returning id
  `;
  if (!updated[0]) throw new Error("This swap changed while it was being signed. Nothing was posted.");
  return { ready: true as const, rejected: false };
}

async function retargetDesk(id: string, account: string, cosigner: string) {
  const { sql, row } = await deskRow(id);
  if (!row || (row.maker !== account && row.taker !== account)) throw new Error("That swap is not yours.");
  if (cosigner !== row.maker && cosigner !== row.taker) throw new Error("That wallet is not in this swap.");
  if (row.status !== "signing") throw new Error("This swap is not in its signing window.");
  if (row.cosigned_json) throw new Error("The first signature is already in. Do not change it.");
  if (row.cosigner === cosigner && row.prepared_json && (await sequencesHold(row))) return { cosigner, submitter: row.submitter };
  const { buildSwapBatch, checkSwapTerms, SWAP_MIN_SIGN_SECONDS } = await import("@/lib/nft-atomic");
  const makerNfts = splitIds(row.maker_nfts);
  const takerNfts = splitIds(row.taker_nfts);
  const xrp = xrpSide(row.maker_xrp, row.taker_xrp);
  const terms = checkSwapTerms({
    maker: row.maker,
    taker: row.taker,
    makerNfts,
    takerNfts,
    makerXrpDrops: xrp.maker,
    takerXrpDrops: xrp.taker,
  });
  if (!terms.ok) throw new Error(terms.reason);
  const clock = await rippleClock();
  if (row.expiration < clock.close + SWAP_MIN_SIGN_SECONDS) {
    throw new Error("Less than 3 minutes left, not enough to sign safely. Start it again for a fresh 30 minutes.");
  }
  const submitter = cosigner === row.maker ? row.taker : row.maker;
  const makerRoot = await accountRoot(row.maker);
  const takerRoot = await accountRoot(row.taker);
  if (!makerRoot || !takerRoot || !clock.index) throw new Error("Could not read a wallet sequence. Nothing was signed.");
  const submitterRoot = submitter === row.maker ? makerRoot : takerRoot;
  const cosignerRoot = cosigner === row.maker ? makerRoot : takerRoot;
  const submitterXrp = submitter === row.maker ? xrp.maker : xrp.taker;
  const cosignerXrp = cosigner === row.maker ? xrp.maker : xrp.taker;
  const payer = cosignerXrp ? cosignerRoot : submitterXrp ? submitterRoot : null;
  const paying = cosignerXrp || submitterXrp;
  if (payer && paying && payer.balance < BigInt(paying) + 1_000_000n) {
    throw new Error("The wallet adding XRP does not have that much to send. Nothing was signed.");
  }
  const fee = await swapNetworkFee(terms.innerCount);
  const batch = buildSwapBatch({
    submitter,
    cosigner,
    submitterNfts: submitter === row.maker ? makerNfts : takerNfts,
    cosignerNfts: cosigner === row.maker ? makerNfts : takerNfts,
    submitterXrpDrops: submitterXrp,
    cosignerXrpDrops: cosignerXrp,
    submitterSequence: submitterRoot.sequence,
    cosignerSequence: cosignerRoot.sequence,
    expiration: row.expiration,
    fee,
    lastLedger: clock.index + 500,
  });
  const updated = await sql`
    update nft_swap_desk
    set submitter = ${submitter}, cosigner = ${cosigner}, prepared_json = ${JSON.stringify(batch)},
        cosign_payload = ${""}, submitter_sequence = ${submitterRoot.sequence}, cosigner_sequence = ${cosignerRoot.sequence}
    where id = ${id} and status = ${"signing"} and cosigned_json = ${""}
    returning id
  `;
  if (!updated[0]) throw new Error("This swap changed while the wallets were switching. Nothing was signed.");
  return { cosigner, submitter };
}

export const aimDeskCosigner = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string; cosigner?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    const cosigner = String(input?.cosigner ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account) || !ADDR.test(cosigner)) throw new Error("Bad swap.");
    return { id, account, cosigner };
  })
  .handler(async ({ data }) => {
    const aimed = await retargetDesk(data.id, data.account, data.cosigner);
    return { ok: true as const, cosigner: aimed.cosigner, submitter: aimed.submitter };
  });

export const handFirstSignature = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account };
  })
  .handler(async ({ data }) => {
    const { row } = await deskRow(data.id);
    if (!row || (row.maker !== data.account && row.taker !== data.account)) throw new Error("That swap is not yours.");
    const other = data.account === row.maker ? row.taker : row.maker;
    const aimed = await retargetDesk(data.id, data.account, other);
    return { ok: true as const, cosigner: aimed.cosigner };
  });

export const openDeskCosign = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account };
  })
  .handler(async ({ data }) => {
    const { explainSwapBatch, SWAP_MIN_SIGN_SECONDS } = await import("@/lib/nft-atomic");
    const { row } = await deskRow(data.id);
    if (!row || row.status !== "signing" || row.cosigner !== data.account) throw new Error("You are not the first signer for this swap.");
    let prepared: unknown;
    try {
      prepared = JSON.parse(row.prepared_json);
    } catch {
      throw new Error("This swap can no longer be read. Nothing was signed.");
    }
    const read = explainSwapBatch(prepared);
    if (!read.ok || read.swap.cosigned) throw new Error(`The prepared swap is not one this desk would build (${read.ok ? "already signed" : read.reason}). Do not sign it.`);
    const clock = await rippleClock();
    if (row.expiration < clock.close + SWAP_MIN_SIGN_SECONDS) throw new Error("Less than 3 minutes left, not enough to sign safely. Start it again for a fresh 30 minutes.");
    if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was signed.");
    return { txJson: JSON.stringify(prepared) };
  });

export const saveDeskCosign = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string; txJson?: string; txBlob?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    const txJson = String(input?.txJson ?? "");
    const txBlob = String(input?.txBlob ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    if (txJson.length > 20000 || txBlob.length > 20000) throw new Error("That signature is too large. Nothing was posted.");
    if (txBlob && !/^[A-Fa-f0-9]+$/.test(txBlob)) throw new Error("That signature could not be read. Nothing was posted.");
    if (!txJson && !txBlob) throw new Error("The wallet did not return a signature. Nothing was posted.");
    return { id, account, txJson, txBlob };
  })
  .handler(async ({ data }) => {
    const { decode } = await import("ripple-binary-codec");
    const { absorbCosign, explainSwapBatch, swapSignatureOk } = await import("@/lib/nft-atomic");
    let raw: unknown;
    try {
      raw = data.txBlob ? decode(data.txBlob) : JSON.parse(data.txJson);
    } catch {
      throw new Error("The wallet signed, but the swap could not be read. Nothing was posted.");
    }
    const readSigned = (value: unknown) => {
      if (!value || typeof value !== "object" || Array.isArray(value)) return null;
      const decoded = canonicalBatch(value as Record<string, unknown>);
      const read = explainSwapBatch(decoded);
      if (!read.ok || !read.swap.cosigned || !swapSignatureOk(decoded)) return null;
      return { decoded, swap: read.swap };
    };
    let signed = readSigned(raw);
    if (!signed) {
      const { row } = await deskRow(data.id);
      let prepared: unknown = null;
      try {
        prepared = row ? JSON.parse(row.prepared_json) : null;
      } catch {
        prepared = null;
      }
      signed = readSigned(prepared ? absorbCosign(prepared, raw) : null);
    }
    if (!signed) {
      throw new Error("Joey did not add its signature. Update Joey and sign again in Joey. Nothing was posted.");
    }
    return commitDeskCosign(data.id, data.account, signed.decoded, signed.swap);
  });

export const claimDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { id?: string; account?: string }) => {
    const id = String(input?.id ?? "").trim();
    const account = String(input?.account ?? "").trim();
    if (!SWAP_UUID.test(id) || !ADDR.test(account)) throw new Error("Bad swap.");
    return { id, account };
  })
  .handler(async ({ data }) => {
    const { row } = await deskRow(data.id);
    if (!row || row.status !== "cosigned" || row.submitter !== data.account) {
      throw new Error("You sign last. This swap is not ready for that.");
    }
    if (!row.cosigned_json && row.cosign_payload) {
      throw new Error("The first signature is in Xaman. Sign and post this swap from Xaman. Nothing was submitted.");
    }
    const { explainSwapBatch, swapSignatureOk } = await import("@/lib/nft-atomic");
    let parsed: unknown;
    try {
      parsed = JSON.parse(row.cosigned_json);
    } catch {
      throw new Error("This swap can no longer be read. Nothing was submitted.");
    }
    const read = explainSwapBatch(parsed);
    if (!read.ok || !swapSignatureOk(parsed)) throw new Error("This swap can no longer be read. Nothing was submitted.");
    const clock = await rippleClock();
    if (row.expiration < clock.close + 20) throw new Error("Time is up for this version of the swap. Start it again for a fresh 30 minutes.");
    if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was submitted.");
    const makerMiss = await ownedBy(row.maker, splitIds(row.maker_nfts), "the first wallet");
    const takerMiss = await ownedBy(row.taker, splitIds(row.taker_nfts), "the second wallet");
    if (makerMiss || takerMiss) throw new Error(makerMiss || takerMiss);
    return { txJson: JSON.stringify(parsed) };
  });

export const openDeskPost = createServerFn({ method: "POST" })
  .validator((input: { id?: string }) => {
    const id = String(input?.id ?? "").trim();
    if (!SWAP_UUID.test(id)) throw new Error("Bad swap.");
    return { id };
  })
  .handler(async ({ data }) => {
    const { xamanAddress, pushSignedSwap } = await import("@/lib/xaman-session.server");
    const account = await xamanAddress();
    const { row } = await deskRow(data.id);
    if (!row || row.status !== "cosigned" || row.submitter !== account) {
      throw new Error("You sign and post this trade in Xaman. It is not ready for that yet.");
    }
    const { explainSwapBatch, swapSignatureOk } = await import("@/lib/nft-atomic");
    let parsed: Record<string, unknown> | null = null;
    if (row.cosigned_json) {
      try {
        const value = JSON.parse(row.cosigned_json) as unknown;
        if (value && typeof value === "object" && !Array.isArray(value)) parsed = value as Record<string, unknown>;
      } catch {
        parsed = null;
      }
      const read = explainSwapBatch(parsed);
      if (!read.ok || !swapSignatureOk(parsed)) throw new Error("This swap can no longer be read. Nothing was submitted.");
    } else if (/^[0-9a-f-]{36}$/i.test(row.cosign_payload) && row.prepared_json) {
      try {
        const prepared = JSON.parse(row.prepared_json) as unknown;
        if (!prepared || typeof prepared !== "object" || Array.isArray(prepared)) throw new Error("bad");
        const bare = { ...(prepared as Record<string, unknown>) };
        delete bare.BatchSigners;
        const read = explainSwapBatch(bare);
        if (!read.ok || read.swap.cosigned || read.swap.submitter !== account) throw new Error("bad");
        parsed = { ...(prepared as Record<string, unknown>), BatchSigners: [row.cosign_payload] };
      } catch {
        throw new Error("This swap can no longer be read. Nothing was submitted.");
      }
    }
    if (!parsed) throw new Error("This swap can no longer be read. Nothing was submitted.");
    const clock = await rippleClock();
    if (row.expiration < clock.close + 20) throw new Error("Time is up for this version of the swap. Start it again for a fresh 30 minutes.");
    if (!(await sequencesHold(row))) throw new Error("A wallet sent another transaction, so this swap stopped. Nothing was submitted.");
    const makerMiss = await ownedBy(row.maker, splitIds(row.maker_nfts), "the first wallet");
    const takerMiss = await ownedBy(row.taker, splitIds(row.taker_nfts), "the second wallet");
    if (makerMiss || takerMiss) throw new Error(makerMiss || takerMiss);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("This swap can no longer be read. Nothing was submitted.");
    const opened = await pushSignedSwap(parsed, await deskInstruction(row, account, "post"));
    return { uuid: opened.uuid, url: opened.url };
  });

export const confirmDeskSwap = createServerFn({ method: "POST" })
  .validator((input: { id?: string; hash?: string }) => {
    const id = String(input?.id ?? "").trim();
    const hash = String(input?.hash ?? "").trim().toUpperCase().replace(/^0X/, "");
    if (!SWAP_UUID.test(id)) throw new Error("Bad swap.");
    return { id, hash: NFT_ID.test(hash) ? hash : "" };
  })
  .handler(async ({ data }) => {
    const { sql, row } = await deskRow(data.id);
    if (!row) return { settled: false, hash: "" };
    if (row.status === "settled" && NFT_ID.test(row.outer_hash)) return { settled: true, hash: row.outer_hash };
    return finishDeskSwap(sql, row, data.hash);
  });

async function finishDeskSwap(sql: Awaited<ReturnType<typeof deskRow>>["sql"], row: DeskRow, hint: string) {
  if (row.status === "cancelled" || row.status === "declined") return { settled: false, hash: "" };
  const known = NFT_ID.test(hint) ? hint : NFT_ID.test(row.outer_hash) ? row.outer_hash : "";
  if (known && known !== row.outer_hash) {
    await sql`update nft_swap_desk set outer_hash = ${known} where id = ${row.id} and status <> ${"settled"}`;
    row.outer_hash = known;
  }
  const makerNfts = splitIds(row.maker_nfts);
  const takerNfts = splitIds(row.taker_nfts);
  for (const id of makerNfts) if ((await nftOwner(id)) !== row.taker) return { settled: false, hash: row.outer_hash || "" };
  for (const id of takerNfts) if ((await nftOwner(id)) !== row.maker) return { settled: false, hash: row.outer_hash || "" };
  const hash = await findSwapBatchHash(row, known);
  if (!hash) return { settled: false, hash: "" };
  await sql`update nft_swap_desk set status = ${"settled"}, outer_hash = ${hash} where id = ${row.id}`;
  return { settled: true, hash };
}

async function findSwapBatchHash(row: DeskRow, hint: string) {
  const ids = [...splitIds(row.maker_nfts), ...splitIds(row.taker_nfts)];
  if (hint && (await batchMoved(hint, ids))) return hint;
  if (row.outer_hash && row.outer_hash !== hint && (await batchMoved(row.outer_hash, ids))) return row.outer_hash;
  const accounts = [...new Set([row.submitter, row.maker, row.taker].filter((account) => ADDR.test(account)))];
  for (const account of accounts) {
    const result = await ledger("account_tx", { account, binary: false, limit: 25, forward: false });
    const grouped = new Map<string, Set<string>>();
    for (const item of asArray(result?.transactions)) {
      const source = ((item.tx_json ?? item.tx ?? {}) as Record<string, unknown>) ?? {};
      const meta = (item.meta ?? source.meta) as { TransactionResult?: string } | undefined;
      if (meta?.TransactionResult && meta.TransactionResult !== "tesSUCCESS") continue;
      const hash = String(item.hash ?? source.hash ?? "").toUpperCase();
      if (String(source.TransactionType) === "Batch" && NFT_ID.test(hash) && mentionsNfts(source, ids)) return hash;
      const parent = String(source.ParentBatchID ?? "").toUpperCase();
      const nft = String(source.NFTokenID ?? "").toUpperCase();
      if (!NFT_ID.test(parent) || !ids.includes(nft)) continue;
      const got = grouped.get(parent) ?? new Set<string>();
      got.add(nft);
      grouped.set(parent, got);
    }
    for (const [parent, got] of grouped) {
      if (ids.every((id) => got.has(id))) return parent;
    }
  }
  return "";
}

async function batchMoved(hash: string, ids: string[]) {
  if (!NFT_ID.test(hash)) return false;
  const result = await ledger("tx", { transaction: hash, binary: false });
  if (!result || result.error) return false;
  const body = txBody(result);
  const meta = (body?.meta ?? result.meta) as { TransactionResult?: string } | undefined;
  const validated = body?.validated === true || result.validated === true;
  if (!validated || meta?.TransactionResult !== "tesSUCCESS") return false;
  if (String(body?.TransactionType ?? "") !== "Batch") return false;
  return mentionsNfts(body, ids);
}

function mentionsNfts(value: unknown, ids: string[]) {
  const text = JSON.stringify(value ?? "").toUpperCase();
  return ids.every((id) => text.includes(id));
}

export const listDeskSwaps = createServerFn({ method: "POST" })
  .validator((input: { account?: string; nftId?: string }) => {
    const account = String(input?.account ?? "").trim();
    const nftId = String(input?.nftId ?? "").trim().toUpperCase();
    if (account && !ADDR.test(account)) throw new Error("Bad account.");
    if (nftId && !NFT_ID.test(nftId)) throw new Error("Bad NFT.");
    if (!account && !nftId) throw new Error("Nothing to look up.");
    return { account, nftId };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = data.account
      ? await sql<DeskRow>`
          select * from nft_swap_desk
          where maker = ${data.account} or taker = ${data.account}
             or (${data.nftId} <> '' and (maker_nfts like ${"%" + data.nftId + "%"} or taker_nfts like ${"%" + data.nftId + "%"}))
          order by created_at desc
          limit 40
        `
      : await sql<DeskRow>`
          select * from nft_swap_desk
          where maker_nfts like ${"%" + data.nftId + "%"} or taker_nfts like ${"%" + data.nftId + "%"}
          order by created_at desc
          limit 40
        `;
    const settled = data.account
      ? await sql<DeskRow>`
          select * from nft_swap_desk
          where (maker = ${data.account} or taker = ${data.account}) and status = ${"settled"}
          order by created_at desc
          limit 30
        `
      : [];
    const seen = new Set(rows.map((row) => row.id));
    for (const row of settled) if (!seen.has(row.id)) rows.push(row);
    const clock = await rippleClock();
    const swaps: DeskSwap[] = [];
    let checks = 0;
    for (const row of rows) {
      if (checks < 3 && (row.status === "cosigned" || row.status === "signing")) {
        checks += 1;
        const settled = await finishDeskSwap(sql, row, row.outer_hash || "").catch(() => null);
        if (settled?.settled) {
          row.status = "settled";
          row.outer_hash = settled.hash;
        }
      }
      const swap = asDesk(row);
      if ((swap.status === "signing" || swap.status === "cosigned") && swap.expiration > 0 && swap.expiration < clock.close) {
        await sql`update nft_swap_desk set status = ${"expired"} where id = ${swap.id} and status in (${"signing"}, ${"cosigned"})`;
        swap.status = "expired";
      }
      if (!data.nftId || swap.makerNfts.includes(data.nftId) || swap.takerNfts.includes(data.nftId) || swap.maker === data.account || swap.taker === data.account) {
        swaps.push(swap);
      }
    }
    const visible = swaps.filter((swap) => swap.status !== "cancelled" && swap.status !== "declined");
    const open = visible.filter((swap) => swap.status !== "settled").slice(0, 20);
    const done = visible.filter((swap) => swap.status === "settled");
    return { swaps: [...open, ...done] };
  });
