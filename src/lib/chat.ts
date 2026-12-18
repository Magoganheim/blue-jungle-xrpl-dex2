import { createServerFn } from "@tanstack/react-start";

const ADDR = /^r[1-9A-HJ-NP-Za-km-z]{24,34}$/;

export type ChatThread = {
  address: string;
  name: string;
  xHandle: string;
  pfp: string;
  lastBody: string;
  lastAt: string;
};

export type ChatMessage = {
  id: string;
  sender: string;
  body: string;
  at: string;
};

function cleanBody(raw: string) {
  const body = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, 500);
  if (!body) throw new Error("Write a message.");
  return body;
}

function stamp(value: unknown) {
  if (value instanceof Date) return value.toISOString();
  const text = String(value ?? "").trim();
  if (!text) return "";
  const parsed = Date.parse(text.includes("T") ? text : text.replace(" ", "T"));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : "";
}

async function mutual(sql: { <T>(strings: TemplateStringsArray, ...values: unknown[]): Promise<T[]> }, me: string, them: string) {
  const rows = await sql<{ ok: number }>`
    select 1 as ok
    from wallet_friends a
    join wallet_friends b on b.owner = a.friend and b.friend = a.owner
    where a.owner = ${me} and a.friend = ${them}
    limit 1
  `;
  return Boolean(rows[0]);
}

export const listChats = createServerFn({ method: "POST" })
  .validator((input: { address?: string }) => {
    const address = String(input?.address ?? "").trim();
    if (!ADDR.test(address)) throw new Error("Connect a wallet first.");
    return { address };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    const rows = await sql<{ address: string; name: string; x_handle: string; pfp: string; last_body: string | null; last_at: unknown }>`
      select f.friend as address,
        coalesce(p.name, '') as name,
        coalesce(p.x_handle, '') as x_handle,
        coalesce(p.pfp, '') as pfp,
        lm.body as last_body,
        lm.created_at as last_at
      from wallet_friends f
      join wallet_friends back on back.owner = f.friend and back.friend = f.owner
      left join wallet_profiles p on p.address = f.friend
      left join lateral (
        select body, created_at
        from wallet_messages m
        where (m.sender = ${data.address} and m.recipient = f.friend)
           or (m.sender = f.friend and m.recipient = ${data.address})
        order by created_at desc
        limit 1
      ) lm on true
      where f.owner = ${data.address}
      order by lm.created_at desc nulls last, f.created_at desc
    `;
    const threads: ChatThread[] = rows.map((row) => ({
      address: row.address,
      name: row.name || "",
      xHandle: row.x_handle || "",
      pfp: row.pfp || "",
      lastBody: row.last_body || "",
      lastAt: stamp(row.last_at),
    }));
    return { threads };
  });

export const listMessages = createServerFn({ method: "POST" })
  .validator((input: { address?: string; friend?: string }) => {
    const address = String(input?.address ?? "").trim();
    const friend = String(input?.friend ?? "").trim();
    if (!ADDR.test(address) || !ADDR.test(friend)) throw new Error("That chat is not open.");
    return { address, friend };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (!(await mutual(sql, data.address, data.friend))) throw new Error("You can message once you both save each other.");
    const rows = await sql<{ id: string; sender: string; body: string; created_at: unknown }>`
      select id, sender, body, created_at
      from (
        select id, sender, body, created_at
        from wallet_messages
        where (sender = ${data.address} and recipient = ${data.friend})
           or (sender = ${data.friend} and recipient = ${data.address})
        order by created_at desc
        limit 200
      ) recent
      order by created_at asc
    `;
    const messages: ChatMessage[] = rows.map((row) => ({
      id: row.id,
      sender: row.sender,
      body: row.body,
      at: stamp(row.created_at),
    }));
    return { messages };
  });

export const sendMessage = createServerFn({ method: "POST" })
  .validator((input: { address?: string; friend?: string; body?: string }) => {
    const address = String(input?.address ?? "").trim();
    const friend = String(input?.friend ?? "").trim();
    if (!ADDR.test(address) || !ADDR.test(friend)) throw new Error("Connect a wallet first.");
    if (address === friend) throw new Error("That is your own wallet.");
    return { address, friend, body: cleanBody(String(input?.body ?? "")) };
  })
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db");
    const sql = await getSql();
    if (!(await mutual(sql, data.address, data.friend))) throw new Error("You can message once you both save each other.");
    const id = crypto.randomUUID();
    const rows = await sql<{ created_at: unknown }>`
      insert into wallet_messages (id, sender, recipient, body)
      values (${id}, ${data.address}, ${data.friend}, ${data.body})
      returning created_at
    `;
    const message: ChatMessage = { id, sender: data.address, body: data.body, at: stamp(rows[0]?.created_at) || new Date().toISOString() };
    return { message };
  });
