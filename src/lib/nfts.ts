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
    const params = new URLSearchParams({ search: data.query, pageNumber: String(data.page - 1) });
    const response = await fetch(`https://api.xrp.cafe/api/collections?${params}`, {
      headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0", referer: "https://xrp.cafe/collections" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("The collection list is not available right now.");
    const json = (await response.json()) as { collections?: unknown; totalAmount?: unknown };
    const collections = Array.isArray(json.collections) ? json.collections.flatMap((row) => fromCafe(row)) : [];
    const total = Number(json.totalAmount ?? 0) || collections.length;
    const pages = total > 0 ? Math.ceil(total / 20) : data.page;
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
    },
  ];
}

export const loadCollection = createServerFn({ method: "POST" })
  .validator((input: { issuer?: string; taxon?: string }) => {
    const issuer = (input?.issuer ?? "").trim();
    const taxonText = (input?.taxon ?? "").trim();
    if (!ADDR.test(issuer)) throw new Error("Enter the issuer address.");
    let taxon: number | null = null;
    if (taxonText) {
      if (!/^\d+$/.test(taxonText)) throw new Error("Taxon is a whole number.");
      taxon = Number(taxonText);
      if (taxon > 0xffffffff) throw new Error("That taxon is too large.");
    }
    return { issuer, taxon };
  })
  .handler(async ({ data }) => {
    const key = `${data.issuer}:${data.taxon ?? "*"}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < 30_000) return { items: hit.items };
    const params: Record<string, unknown> = { issuer: data.issuer, limit: 12, ledger_index: "validated" };
    if (data.taxon != null) params.nft_taxon = data.taxon;
    const listed = await clio("nfts_by_issuer", params);
    const rows = asArray(listed?.nfts).filter((row) => !row.is_burned);
    const items = await Promise.all(rows.map((row) => toItem(row)));
    const live = items.filter((item): item is NftItem => item != null);
    cache.set(key, { at: Date.now(), items: live });
    return { items: live };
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

const cache = new Map<string, { at: number; items: NftItem[] }>();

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
