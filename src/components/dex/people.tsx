import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { shortAddr } from "@/lib/format";
import { loadHeld, loadHeldArt, proposeDeskSwap, type NftItem } from "@/lib/nfts";
import { dropFriend, getWalletProfile, listFriends, saveFriend, saveWalletProfile, type WalletProfile } from "@/lib/people";
import { NftThumb, queueNftTab } from "@/components/dex/nfts";
import { WalletAssetList } from "@/components/dex/wallet-assets";

export type AccountTab = "wallet" | "profile" | "friends";

export function xHref(handle: string) {
  return /^[A-Za-z0-9_]{1,15}$/.test(handle) ? `https://x.com/${handle}` : "";
}

export function Face({ src, name, className }: { src: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const ok = /^https:\/\/\S+$/.test(src) || /^data:image\/jpeg;base64,/i.test(src);
  const letter = (name || "?").slice(0, 1).toUpperCase();
  if (!ok || failed) {
    return <span className={cn("grid place-items-center border border-line bg-ice text-xs font-semibold text-azure", className)}>{letter}</span>;
  }
  return <img src={src} alt="" className={cn("border border-line object-cover", className)} referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
}

export function useWalletProfile(address: string) {
  const [profile, setProfile] = useState<WalletProfile | null>(null);
  useEffect(() => {
    if (!address) {
      setProfile(null);
      return;
    }
    let on = true;
    const pull = () => {
      void getWalletProfile({ data: { address } })
        .then((res) => {
          if (on) setProfile(res.profile);
        })
        .catch(() => undefined);
    };
    pull();
    window.addEventListener("jungle-profile", pull);
    return () => {
      on = false;
      window.removeEventListener("jungle-profile", pull);
    };
  }, [address]);
  return profile;
}

export async function offerProfile(address: string) {
  try {
    const res = await getWalletProfile({ data: { address } });
    if (!res.profile) window.dispatchEvent(new CustomEvent("jungle-account", { detail: "profile" }));
  } catch {
    /* They can set a profile from the wallet menu later. */
  }
}

export function ProfileForm({ address, onClose }: { address: string; onClose?: () => void }) {
  const saved = useWalletProfile(address);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [pfp, setPfp] = useState("");
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setName(saved?.name ?? "");
    setHandle(saved?.xHandle ?? "");
    setPfp(saved?.pfp ?? "");
  }, [saved]);

  async function onFile(list: FileList | null) {
    const picked = list?.[0];
    if (!picked) return;
    try {
      setPfp(await photoToJpeg(picked));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not use that photo.");
    }
  }

  async function save() {
    setBusy(true);
    try {
      await saveWalletProfile({ data: { address, name, xHandle: handle, pfp } });
      window.dispatchEvent(new Event("jungle-profile"));
      toast.success("Profile saved. Friends can find it from this wallet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The profile was not saved.");
    } finally {
      setBusy(false);
    }
  }

  const link = xHref(handle.replace(/^@/, ""));
  return (
    <div>
      <p className="text-xs font-semibold tracking-brand text-azure">PROFILE</p>
      <h2 className="mt-1 text-lg font-semibold">Your name on this wallet</h2>
      <p className="mt-1 text-sm text-mist">The photo, name, and X link are public for this address. They do not move funds.</p>
      <div className="mt-4 flex items-center gap-3">
        <Face src={pfp} name={name} className="size-16" />
        <div className="grid gap-2">
          <button type="button" className="h-9 border border-line px-3 text-sm font-semibold" onClick={() => file.current?.click()}>
            Upload photo
          </button>
          {pfp ? (
            <button type="button" className="text-left text-xs text-mist" onClick={() => setPfp("")}>
              Remove photo
            </button>
          ) : null}
          <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void onFile(e.target.files)} />
        </div>
      </div>
      <label className="mt-4 block text-2xs font-semibold tracking-brand text-faint">
        NAME
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={32} placeholder="Name" className="mt-1 h-11 w-full border border-line bg-canvas px-3 text-sm font-medium tracking-normal outline-none" />
      </label>
      <label className="mt-3 block text-2xs font-semibold tracking-brand text-faint">
        X
        <input value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={40} placeholder="@handle" className="mt-1 h-11 w-full border border-line bg-canvas px-3 text-sm font-medium tracking-normal outline-none" />
      </label>
      {link ? (
        <a href={link} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm font-semibold text-azure">
          {link}
        </a>
      ) : null}
      <Button className="mt-4 w-full" disabled={busy} onClick={() => void save()}>
        {busy ? "Saving…" : saved ? "Update profile" : "Save profile"}
      </Button>
      <div className="mt-6 border-t border-line pt-4">
        <p className="text-xs font-semibold tracking-brand text-azure">HOLDINGS</p>
        <p className="mt-1 text-sm text-mist">Tokens and NFTs in this wallet.</p>
        <div className="mt-3">
          <WalletAssetList onNavigate={onClose} />
        </div>
        <HeldNfts address={address} />
      </div>
    </div>
  );
}

