import { createServerFn } from "@tanstack/react-start";

const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export type WalletProfile = {
  address: string;
  name: string;
  xHandle: string;
  pfp: string;
};

type ProfileRow = { address: string; name: string; x_handle: string; pfp: string };

function asProfile(row: ProfileRow): WalletProfile {
  return { address: row.address, name: row.name, xHandle: row.x_handle || "", pfp: row.pfp || "" };
}

function cleanName(raw: string) {
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, "").replace(/[<>]/g, "").trim().slice(0, 32);
  if (!name) throw new Error("Add a name.");
  return name;
}

function cleanHandle(raw: string) {
  let handle = raw.trim();
  if (!handle) return "";
  handle = handle.replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//i, "").replace(/^@/, "");
  handle = handle.split(/[/?#\s]/)[0] ?? "";
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) throw new Error("An X handle is 1 to 15 letters, numbers, or underscores.");
  return handle;
}

function cleanPfp(raw: string) {
  const pfp = raw.trim();
  if (!pfp) return "";
  if (/^https:\/\/\S+$/.test(pfp) && pfp.length <= 400) return pfp;
  if (/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(pfp) && pfp.length <= 60000) return pfp;
  throw new Error("Use a photo from this device, or an https image link.");
}

export const getWalletProfile = createServerFn({ method: "POST" })
  .validator((input: { address?: string }) => {
    const address = String(input?.address ?? "").trim();
    if (!ADDR.test(address)) throw new Error("That is not an XRPL address.");
    return { address };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<ProfileRow>`select address, name, x_handle, pfp from wallet_profiles where address = ${data.address} limit 1`;
    return { profile: rows[0] ? asProfile(rows[0]) : null };
  });

export const saveWalletProfile = createServerFn({ method: "POST" })
  .validator((input: { address?: string; name?: string; xHandle?: string; pfp?: string }) => {
    const address = String(input?.address ?? "").trim();
    if (!ADDR.test(address)) throw new Error("Connect a wallet first.");
    return {
      address,
      name: cleanName(String(input?.name ?? "")),
      xHandle: cleanHandle(String(input?.xHandle ?? "")),
      pfp: cleanPfp(String(input?.pfp ?? "")),
    };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`
      insert into wallet_profiles (address, name, x_handle, pfp)
      values (${data.address}, ${data.name}, ${data.xHandle}, ${data.pfp})
      on conflict (address) do update set
        name = excluded.name,
        x_handle = excluded.x_handle,
        pfp = excluded.pfp,
        updated_at = now()
    `;
    return { profile: { address: data.address, name: data.name, xHandle: data.xHandle, pfp: data.pfp } satisfies WalletProfile };
  });

export const listFriends = createServerFn({ method: "POST" })
  .validator((input: { address?: string }) => {
    const address = String(input?.address ?? "").trim();
    if (!ADDR.test(address)) throw new Error("Connect a wallet first.");
    return { address };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<ProfileRow>`
      select f.friend as address, coalesce(p.name, '') as name, coalesce(p.x_handle, '') as x_handle, coalesce(p.pfp, '') as pfp
      from wallet_friends f
      left join wallet_profiles p on p.address = f.friend
      where f.owner = ${data.address}
      order by f.created_at desc
    `;
    return { friends: rows.map(asProfile) };
  });

export const saveFriend = createServerFn({ method: "POST" })
  .validator((input: { address?: string; friend?: string }) => {
    const address = String(input?.address ?? "").trim();
    const friend = String(input?.friend ?? "").trim();
    if (!ADDR.test(address)) throw new Error("Connect a wallet first.");
    if (!friend || friend.length > 80) throw new Error("Paste an r-address or an X handle.");
    return { address, friend };
  })
  .handler(async ({ data }) => {
    let friend = data.friend;
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (!ADDR.test(friend)) {
      const handle = cleanHandle(friend);
      if (!handle) throw new Error("Paste an r-address or an X handle.");
      const found = await sql<{ address: string }>`select address from wallet_profiles where lower(x_handle) = ${handle.toLowerCase()} limit 2`;
      if (found.length !== 1) {
        throw new Error(found.length ? "More than one wallet uses that X handle. Paste the r-address." : "No profile uses that X handle. Paste their r-address.");
      }
      friend = found[0].address;
    }
    if (friend === data.address) throw new Error("That is your own wallet.");
    const count = await sql<{ n: number }>`select count(*)::int as n from wallet_friends where owner = ${data.address}`;
    const existing = await sql<{ friend: string }>`select friend from wallet_friends where owner = ${data.address} and friend = ${friend} limit 1`;
    if (!existing[0] && Number(count[0]?.n ?? 0) >= 80) throw new Error("The friends list is full (80).");
    await sql`insert into wallet_friends (owner, friend) values (${data.address}, ${friend}) on conflict (owner, friend) do nothing`;
    const rows = await sql<ProfileRow>`select address, name, x_handle, pfp from wallet_profiles where address = ${friend} limit 1`;
    return { friend: rows[0] ? asProfile(rows[0]) : { address: friend, name: "", xHandle: "", pfp: "" } };
  });

export const dropFriend = createServerFn({ method: "POST" })
  .validator((input: { address?: string; friend?: string }) => {
    const address = String(input?.address ?? "").trim();
    const friend = String(input?.friend ?? "").trim();
    if (!ADDR.test(address) || !ADDR.test(friend)) throw new Error("That friend is not on this list.");
    return { address, friend };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    await sql`delete from wallet_friends where owner = ${data.address} and friend = ${data.friend}`;
    return { ok: true as const };
  });
