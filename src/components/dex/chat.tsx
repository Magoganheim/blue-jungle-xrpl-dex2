import { MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/dex/bits";
import { Face } from "@/components/dex/people";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { listChats, listMessages, sendMessage, type ChatMessage, type ChatThread } from "@/lib/chat";
import { useDesk } from "@/lib/desk";
import { shortAddr } from "@/lib/format";

const SEEN_KEY = "jungle-chat-seen";

function readSeen() {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) || "{}") as Record<string, string>;
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function markSeen(address: string, at: string) {
  const seen = readSeen();
  if (!at || (seen[address] && seen[address] >= at)) return;
  seen[address] = at;
  localStorage.setItem(SEEN_KEY, JSON.stringify(seen));
  window.dispatchEvent(new Event("jungle-chat-read"));
}

export function unreadCount(threads: ChatThread[]) {
  const seen = readSeen();
  return threads.filter((thread) => thread.lastAt && (!seen[thread.address] || seen[thread.address] < thread.lastAt)).length;
}

export function openChat() {
  window.dispatchEvent(new Event("jungle-chat"));
}

export function useChatUnread(address: string) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!address) {
      setCount(0);
      return;
    }
    let on = true;
    const pull = () => {
      void listChats({ data: { address } })
        .then((res) => {
          if (on) setCount(unreadCount(res.threads));
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 15000);
    window.addEventListener("jungle-chat-read", pull);
    return () => {
      on = false;
      window.clearInterval(timer);
      window.removeEventListener("jungle-chat-read", pull);
    };
  }, [address]);
  return count;
}

export function ChatSheet() {
  const linked = useDesk((s) => s.linked);
  const setSignIn = useDesk((s) => s.setSignIn);
  const [open, setOpen] = useState(false);
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [active, setActive] = useState<ChatThread | null>(null);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("jungle-chat", on);
    return () => window.removeEventListener("jungle-chat", on);
  }, []);
  useEffect(() => {
    if (!open || !linked) return;
    let on = true;
    const pull = () => {
      void listChats({ data: { address: linked.address } })
        .then((res) => {
          if (!on) return;
          setThreads(res.threads);
          setActive((cur) => (cur ? res.threads.find((thread) => thread.address === cur.address) ?? cur : null));
        })
        .catch(() => undefined);
    };
    pull();
    const timer = window.setInterval(pull, 8000);
    return () => {
      on = false;
      window.clearInterval(timer);
    };
  }, [open, linked]);

  function close() {
    setOpen(false);
    setActive(null);
  }

  return (
    <Modal open={open} title="Chat" onClose={close} className="flex max-h-[88vh] max-w-lg flex-col">
      {!linked ? (
        <div>
          <p className="text-xs font-semibold tracking-brand text-azure">CHAT</p>
          <h2 className="mt-1 text-lg font-semibold">Connect to message</h2>
          <p className="mt-2 text-sm text-mist">Chat is only between wallets that have both saved each other as friends.</p>
          <Button className="mt-4 w-full" onClick={() => setSignIn(true)}>
            Connect
          </Button>
        </div>
      ) : active ? (
        <Thread me={linked.address} thread={active} onBack={() => setActive(null)} />
      ) : (
        <Inbox
          threads={threads}
          onOpen={(thread) => {
            if (thread.lastAt) markSeen(thread.address, thread.lastAt);
            setActive(thread);
          }}
        />
      )}
    </Modal>
  );
}

