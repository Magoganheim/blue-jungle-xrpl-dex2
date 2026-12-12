import { Link } from "@tanstack/react-router";
import { MessageCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/dex/bits";
import { cn } from "@/lib/cn";
import { useDesk } from "@/lib/desk";
import { POSTS, TRADERS, type Post } from "@/lib/market";

export function postsFor(filter?: { symbol?: string; handle?: string; kind?: Post["kind"] | "all" }) {
  return POSTS.filter((p) => {
    if (filter?.symbol && p.symbol !== filter.symbol) return false;
    if (filter?.handle && p.handle !== filter.handle) return false;
    if (filter?.kind && filter.kind !== "all" && p.kind !== filter.kind) return false;
    return true;
  });
}

export function FeedList({ posts, empty }: { posts: Post[]; empty: string }) {
  if (!posts.length) return <p className="px-1 py-8 text-sm text-mist">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {posts.map((p) => (
        <li key={p.id}>
          <FeedItem post={p} />
        </li>
      ))}
    </ul>
  );
}

function FeedItem({ post }: { post: Post }) {
  const trader = TRADERS.find((t) => t.handle === post.handle);
  const liked = useDesk((s) => s.likes.includes(post.id));
  const toggleLike = useDesk((s) => s.toggleLike);
  const allReplies = useDesk((s) => s.replies);
  const replies = useMemo(() => allReplies.filter((r) => r.postId === post.id), [allReplies, post.id]);
  const addReply = useDesk((s) => s.addReply);
  const wallet = useDesk((s) => s.wallet);
  const setSignIn = useDesk((s) => s.setSignIn);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");

  return (
    <article className="py-4">
      <div className="flex gap-3">
        <Link to="/u/$handle" params={{ handle: post.handle }} aria-label={trader?.name ?? post.handle}>
          <Avatar handle={post.handle} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Link to="/u/$handle" params={{ handle: post.handle }} className="font-semibold hover:text-azure">
              {trader?.name ?? post.handle}
            </Link>
            <span className="text-sm text-mist">@{post.handle}</span>
            <span className="text-sm text-faint">{post.ago}</span>
          </div>
          {post.symbol && post.side && (
            <p className="mt-1 text-sm">
              <span className={post.side === "buy" ? "font-semibold text-azure" : "font-semibold text-down"}>
                {post.side === "buy" ? "Bought" : "Sold"}
              </span>{" "}
              <Link to="/token/$symbol" params={{ symbol: post.symbol }} className="font-semibold hover:text-azure">
                {post.symbol}
              </Link>
            </p>
          )}
          <p className="mt-1 text-sm leading-relaxed">{post.text}</p>
          <div className="mt-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1 rounded-full px-2 text-sm text-mist hover:bg-ice hover:text-ink"
            >
              <MessageCircle className="size-4" />
              <span className="num">{post.comments + replies.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={liked}
              onClick={() => toggleLike(post.id)}
              className={cn(
                "inline-flex h-9 items-center gap-1 rounded-full px-2 text-sm text-mist hover:bg-ice hover:text-ink",
                liked && "text-azure",
              )}
            >
              <span aria-hidden="true">{liked ? "▲" : "△"}</span>
              <span className="num">{post.likes + (liked ? 1 : 0)}</span>
            </button>
          </div>
          {open && (
            <div className="mt-2 rounded-2xl bg-canvas p-3">
              {replies.length === 0 && <p className="text-xs text-mist">No replies yet.</p>}
              <ul className="space-y-2">
                {replies.map((r) => (
                  <li key={r.id} className="text-sm">
                    <span className="font-semibold">You</span> <span className="text-mist">{r.text}</span>
                  </li>
                ))}
              </ul>
              {wallet ? (
                <form
                  className="mt-2 flex gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    addReply(post.id, text);
                    setText("");
                  }}
                >
                  <input
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    placeholder="Reply"
                    maxLength={280}
                    className="h-11 min-w-0 flex-1 rounded-full border border-line bg-paper px-3 text-base outline-none focus:border-azure"
                  />
                  <Button type="submit" size="sm" disabled={!text.trim()}>
                    Reply
                  </Button>
                </form>
              ) : (
                <button type="button" onClick={() => setSignIn(true)} className="mt-2 text-sm font-semibold text-azure">
                  Sign in to reply
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
