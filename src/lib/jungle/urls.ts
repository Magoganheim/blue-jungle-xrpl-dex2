export type TokenLink = { label: string; href: string };

/** Accept http(s) only. Bare hosts get https. Credentials and other schemes are dropped. */
export function sanitizeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 300 || /\s/.test(trimmed)) return null;
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withProto);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  if (!url.hostname || url.hostname === "localhost") return null;
  return url.toString();
}

function socialHref(key: string, value: string): string | null {
  if (/^https?:\/\//i.test(value) || value.includes(".")) return sanitizeHttpUrl(value);
  if (key === "twitter" || key === "x") {
    const handle = value.replace(/^@/, "");
    if (/^[A-Za-z0-9_]{1,15}$/.test(handle)) return `https://x.com/${handle}`;
  }
  if (key === "telegram") {
    const handle = value.replace(/^@/, "");
    if (/^[A-Za-z0-9_]{4,64}$/.test(handle)) return `https://t.me/${handle}`;
  }
  return null;
}

const SOCIAL_LABELS: Record<string, string> = {
  website: "Website",
  twitter: "X",
  x: "X",
  telegram: "Telegram",
  discord: "Discord",
  github: "GitHub",
  instagram: "Instagram",
  youtube: "YouTube",
  medium: "Medium",
  reddit: "Reddit",
  audit: "Audit",
  linktree: "Links",
};

export function externalLinks(raw: {
  domain?: unknown;
  whitepaper?: unknown;
  social?: unknown;
}): TokenLink[] {
  const links: TokenLink[] = [];
  if (typeof raw.domain === "string") {
    const href = sanitizeHttpUrl(raw.domain);
    if (href) links.push({ label: "Site", href });
  }
  if (typeof raw.whitepaper === "string") {
    const href = sanitizeHttpUrl(raw.whitepaper);
    if (href) links.push({ label: "Whitepaper", href });
  }
  const social =
    raw.social && typeof raw.social === "object"
      ? (raw.social as Record<string, unknown>)
      : {};
  for (const [key, label] of Object.entries(SOCIAL_LABELS)) {
    const value = social[key];
    if (typeof value !== "string" || !value.trim()) continue;
    const href = socialHref(key, value.trim());
    if (href) links.push({ label, href });
  }
  const seen = new Set<string>();
  return links.filter((link) => {
    if (seen.has(link.href)) return false;
    seen.add(link.href);
    return true;
  });
}

export function plainText(value: unknown): string {
  if (typeof value !== "string") return "";
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code === 9 || code === 10 || code === 13 || code >= 32) out += char;
  }
  return out.trim().slice(0, 4000);
}
