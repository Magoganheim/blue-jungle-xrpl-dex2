import { createServerFn } from "@tanstack/react-start";
import { allTokens, applyTokenProfiles, type TokenLink } from "@/lib/market";

export type TokenProfile = {
  currency: string;
  issuer: string;
  name: string;
  desc: string;
  icon: string;
  banner: string;
  links: TokenLink[];
  verified?: boolean;
};

const CACHE_MS = 20_000;
const cache = new Map<string, { at: number; profile: TokenProfile }>();

export const tokenProfiles = createServerFn({ method: "POST" })
  .validator((input: { pairs?: { currency?: string; issuer?: string }[] }) => {
    const pairs = Array.isArray(input?.pairs) ? input.pairs : [];
    const clean = pairs
      .slice(0, 24)
      .map((pair) => ({
        currency: (pair?.currency ?? "").trim().toUpperCase(),
        issuer: (pair?.issuer ?? "").trim(),
      }))
      .filter(
        (pair) =>
          (/^[A-Z0-9]{3}$/.test(pair.currency) || /^[A-F0-9]{40}$/.test(pair.currency)) &&
          /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/.test(pair.issuer),
      );
    return { pairs: clean };
  })
  .handler(async ({ data }): Promise<{ profiles: TokenProfile[] }> => {
    const profiles: TokenProfile[] = [];
    const pending: { currency: string; issuer: string }[] = [];
    for (const pair of data.pairs) {
      const hit = cache.get(`${pair.currency}:${pair.issuer}`);
      if (hit && Date.now() - hit.at < CACHE_MS) profiles.push(hit.profile);
      else pending.push(pair);
    }
    const fresh = await mapPool(pending, 3, pullProfile);
    for (const profile of fresh) {
      if (!profile) continue;
      cache.set(`${profile.currency}:${profile.issuer}`, { at: Date.now(), profile });
      profiles.push(profile);
    }
    return { profiles };
  });

let booted = false;

export function bootProfiles() {
  if (booted || typeof window === "undefined") return;
  booted = true;
  const run = () => {
    void refreshProfiles();
  };
  window.setTimeout(run, 1500);
  window.setInterval(run, 12_000);
}

let refreshing = false;

async function refreshProfiles() {
  if (refreshing) return;
  refreshing = true;
  try {
    const due = allTokens()
      .filter((token) => token.live && token.currency && token.issuer && (!token.profileAt || Date.now() - token.profileAt > CACHE_MS))
      .sort((a, b) => {
        const aMissing = a.icon ? 1 : 0;
        const bMissing = b.icon ? 1 : 0;
        if (aMissing !== bMissing) return aMissing - bMissing;
        return (a.profileAt ?? 0) - (b.profileAt ?? 0);
      })
      .slice(0, 12);
    if (!due.length) return;
    const pairs = due.map((token) => ({ currency: token.currency ?? "", issuer: token.issuer }));
    try {
      const result = await tokenProfiles({ data: { pairs } });
      applyTokenProfiles(result.profiles);
    } catch {
      /* the next pass retries whatever is still stale */
    }
  } finally {
    refreshing = false;
  }
}

async function pullProfile(pair: { currency: string; issuer: string }): Promise<TokenProfile | null> {
  const empty: TokenProfile = {
    currency: pair.currency,
    issuer: pair.issuer,
    name: "",
    desc: "",
    icon: "",
    banner: "",
    links: [],
  };
  try {
    const card = await readXrpl(pair);
    const needFallback = !card || !card.desc;
    const [meta, toml] = needFallback ? await Promise.all([readMeta(pair), readToml(pair)]) : [null, null];
    if (!card && !meta && !toml) return null;
    const token = meta?.token ?? {};
    const name = clip(card?.name, 64) || clip(toml?.name, 64) || clip(token.name, 64);
    const desc = clip(card?.desc, 600) || clip(toml?.desc, 600) || clip(token.desc, 600);
    const icon = "";
    const banner = httpsOnly(toml?.banner) || bannerFrom(token.urls);
    const links = card?.links.length ? card.links : toml?.links.length ? toml.links : linksOf(token.urls);
    if (!name && !desc && !icon && !banner && !links.length && !card && !meta) return empty;
    return {
      currency: pair.currency,
      issuer: pair.issuer,
      name,
      desc,
      icon,
      banner,
      links,
      verified: card ? card.verified : undefined,
    };
  } catch {
    return null;
  }
}