export function FriendsPanel({ address, onClose }: { address: string; onClose: () => void }) {
  const [friends, setFriends] = useState<WalletProfile[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<WalletProfile | null>(null);

  function pull() {
    void listFriends({ data: { address } })
      .then((res) => setFriends(res.friends))
      .catch((error) => toast.error(error instanceof Error ? error.message : "Could not load friends."));
  }
  useEffect(() => {
    pull();
  }, [address]);

  async function add() {
    const text = draft.trim();
    if (!text) return;
    setBusy(true);
    try {
      const res = await saveFriend({ data: { address, friend: text } });
      setFriends((cur) => [res.friend, ...cur.filter((row) => row.address !== res.friend.address)]);
      setDraft("");
      toast.success(res.friend.name ? `Saved ${res.friend.name}.` : "Saved that wallet.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "That friend was not saved.");
    } finally {
      setBusy(false);
    }
  }

  async function remove(friend: string) {
    try {
      await dropFriend({ data: { address, friend } });
      setFriends((cur) => cur.filter((row) => row.address !== friend));
      if (open?.address === friend) setOpen(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove that friend.");
    }
  }

  if (open) return <FriendNfts me={address} friend={open} onBack={() => setOpen(null)} onClose={onClose} />;

  return (
    <div>
      <p className="text-xs font-semibold tracking-brand text-azure">FRIENDS</p>
      <h2 className="mt-1 text-lg font-semibold">Saved profiles</h2>
      <p className="mt-1 text-sm text-mist">Save a wallet, or an X handle if they already set a profile. Open one to see the NFTs in that wallet and propose a trade.</p>
      <div className="mt-3 flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add();
          }}
          placeholder="r-address or @handle"
          className="h-11 min-w-0 flex-1 border border-line bg-canvas px-3 text-sm outline-none"
        />
        <Button disabled={busy} onClick={() => void add()}>
          Save
        </Button>
      </div>
      <ul className="mt-3">
        {friends.length === 0 ? <li className="py-3 text-sm text-mist">No friends saved yet.</li> : null}
        {friends.map((friend) => {
          const link = xHref(friend.xHandle);
          return (
            <li key={friend.address} className="flex items-center gap-2 border-t border-line py-2">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen(friend)}>
                <Face src={friend.pfp} name={friend.name || friend.address} className="size-10 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{friend.name || shortAddr(friend.address)}</span>
                  <span className="num block truncate text-xs text-mist">{friend.name ? shortAddr(friend.address) : "No profile yet"}</span>
                </span>
              </button>
              {link ? (
                <a href={link} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-azure">
                  @{friend.xHandle}
                </a>
              ) : null}
              <button type="button" className="shrink-0 text-xs text-faint" onClick={() => void remove(friend.address)}>
                Remove
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FriendNfts({ me, friend, onBack, onClose }: { me: string; friend: WalletProfile; onBack: () => void; onClose: () => void }) {
  const navigate = useNavigate();
  const [theirs, setTheirs] = useState<NftItem[]>([]);
  const [mine, setMine] = useState<NftItem[]>([]);
  const [theirMore, setTheirMore] = useState("");
  const [myMore, setMyMore] = useState("");
  const [loading, setLoading] = useState(true);
  const [want, setWant] = useState<string[]>([]);
  const [give, setGive] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const gen = useRef(0);

  useEffect(() => {
    const id = ++gen.current;
    setLoading(true);
    setWant([]);
    setGive([]);
    void Promise.all([readPage(friend.address, ""), readPage(me, "")])
      .then(async ([theirPage, myPage]) => {
        if (gen.current !== id) return;
        setTheirs(theirPage.items);
        setMine(myPage.items);
        setTheirMore(theirPage.marker);
        setMyMore(myPage.marker);
        setLoading(false);
        await Promise.all([paint(theirPage.items, id, gen, setTheirs), paint(myPage.items, id, gen, setMine)]);
      })
      .catch((error) => {
        if (gen.current !== id) return;
        setLoading(false);
        toast.error(error instanceof Error ? error.message : "Could not read the NFTs in this wallet.");
      });
  }, [friend.address, me]);

  async function more(side: "theirs" | "mine") {
    const account = side === "theirs" ? friend.address : me;
    const marker = side === "theirs" ? theirMore : myMore;
    if (!marker) return;
    const id = gen.current;
    try {
      const page = await readPage(account, marker);
      if (gen.current !== id) return;
      const set = side === "theirs" ? setTheirs : setMine;
      set((cur) => [...cur, ...page.items]);
      (side === "theirs" ? setTheirMore : setMyMore)(page.marker);
      await paint(page.items, id, gen, set);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load more NFTs.");
    }
  }

  function pick(id: string, side: "want" | "give") {
    const ids = side === "want" ? want : give;
    const other = side === "want" ? give : want;
    const set = side === "want" ? setWant : setGive;
    if (ids.includes(id)) {
      set(ids.filter((row) => row !== id));
      return;
    }
    if (ids.length + other.length >= 4) {
      toast.error("One swap can move at most 4 NFTs.");
      return;
    }
    set([...ids, id]);
  }

  async function propose() {
    if (!give.length || !want.length) {
      toast.error("Pick at least one NFT you give and one you want.");
      return;
    }
    setBusy(true);
    try {
      await proposeDeskSwap({ data: { account: me, taker: friend.address, giveIds: give, wantIds: want, giveXrp: "", wantXrp: "" } });
      toast.success("Proposed. It is in Peer to peer. Nothing is signed until you both agree.");
      queueNftTab();
      window.dispatchEvent(new Event("jungle-swap"));
      onClose();
      void navigate({ to: "/nfts" });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The trade was not proposed. Nothing was signed.");
    } finally {
      setBusy(false);
    }
  }

  const link = xHref(friend.xHandle);
  return (
    <div>
      <button type="button" className="text-sm font-semibold text-azure" onClick={onBack}>
        All friends
      </button>
      <div className="mt-3 flex items-center gap-3">
        <Face src={friend.pfp} name={friend.name || friend.address} className="size-12 shrink-0" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{friend.name || shortAddr(friend.address)}</p>
          <p className="num truncate text-xs text-mist">{friend.address}</p>
          {link ? (
            <a href={link} target="_blank" rel="noreferrer" className="text-xs font-semibold text-azure">
              @{friend.xHandle}
            </a>
          ) : null}
        </div>
      </div>
      <p className="mt-3 text-xs text-mist">Pick NFTs in their wallet and NFTs in yours. Each side gives at least one. At most 4 move. The proposal lands in Peer to peer. Nothing is signed yet.</p>
      <NftPick title="Their wallet" items={theirs} chosen={want} loading={loading} more={theirMore} onPick={(id) => pick(id, "want")} onMore={() => void more("theirs")} />
      <NftPick title="You give" items={mine} chosen={give} loading={loading} more={myMore} onPick={(id) => pick(id, "give")} onMore={() => void more("mine")} />
      <Button className="mt-3 w-full" disabled={busy || !give.length || !want.length} onClick={() => void propose()}>
        {busy ? "Proposing…" : `Propose trade · give ${give.length}, want ${want.length}`}
      </Button>
    </div>
  );
}

function HeldNfts({ address }: { address: string }) {
  const [items, setItems] = useState<NftItem[]>([]);
  const [marker, setMarker] = useState("");
  const [loading, setLoading] = useState(true);
  const gen = useRef(0);

  useEffect(() => {
    const id = ++gen.current;
    setLoading(true);
    setItems([]);
    setMarker("");
    void readPage(address, "")
      .then(async (page) => {
        if (gen.current !== id) return;
        setItems(page.items);
        setMarker(page.marker);
        setLoading(false);
        await paint(page.items, id, gen, setItems);
      })
      .catch((error) => {
        if (gen.current !== id) return;
        setLoading(false);
        toast.error(error instanceof Error ? error.message : "Could not read the NFTs in this wallet.");
      });
  }, [address]);

  async function more() {
    if (!marker) return;
    const id = gen.current;
    try {
      const page = await readPage(address, marker);
      if (gen.current !== id) return;
      setItems((cur) => [...cur, ...page.items]);
      setMarker(page.marker);
      await paint(page.items, id, gen, setItems);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load more NFTs.");
    }
  }

  return (
    <div className="mt-5 border-t border-line pt-4">
      <p className="text-2xs font-semibold tracking-brand text-faint">NFTS{loading ? "" : ` · ${items.length}${marker ? "+" : ""}`}</p>
      {loading && !items.length ? <p className="mt-2 text-sm text-mist">Reading NFTs…</p> : null}
      {!loading && !items.length ? <p className="mt-2 text-sm text-mist">No NFTs in this wallet.</p> : null}
      <div className="mt-2 grid grid-cols-3 gap-2">
        {items.map((nft) => {
          const label = nft.name || nft.collectionName || (nft.serial ? `#${nft.serial}` : nft.id.slice(-4));
          return (
            <div key={nft.id} className="overflow-hidden border border-line">
              <span className="block aspect-square bg-ice">
                <NftThumb image={nft.image} fallback={nft.serial ? String(nft.serial) : "NFT"} className="size-full text-xs" />
              </span>
              <span className="block truncate px-1 py-1 text-2xs">{label}</span>
            </div>
          );
        })}
      </div>
      {marker ? (
        <button type="button" className="mt-2 text-sm font-semibold text-azure" onClick={() => void more()}>
          More NFTs
        </button>
      ) : null}
    </div>
  );
}

function NftPick({
  title,
  items,
  chosen,
  loading,
  more,
  onPick,
  onMore,
}: {
  title: string;
  items: NftItem[];
  chosen: string[];
  loading: boolean;
  more: string;
  onPick: (id: string) => void;
  onMore: () => void;
}) {
  return (
    <div className="mt-3">
      <p className="text-2xs font-semibold tracking-brand text-faint">
        {title.toUpperCase()} · {chosen.length} selected
      </p>
      {loading && !items.length ? <p className="mt-2 text-sm text-mist">Reading NFTs…</p> : null}
      {!loading && !items.length ? <p className="mt-2 text-sm text-mist">No NFTs in this wallet.</p> : null}
      <div className="mt-2 grid grid-cols-3 gap-2">
        {items.map((nft) => {
          const on = chosen.includes(nft.id);
          const label = nft.name || nft.collectionName || (nft.serial ? `#${nft.serial}` : nft.id.slice(-4));
          return (
            <button key={nft.id} type="button" onClick={() => onPick(nft.id)} className={cn("overflow-hidden border text-left", on ? "border-azure" : "border-line")}>
              <span className="block aspect-square bg-ice">
                <NftThumb image={nft.image} fallback={nft.serial ? String(nft.serial) : "NFT"} className="size-full text-xs" />
              </span>
              <span className="block truncate px-1 py-1 text-2xs">{label}</span>
            </button>
          );
        })}
      </div>
      {more ? (
        <button type="button" className="mt-2 text-sm font-semibold text-azure" onClick={onMore}>
          More NFTs
        </button>
      ) : null}
    </div>
  );
}

async function readPage(account: string, marker: string) {
  const res = await loadHeld({ data: { account, picker: true, marker } });
  return { items: res.items, marker: res.marker };
}

async function paint(items: NftItem[], token: number, live: { current: number }, setItems: (fn: (cur: NftItem[]) => NftItem[]) => void) {
  const ids = items.filter((nft) => !nft.image).map((nft) => nft.id);
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 24) chunks.push(ids.slice(i, i + 24));
  let cursor = 0;
  async function worker() {
    while (cursor < chunks.length) {
      const chunk = chunks[cursor];
      cursor += 1;
      if (!chunk || live.current !== token) return;
      try {
        const quick = await loadHeldArt({ data: { ids: chunk, quick: true } });
        if (live.current !== token) return;
        merge(setItems, quick.art);
        const missing = chunk.filter((id) => !quick.art.some((row) => row.id === id && row.image));
        if (!missing.length) continue;
        const slow = await loadHeldArt({ data: { ids: missing, quick: false } });
        if (live.current !== token) return;
        merge(setItems, slow.art);
      } catch {
        /* The tile keeps the serial if the image does not arrive. */
      }
    }
  }
  await Promise.all([worker(), worker()]);
}

function merge(setItems: (fn: (cur: NftItem[]) => NftItem[]) => void, art: { id: string; name: string; image: string; collection: string }[]) {
  if (!art.length) return;
  setItems((cur) =>
    cur.map((nft) => {
      const row = art.find((item) => item.id === nft.id);
      if (!row) return nft;
      return { ...nft, name: row.name || nft.name, image: row.image || nft.image, collectionName: nft.collectionName || row.collection || undefined };
    }),
  );
}

async function photoToJpeg(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("That file is not an image.");
  const bmp = await createImageBitmap(file);
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  const scale = Math.max(size / bmp.width, size / bmp.height);
  ctx.drawImage(bmp, (size - bmp.width * scale) / 2, (size - bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
  bmp.close?.();
  const url = canvas.toDataURL("image/jpeg", 0.72);
  if (url.length > 60000) throw new Error("That photo is still too large. Try another.");
  return url;
}
