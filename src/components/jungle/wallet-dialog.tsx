import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { beginXamanConnect, disconnectXaman, getDeskConfig, pollXamanConnect } from "@/lib/jungle/desk";
import { DESK_MESSAGES, publicError } from "@/lib/jungle/messages";
import type { WalletProviderId, XamanPrompt } from "@/lib/jungle/types";
import { sanitizeHttpUrl } from "@/lib/jungle/urls";
import {
  connectCrossmark,
  connectGemWallet,
  connectJoey,
  qrDataUrl,
} from "@/lib/jungle/wallet-client";
import { useWalletDialog, useWalletStore } from "@/lib/jungle/wallet-store";

const WALLETS: { id: WalletProviderId | "wc" | "katz"; label: string; note: string }[] = [
  { id: "xaman", label: "Xaman", note: "QR sign-in. The user token stays in an encrypted cookie." },
  { id: "wc", label: "WalletConnect", note: "Any WC wallet. The session stays in memory." },
  { id: "joey", label: "Joey", note: "QR or extension." },
  { id: "katz", label: "Katz", note: "Scan the QR code with Katz Wallet." },
  { id: "gemwallet", label: "GemWallet", note: "Browser extension." },
  { id: "crossmark", label: "Crossmark", note: "Browser extension." },
];

async function waitForXaman(uuid: string) {
  const started = Date.now();
  for (;;) {
    const result = await pollXamanConnect({ data: { uuid } });
    if (result.status !== "pending") return result;
    if (Date.now() - started > 3 * 60 * 1000) throw new Error(DESK_MESSAGES.rejected);
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
}

export function WalletDialog() {
  const open = useWalletDialog((state) => state.open);
  const setOpen = useWalletDialog((state) => state.setOpen);
  const setSession = useWalletStore((state) => state.setSession);
  const clear = useWalletStore((state) => state.clear);
  const address = useWalletStore((state) => state.address);
  const config = useQuery({ queryKey: ["desk-config"], queryFn: () => getDeskConfig() });
  const [busy, setBusy] = useState<WalletProviderId | "wc" | "katz" | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [xaman, setXaman] = useState<XamanPrompt | null>(null);
  const [joeyQr, setJoeyQr] = useState<string | null>(null);

  async function connect(id: WalletProviderId | "wc" | "katz") {
    setBusy(id);
    setMessage(null);
    setXaman(null);
    setJoeyQr(null);
    try {
      if (id === "xaman") {
        if (!config.data?.xamanConfigured) throw new Error(DESK_MESSAGES.unconfigured);
        const prompt = await beginXamanConnect({});
        setXaman(prompt);
        if (!prompt.uuid) throw new Error(DESK_MESSAGES.generic);
        const result = await waitForXaman(prompt.uuid);
        if (result.status !== "signed" || !result.address) throw new Error(DESK_MESSAGES.rejected);
        setSession("xaman", result.address);
        setOpen(false);
        return;
      }
      if (id === "joey" || id === "wc" || id === "katz") {
        const projectId = config.data?.walletConnectProjectId;
        if (!projectId) throw new Error(DESK_MESSAGES.unconfigured);
        const { uri, done } = await connectJoey(projectId);
        setJoeyQr(await qrDataUrl(uri));
        setSession("joey", await done);
        setOpen(false);
        return;
      }
      const next = id === "gemwallet" ? await connectGemWallet() : await connectCrossmark();
      setSession(id, next);
      setOpen(false);
    } catch (error) {
      setMessage(publicError(error));
    } finally {
      setBusy(null);
    }
  }

  const xamanLink = sanitizeHttpUrl(xaman?.nextUrl ?? "");

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-navy/80" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[min(100%-2rem,28rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto border border-line bg-paper p-5">
          <Dialog.Title className="text-2xl font-semibold">Connect</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm leading-relaxed text-mist">
            Xaman, Joey, Katz, and WalletConnect sign on XRPL mainnet. This desk never sees your secret.
          </Dialog.Description>
          {address ? (
            <p className="mt-4 text-sm text-fg">
              Signed in as <span className="text-brass">{address}</span>
            </p>
          ) : null}
          <ul className="mt-4 grid gap-2">
            {WALLETS.map((wallet) => {
              const unavailable =
                (wallet.id === "xaman" && config.data && !config.data.xamanConfigured) ||
                ((wallet.id === "joey" || wallet.id === "wc" || wallet.id === "katz") &&
                  config.data &&
                  !config.data.walletConnectProjectId);
              return (
                <li key={wallet.id}>
                  <button
                    type="button"
                    disabled={busy != null || unavailable}
                    onClick={() => void connect(wallet.id)}
                    className="flex min-h-11 w-full items-center justify-between gap-3 border border-line bg-canvas px-3 py-2 text-left hover:border-azure disabled:opacity-50"
                  >
                    <span>
                      <span className="block text-sm font-medium">{wallet.label}</span>
                      <span className="block text-sm text-muted">{wallet.note}</span>
                    </span>
                    <span className="text-sm text-brass">
                      {unavailable ? "Unavailable" : busy === wallet.id ? "Waiting" : "Use"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {xaman?.qrPng ? (
            <div className="mt-4 flex flex-col items-center gap-2">
              <img src={xaman.qrPng} alt="Xaman sign-in code" className="size-44 rounded-desk bg-fg" />
              {xamanLink ? (
                <a href={xamanLink} target="_blank" rel="noopener noreferrer" className="text-sm text-brass">
                  Open in Xaman
                </a>
              ) : null}
            </div>
          ) : null}
          {joeyQr ? (
            <div className="mt-4 flex justify-center">
              <img src={joeyQr} alt="Joey WalletConnect code" className="size-44 rounded-desk" />
            </div>
          ) : null}
          {message ? <p className="mt-3 text-sm text-clay">{message}</p> : null}
          <div className="mt-4 flex justify-between gap-2">
            {address ? (
              <Button
                variant="ghost"
                onClick={() => {
                  clear();
                  void disconnectXaman({});
                  setOpen(false);
                }}
              >
                Disconnect
              </Button>
            ) : (
              <span />
            )}
            <Dialog.Close className="inline-flex min-h-11 items-center justify-center rounded-desk border border-border bg-surface px-4 text-sm font-medium text-fg">
              Close
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
