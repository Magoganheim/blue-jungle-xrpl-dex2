import { useEffect, useState } from "react";
import { toast } from "sonner";
import { openWcQr, readJoeySession, type WcKind } from "@/lib/joey-wc";
import { openXamanConnect, pollXamanConnect } from "@/lib/qr-connect";
import { connectCrossmark, connectGem, connectJoey, type WalletKind, type WalletSession } from "@/lib/wallets";
import { Button } from "@/components/ui/button";

const WALLETS: { id: WalletKind; name: string; note: string; href: string; desktopOnly?: boolean }[] = [
  { id: "xaman", name: "Xaman", note: "QR sign-in", href: "https://xaman.app" },
  { id: "wc", name: "WalletConnect", note: "Any WC wallet", href: "https://walletconnect.com" },
  { id: "joey", name: "Joey", note: "QR or extension", href: "https://joeywallet.xyz" },
  { id: "katz", name: "Katz", note: "QR sign-in", href: "https://katzwallet.com" },
  { id: "gem", name: "GemWallet", note: "Desktop extension", href: "https://gemwallet.app", desktopOnly: true },
  { id: "crossmark", name: "Crossmark", note: "Desktop extension", href: "https://crossmark.io", desktopOnly: true },
];

const WC_COPY: Record<WcKind, string> = {
  joey: "Scan the QR code with your Joey Wallet.",
  katz: "Scan the QR code with your Katz Wallet.",
  wc: "Scan the QR code in an app that uses WalletConnect.",
};

async function qrPng(text: string) {
  const QR = await import("qrcode");
  const toDataURL = QR.toDataURL ?? QR.default?.toDataURL;
  if (!toDataURL) throw new Error("QR encoder missing");
  return toDataURL(text, {
    margin: 1,
    width: 220,
    errorCorrectionLevel: "M",
    color: { dark: "#061018", light: "#ffffff" },
  });
}

function phoneSized() {
  return typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches;
}