async function readXrpl(pair: { currency: string; issuer: string }) {
  const id = `${pair.issuer}_${pair.currency}`;
  const res = await fetch(`https://api.xrpl.to/v1/token/${encodeURIComponent(id)}?desc=yes&skip_metrics=true`, {
    headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { token?: Record<string, unknown> };
  const token = json.token;
  if (!token) return null;
  const name = clip(token.name, 64);
  const desc = clip(token.description, 600);
  const links: TokenLink[] = [];
  const domain = typeof token.domain === "string" ? token.domain.trim().replace(/^https?:\/\//, "") : "";
  const site = domain && domain.includes(".") ? httpsOnly(`https://${domain}`) : "";
  if (site) links.push({ url: site, type: "website", title: "Website" });
  const twitter = typeof (token.social as { twitter?: unknown } | undefined)?.twitter === "string"
    ? (token.social as { twitter: string }).twitter.trim().replace(/^@/, "")
    : "";
  if (/^[A-Za-z0-9_]{1,15}$/.test(twitter)) links.push({ url: `https://x.com/${twitter}`, type: "twitter", title: "X" });
  const paper = httpsOnly(token.whitepaper);
  if (paper) links.push({ url: paper, type: "whitepaper", title: "Whitepaper" });
  const verified = token.verified === 1 || token.verified === true;
  return { name, desc, icon: "", links, verified };
}

async function readMeta(pair: { currency: string; issuer: string }) {
  const res = await fetch(`https://s1.xrplmeta.org/token/${encodeURIComponent(pair.currency)}:${pair.issuer}`, {
    headers: { accept: "application/json", "user-agent": "XRPLJungleDex/1.0" },
    signal: AbortSignal.timeout(8_000),
  });
  if (res.status === 404) return { token: {} as Record<string, unknown>, issuerIcon: "" };
  if (!res.ok) return null;
  const json = (await res.json()) as { meta?: { token?: Record<string, unknown>; issuer?: Record<string, unknown> } };
  return { token: json.meta?.token ?? {}, issuerIcon: typeof json.meta?.issuer?.icon === "string" ? json.meta.issuer.icon : "" };
}

async function readToml(pair: { currency: string; issuer: string }): Promise<TomlToken | null> {
  const domain = await issuerDomain(pair.issuer);
  const host = safeHost(domain);
  if (!host) return null;
  const text = await fetchToml(host);
  if (!text) return null;
  return parseToml(text).find((row) => sameCurrency(row.currency, pair.currency) && (!row.issuer || row.issuer === pair.issuer)) ?? null;
}

async function issuerDomain(account: string) {
  for (const host of ["https://xrplcluster.com", "https://s1.ripple.com:51234"]) {
    try {
      const res = await fetch(host, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "account_info", params: [{ account, ledger_index: "validated" }] }),
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as { result?: { account_data?: { Domain?: string } } };
      const hex = json.result?.account_data?.Domain ?? "";
      if (!hex) return "";
      return hexToText(hex);
    } catch {
      /* try the next node */
    }
  }
  return "";
}

async function fetchToml(host: string) {
  const paths = [`https://${host}/.well-known/xrp-ledger.toml`, `https://${host}/xrp-ledger.toml`];
  for (const url of paths) {
    try {
      const res = await fetch(url, {
        headers: { accept: "text/plain, text/toml, */*", "user-agent": "XRPLJungleDex/1.0" },
        signal: AbortSignal.timeout(8_000),
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (text.includes("[[TOKENS]]") || text.includes("[[ISSUERS]]")) return text.slice(0, 200_000);
    } catch {
      /* the next path, or XRPL Meta, still covers the logo */
    }
  }
  return "";
}

type TomlToken = { currency: string; issuer: string; name: string; desc: string; icon: string; banner: string; links: TokenLink[] };

function parseToml(text: string): TomlToken[] {
  return text.split(/\[\[TOKENS\]\]/i).slice(1).map((block) => {
    const body = block.split(/\n\s*\[\[/)[0] ?? block;
    const fields = readFields(body);
    const site = httpsOnly(fields.weblink || fields.website);
    return {
      currency: unquote(fields.currency).toUpperCase(),
      issuer: unquote(fields.issuer),
      name: unquote(fields.name),
      desc: unquote(fields.desc),
      icon: unquote(fields.icon),
      banner: unquote(fields.banner || fields.header || fields.cover),
      links: site ? [{ url: site, type: "website", title: "Website" }] : [],
    };
  });
}

function readFields(body: string) {
  const fields: Record<string, string> = {};
  for (const line of body.split("\n")) {
    const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    fields[match[1].toLowerCase()] = match[2].trim();
  }
  return fields;
}

function unquote(value: string | undefined) {
  return (value ?? "").trim().replace(/^['"]|['"]$/g, "").trim();
}

function hexToText(hex: string) {
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return "";
  let text = "";
  for (let i = 0; i < hex.length; i += 2) text += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return text.replace(/\0/g, "").trim();
}

function safeHost(domain: string) {
  const host = domain.trim().replace(/^https?:\/\//i, "").split("/")[0]?.split(":")[0]?.toLowerCase() ?? "";
  if (!host || host.length > 120 || !/^[a-z0-9.-]+$/.test(host) || !host.includes(".")) return "";
  return host;
}

function sameCurrency(left: string, right: string) {
  const a = left.trim().toUpperCase();
  const b = right.trim().toUpperCase();
  if (!a || !b) return false;
  if (a === b) return true;
  return hexToText(a).toUpperCase() === b || hexToText(b).toUpperCase() === a;
}

function httpsOnly(value: unknown) {
  if (typeof value !== "string") return "";
  const url = value.trim();
  if (!url.startsWith("https://") || url.length > 400) return "";
  return url;
}

function clip(value: unknown, max: number) {
  if (typeof value !== "string") return "";
  const text = value.trim();
  return text ? text.slice(0, max) : "";
}

function bannerFrom(value: unknown) {
  return linksOf(value).find((link) => /banner|header|cover/i.test(link.type) || /banner|header|cover/i.test(link.title ?? ""))?.url ?? "";
}

function linksOf(value: unknown): TokenLink[] {
  if (!Array.isArray(value)) return [];
  const out: TokenLink[] = [];
  for (const row of value) {
    if (!row || typeof row !== "object") continue;
    const raw = row as { url?: unknown; type?: unknown; title?: unknown };
    const url = httpsOnly(raw.url);
    if (!url) continue;
    out.push({
      url,
      type: typeof raw.type === "string" && raw.type.trim() ? raw.type.trim() : "link",
      title: typeof raw.title === "string" ? raw.title.trim() : undefined,
    });
  }
  return out.slice(0, 8);
}

async function mapPool<T, R>(items: T[], size: number, task: (item: T) => Promise<R>) {
  const out: R[] = [];
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, () => worker()));
  return out;
}