function Inbox({ threads, onOpen }: { threads: ChatThread[]; onOpen: (thread: ChatThread) => void }) {
  const seen = readSeen();
  return (
    <div>
      <p className="text-xs font-semibold tracking-brand text-azure">CHAT</p>
      <h2 className="mt-1 text-lg font-semibold">Friends</h2>
      <p className="mt-1 text-sm text-mist">You can message a wallet after you both save each other. One-way friends stay quiet.</p>
      <ul className="mt-3">
        {threads.length === 0 ? <li className="py-3 text-sm text-mist">No mutual friends yet.</li> : null}
        {threads.map((thread) => {
          const unread = Boolean(thread.lastAt && (!seen[thread.address] || seen[thread.address] < thread.lastAt));
          return (
            <li key={thread.address} className="border-t border-line">
              <button type="button" className="flex w-full items-center gap-2 py-2 text-left" onClick={() => onOpen(thread)}>
                <Face src={thread.pfp} name={thread.name || thread.address} className="size-10 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-semibold">{thread.name || shortAddr(thread.address)}</span>
                    {unread ? <span className="size-2 shrink-0 bg-azure" /> : null}
                  </span>
                  <span className="block truncate text-xs text-mist">{thread.lastBody || "No messages yet"}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Thread({ me, thread, onBack }: { me: string; thread: ChatThread; onBack: () => void }) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let on = true;
    const pull = () => {
      void listMessages({ data: { address: me, friend: thread.address } })
        .then((res) => {
          if (!on) return;
          setMessages(res.messages);
          const last = res.messages[res.messages.length - 1];
          if (last) markSeen(thread.address, last.at);
        })
        .catch((error) => {
          if (on) toast.error(error instanceof Error ? error.message : "Could not open this chat.");
        });
    };
    pull();
    const timer = window.setInterval(pull, 4000);
    return () => {
      on = false;
      window.clearInterval(timer);
    };
  }, [me, thread.address]);

  useEffect(() => {
    const node = scroller.current;
    if (!node || !stick.current) return;
    node.scrollTop = node.scrollHeight;
  }, [messages]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    try {
      const res = await sendMessage({ data: { address: me, friend: thread.address, body } });
      setMessages((cur) => (cur.some((row) => row.id === res.message.id) ? cur : [...cur, res.message]));
      setText("");
      stick.current = true;
      markSeen(thread.address, res.message.at);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The message was not sent.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <button type="button" className="text-left text-sm font-semibold text-azure" onClick={onBack}>
        All chats
      </button>
      <div className="mt-3 flex items-center gap-2">
        <Face src={thread.pfp} name={thread.name || thread.address} className="size-9 shrink-0" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{thread.name || shortAddr(thread.address)}</p>
          <p className="num truncate text-xs text-mist">{shortAddr(thread.address)}</p>
        </div>
      </div>
      <div
        ref={scroller}
        onScroll={(event) => {
          const node = event.currentTarget;
          stick.current = node.scrollHeight - node.scrollTop - node.clientHeight < 40;
        }}
        className="mt-3 max-h-80 min-h-48 flex-1 space-y-2 overflow-y-auto border border-line bg-canvas p-2"
      >
        {messages.length === 0 ? <p className="px-1 py-6 text-center text-sm text-mist">No messages yet.</p> : null}
        {messages.map((message) => {
          const mine = message.sender === me;
          return (
            <div key={message.id} className={cn("flex", mine ? "justify-end" : "justify-start")}>
              <div className={cn("max-w-[80%] px-2 py-1.5 text-sm", mine ? "bg-azure text-ink" : "border border-line bg-paper")}>
                <p className="whitespace-pre-wrap break-words">{message.body}</p>
                <p className={cn("mt-1 text-2xs", mine ? "text-navy" : "text-faint")}>{clock(message.at)}</p>
              </div>
            </div>
          );
        })}
      </div>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={500}
          placeholder="Message"
          className="h-11 min-w-0 flex-1 border border-line bg-canvas px-3 text-sm outline-none"
        />
        <Button disabled={busy || !text.trim()}>Send</Button>
      </form>
    </div>
  );
}

function clock(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

export function ChatMark({ count }: { count: number }) {
  return (
    <span className="relative">
      <MessageCircle className="size-5" />
      {count > 0 ? <span className="absolute -right-1 -top-1 size-2 bg-azure" /> : null}
    </span>
  );
}