export function ConnectPanel({
  onLinked,
}: {
  onLinked: (provider: WalletKind, address: string, session?: WalletSession) => void;
}) {
  const [pick, setPick] = useState<WalletKind | "">("");

  function choose(id: WalletKind) {
    const wallet = WALLETS.find((row) => row.id === id);
    if (wallet?.desktopOnly && phoneSized()) {
      toast.error("GemWallet and Crossmark are desktop extensions. On a phone, use Xaman, Joey, Katz, or WalletConnect.");
      return;
    }
    setPick(id);
  }

  if (pick === "xaman") return <XamanConnect onBack={() => setPick("")} onLinked={onLinked} />;
  if (pick === "joey" || pick === "katz" || pick === "wc") {
    return <WcConnect kind={pick} onBack={() => setPick("")} onLinked={onLinked} />;
  }
  if (pick === "gem" || pick === "crossmark") {
    return <ExtensionConnect id={pick} onBack={() => setPick("")} onLinked={onLinked} />;
  }

  return (
    <div className="mt-4">
      <div className="grid grid-cols-2 gap-2">
        {WALLETS.map((wallet) => (
          <button
            key={wallet.id}
            type="button"
            onClick={() => choose(wallet.id)}
            className={`flex h-[4.75rem] flex-col items-center justify-center gap-1 border border-line bg-paper px-2 text-center hover:border-azure ${wallet.desktopOnly ? "max-lg:opacity-40" : ""}`}
          >
            <span className="text-sm font-semibold">{wallet.name}</span>
            <span className="text-2xs text-mist">{wallet.note}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-faint lg:hidden">
        GemWallet and Crossmark are desktop extensions.
      </p>
      <p className="mt-2 text-center text-xs text-faint">
        {WALLETS.map((wallet, i) => (
          <span key={wallet.id}>
            {i > 0 ? " · " : ""}
            <a href={wallet.href} target="_blank" rel="noreferrer" className="hover:text-ink">
              {wallet.name}
            </a>
          </span>
        ))}
      </p>
    </div>
  );
}

function XamanConnect({
  onBack,
  onLinked,
}: {
  onBack: () => void;
  onLinked: (provider: WalletKind, address: string, session?: WalletSession) => void;
}) {
  const [image, setImage] = useState("");
  const [signUrl, setSignUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let on = true;
    let timer = 0;
    let wake: (() => void) | null = null;
    async function start() {
      const session = await openXamanConnect({ data: {} });
      if (!on) return;
      const url = `https://xumm.app/sign/${session.uuid}`;
      setSignUrl(url);
      const png = await qrPng(url);
      if (on) setImage(png);
      const take = (row: { address: string; userToken: string; appId: string; rejected: boolean }) => {
        if (!on) return;
        if (row.address) {
          on = false;
          window.clearInterval(timer);
          onLinked("xaman", row.address, { userToken: row.userToken, appId: row.appId });
          return;
        }
        if (row.rejected && on) setError("Xaman declined the sign-in.");
      };
      const fail = (error: unknown) => {
        if (!on) return;
        const message = error instanceof Error ? error.message : "";
        if (message) setError(message);
      };
      timer = window.setInterval(() => {
        void pollXamanConnect({ data: session }).then(take).catch(fail);
      }, 2000);
      wake = () => {
        if (document.visibilityState !== "visible") return;
        void pollXamanConnect({ data: session }).then(take).catch(fail);
      };
      document.addEventListener("visibilitychange", wake);
    }
    void start().catch((error: unknown) => {
      if (on) setError(error instanceof Error ? error.message : "Xaman sign-in did not open.");
    });
    return () => {
      on = false;
      window.clearInterval(timer);
      if (wake) document.removeEventListener("visibilitychange", wake);
    };
  }, [onLinked]);

  return (
    <div className="mt-4">
      <button type="button" onClick={onBack} className="text-xs text-mist hover:text-ink">
        Back
      </button>
      <h3 className="mt-2 text-center text-lg font-semibold">Blue Jungle Dex</h3>
      <img src="/blue-jungle.webp" alt="Blue Jungle Dex" className="mx-auto mt-3 h-28 w-28 rounded-sm object-cover object-top" />
      <p className="mt-2 text-center text-xs text-mist">Approve Blue Jungle Dex in Xaman. This does not move funds.</p>
      <div className="mx-auto mt-3 grid w-fit place-items-center bg-white p-3">
        {image ? (
          <img src={image} width={220} height={220} alt="Xaman connect QR code" />
        ) : (
          <div className="grid h-52 w-52 place-items-center text-sm text-mist">{error ? "QR unavailable" : "Preparing QR…"}</div>
        )}
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-mist">
        Scan the QR code with your Xaman Wallet or click on the link to proceed.{" "}
        <span className="text-ink">Warning, closing the window interrupts the connection process.</span>
      </p>
      {signUrl ? (
        <a href={signUrl} target="_blank" rel="noreferrer" className="mt-3 flex h-12 items-center justify-center bg-azure text-sm font-semibold text-ink">
          Open Xaman
        </a>
      ) : null}
      <a href="https://xaman.app" target="_blank" rel="noreferrer" className="mt-2 block text-center text-xs text-azure">
        Xaman App
      </a>
      {error ? <p className="mt-2 text-center text-xs text-down">{error}</p> : null}
    </div>
  );
}

function WcConnect({
  kind,
  onBack,
  onLinked,
}: {
  kind: WcKind;
  onBack: () => void;
  onLinked: (provider: WalletKind, address: string, session?: WalletSession) => void;
}) {
  const [image, setImage] = useState("");
  const [uri, setUri] = useState("");
  const [deeplink, setDeeplink] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const title = kind === "joey" ? "Joey" : kind === "katz" ? "Katz" : "WalletConnect";

  useEffect(() => {
    let on = true;
    const finish = (linked: { address: string; topic: string }) => {
      if (!on) return;
      on = false;
      onLinked(kind, linked.address, { topic: linked.topic });
    };
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      void readJoeySession().then((row) => {
        if (row) finish(row);
      });
    };
    document.addEventListener("visibilitychange", wake);
    void openWcQr(kind)
      .then(async (row) => {
        if (!on) return;
        if (row.uri) {
          setUri(row.uri);
          setDeeplink(row.deeplink);
          const png = await qrPng(row.uri);
          if (on) setImage(png);
        }
        finish(await row.done);
      })
      .catch((error: unknown) => {
        if (on) setError(error instanceof Error ? error.message : `${title} QR did not start.`);
      });
    return () => {
      on = false;
      document.removeEventListener("visibilitychange", wake);
    };
  }, [attempt, kind, onLinked, title]);

  async function useExtension() {
    setBusy(true);
    try {
      const address = await connectJoey();
      onLinked("joey", address);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Joey did not connect.");
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(uri);
      toast.success("Link copied.");
    } catch {
      toast.error("Could not copy the link.");
    }
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={onBack} className="text-xs text-mist hover:text-ink">
        Back
      </button>
      <h3 className="mt-2 text-center text-lg font-semibold">Connect with {title}</h3>
      <div className="mx-auto mt-3 grid w-fit place-items-center bg-white p-3">
        {image ? (
          <img src={image} width={220} height={220} alt={`${title} WalletConnect QR code`} />
        ) : (
          <div className="grid h-52 w-52 place-items-center px-4 text-center text-sm text-mist">
            {error ? "QR unavailable" : "Preparing QR…"}
          </div>
        )}
      </div>
      <p className="mt-3 text-center text-xs leading-relaxed text-mist">{WC_COPY[kind]}</p>
      <p className="mt-1 text-center text-xs leading-relaxed text-faint">
        Connecting does not move funds. Every later trade still needs your approval.
      </p>
      {deeplink ? (
        <a
          href={deeplink}
          target={deeplink.startsWith("https://") ? "_blank" : undefined}
          rel="noreferrer"
          className="mt-3 flex h-12 items-center justify-center bg-azure text-sm font-semibold text-ink"
        >
          Open {title}
        </a>
      ) : null}
      {kind === "wc" && uri ? (
        <Button className="mt-3 w-full" variant="outline" onClick={() => void copyLink()}>
          Copy link
        </Button>
      ) : null}
      {error ? <p className="mt-2 text-center text-xs text-down">{error}</p> : null}
      {error ? (
        <Button className="mt-3 w-full" variant="outline" onClick={() => { setError(""); setImage(""); setAttempt((n) => n + 1); }}>
          Retry
        </Button>
      ) : null}
      {kind === "joey" ? (
        <Button className="mt-3 w-full" variant="outline" disabled={busy} onClick={() => void useExtension()}>
          {busy ? "Waiting for the extension…" : "Use the Joey extension"}
        </Button>
      ) : null}
      {kind !== "wc" ? (
        <a
          href={kind === "joey" ? "https://joeywallet.xyz/" : "https://katzwallet.com"}
          target="_blank"
          rel="noreferrer"
          className="mt-2 block text-center text-xs text-azure"
        >
          Download {title}
        </a>
      ) : null}
    </div>
  );
}

function ExtensionConnect({
  id,
  onBack,
  onLinked,
}: {
  id: "gem" | "crossmark";
  onBack: () => void;
  onLinked: (provider: WalletKind, address: string, session?: WalletSession) => void;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = id === "gem" ? "GemWallet" : "Crossmark";
  const href = id === "gem" ? "https://gemwallet.app" : "https://crossmark.io";

  async function go() {
    setBusy(true);
    setError("");
    try {
      const address = id === "gem" ? await connectGem() : await connectCrossmark();
      onLinked(id, address);
    } catch (error) {
      setError(error instanceof Error ? error.message : `${name} did not connect.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4">
      <button type="button" onClick={onBack} className="text-xs text-mist hover:text-ink">
        Back
      </button>
      <h3 className="mt-2 text-center text-lg font-semibold">Connect with {name}</h3>
      <p className="mt-4 text-center text-sm leading-relaxed text-mist">
        Please ensure that the {name} extension window is closed at the time of connection.
      </p>
      <p className="mt-2 text-center text-sm leading-relaxed text-mist">
        If not, close the extension window and click the "Retry" button.
      </p>
      <Button className="mt-4 w-full" disabled={busy} onClick={() => void go()}>
        {busy ? "Waiting for the extension…" : error ? "Retry" : "Connect"}
      </Button>
      {error ? <p className="mt-2 text-center text-xs text-down">{error}</p> : null}
      <a href={href} target="_blank" rel="noreferrer" className="mt-3 block text-center text-xs text-azure">
        Download {name}
      </a>
    </div>
  );
}
