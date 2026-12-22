import { useCallback, useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { ArrowLeft, Banknote, Camera, CameraOff, Calculator, CreditCard, Delete, Maximize2, Minimize2, Minus, Nfc, Plus, QrCode, RotateCcw, ScanLine, Search, ShoppingBasket, Trash2, X } from "lucide-react";
import { ApiError, apiRequest } from "./api";
import { createBarcodeDetector } from "./barcode";
import { PaymentSuccessAnimation } from "./EmployeePayments";
import "./shop-terminal.css";

type Translate = (text: string) => string;

type Sale = {
  id: string;
  amountTnd: number;
  description: string | null;
  status: "pending" | "paid" | "cancelled" | "expired";
  expired: boolean;
  expiresAt: string;
  payerFirstName?: string | null;
  method?: "wallet" | "cash" | "card" | null;
  customerChoice?: "cash" | "card" | null;
  items?: { productId: string; name: string; unit: string; quantity: number; unitPriceTnd: number; lineTotalTnd: number }[];
};

type Summary = { walletTnd: number; cashTnd: number; cardTnd: number; walletCount: number; cashCount: number; cardCount: number };

type ShopProduct = {
  id: string; name: string; unit: string; sku: string | null; priceTnd: number; originalPriceTnd: number;
  promotionTitle: string | null; imageUrl: string | null; availableQty: number | null;
};
type CartLine = { product: ShopProduct; quantity: number };

const isWeighed = (unit: string) => /kg|g\b|litre|l\b/i.test(unit);

/** Short beep for each scanned product. */
function scanBeep(ok = true) {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const context = new AudioCtx();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = ok ? 1500 : 220;
    gain.gain.setValueAtTime(0.18, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + (ok ? 0.09 : 0.3));
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + (ok ? 0.1 : 0.32));
    window.setTimeout(() => void context.close(), 500);
  } catch { /* no sound available */ }
}

/** Camera scanner for product labels (QR) and barcodes. Every browser with a camera (ZXing when the browser has no reader). */
function ProductCamera({ t, onCode }: { t: Translate; onCode: (code: string) => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [state, setState] = useState<"starting" | "on" | "unsupported" | "denied">("starting");
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) { setState("unsupported"); return; }
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: number | undefined;
    const last = { code: "", at: 0 };
    createBarcodeDetector(["qr_code", "ean_13", "ean_8", "code_128", "upc_a", "upc_e"])
      .then((detector) => {
        if (!detector) throw new Error("unsupported");
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then((media) => ({ detector, media }));
      })
      .then(async ({ detector, media }) => {
        if (stopped) { media.getTracks().forEach((track) => track.stop()); return; }
        stream = media;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = media;
        await video.play().catch(() => undefined);
        setState("on");
        const loop = async () => {
          if (stopped) return;
          try {
            if (video.readyState >= 2) {
              const found = await detector.detect(video);
              const code = found[0]?.rawValue;
              // The same label held in front of the camera counts once every 1.5 s.
              if (code && (code !== last.code || Date.now() - last.at > 1500)) {
                last.code = code;
                last.at = Date.now();
                onCodeRef.current(code);
              }
            }
          } catch { /* keep scanning */ }
          timer = window.setTimeout(() => void loop(), 220);
        };
        void loop();
      })
      .catch((reason: unknown) => { if (!stopped) setState(reason instanceof Error && reason.message === "unsupported" ? "unsupported" : "denied"); });
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  if (state === "unsupported") return <p className="tm-cam-note">{t("La caméra ne lit pas les codes sur ce navigateur. Utilisez une douchette (lecteur code-barres USB/Bluetooth) ou la recherche.")}</p>;
  if (state === "denied") return <p className="tm-cam-note">{t("Accès à la caméra refusé. Autorisez-le dans le navigateur, ou utilisez une douchette.")}</p>;
  return (
    <div className="tm-cam">
      <video ref={videoRef} muted playsInline />
      <span className="tm-cam-frame" aria-hidden="true" />
      {state === "starting" && <span className="tm-cam-status">{t("Ouverture de la caméra…")}</span>}
    </div>
  );
}

const maxAmount = 5000;
const resetAfterMs = 5000;
const quickAmounts = [5, 10, 20, 50];
const methodLabels: Record<string, string> = { wallet: "Crédit MARCHA (QR / NFC)", cash: "Espèces", card: "Carte bancaire" };

function money(value: number) {
  return `${value.toLocaleString("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;
}

/** Two short rising tones when a payment is accepted. Silent if audio is not allowed. */
function successSound() {
  try {
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const context = new AudioCtx();
    [880, 1320].forEach((frequency, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = frequency;
      const start = context.currentTime + index * 0.14;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(start);
      oscillator.stop(start + 0.25);
    });
    window.setTimeout(() => void context.close(), 800);
  } catch { /* no sound available */ }
}

/** Keeps the screen on while the till is open (supported browsers only). */
function useWakeLock() {
  useEffect(() => {
    type Sentinel = { release: () => Promise<void> };
    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let sentinel: Sentinel | null = null;
    const lock = () => { nav.wakeLock?.request("screen").then((value) => { sentinel = value; }).catch(() => undefined); };
    const onVisible = () => { if (document.visibilityState === "visible") lock(); };
    lock();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release().catch(() => undefined);
    };
  }, []);
}

function useCountdown(until: string | null) {
  const [left, setLeft] = useState("");
  useEffect(() => {
    if (!until) { setLeft(""); return; }
    const tick = () => {
      const ms = Math.max(0, new Date(until).getTime() - Date.now());
      setLeft(`${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  return left;
}

export default function ShopTerminal({ t, onExit }: { t: Translate; onExit: () => void }) {
  const [access, setAccess] = useState<"checking" | "signed-out" | "forbidden" | "ok">("checking");
  const [cashier, setCashier] = useState("");
  const [qrImage, setQrImage] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [sale, setSale] = useState<Sale | null>(null);
  const [busy, setBusy] = useState<"" | "create" | "cash" | "card">("");
  const [error, setError] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [mode, setMode] = useState<"scan" | "amount">(() => {
    try { return window.localStorage.getItem("marcha-till-mode") === "amount" ? "amount" : "scan"; } catch { return "scan"; }
  });
  const [cart, setCart] = useState<CartLine[]>([]);
  const [camera, setCamera] = useState(false);
  const [scanCode, setScanCode] = useState("");
  const [results, setResults] = useState<ShopProduct[]>([]);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const scanInputRef = useRef<HTMLInputElement | null>(null);
  useWakeLock();

  const switchMode = (next: "scan" | "amount") => {
    setMode(next);
    setError("");
    try { window.localStorage.setItem("marcha-till-mode", next); } catch { /* storage unavailable */ }
  };

  const addProduct = (product: ShopProduct, quantity = 1) => {
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) return current.map((line) => line.product.id === product.id ? { ...line, product, quantity: Number((line.quantity + quantity).toFixed(3)) } : line);
      return [{ product, quantity }, ...current];
    });
    setLastScanned(product.id);
    window.setTimeout(() => setLastScanned((value) => value === product.id ? null : value), 900);
  };

  // A label was scanned (camera or USB scanner) or a code typed + Enter.
  const lookup = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setError("");
    try {
      const { product } = await apiRequest<{ product: ShopProduct }>(`/api/employee/products/lookup?code=${encodeURIComponent(code)}`);
      addProduct(product);
      scanBeep(true);
      setScanCode("");
      setResults([]);
    } catch (reason) {
      scanBeep(false);
      if (reason instanceof ApiError && reason.status === 404 && !/^https?:|^MARCHA:/i.test(code) && code.length >= 2) {
        // Not a code: search by name instead.
        const { products } = await apiRequest<{ products: ShopProduct[] }>(`/api/employee/products/search?q=${encodeURIComponent(code)}`).catch(() => ({ products: [] }));
        setResults(products);
        if (!products.length) setError(t("Aucun produit en vente ne correspond à ce code."));
      } else {
        setError(reason instanceof Error ? reason.message : t("Produit introuvable."));
      }
    } finally {
      scanInputRef.current?.focus();
    }
  };

  const setQuantity = (productId: string, quantity: number) => {
    setCart((current) => quantity <= 0
      ? current.filter((line) => line.product.id !== productId)
      : current.map((line) => line.product.id === productId ? { ...line, quantity: Number(Math.min(quantity, 1000).toFixed(3)) } : line));
  };
  const cartTotal = Number(cart.reduce((sum, line) => sum + line.product.priceTnd * line.quantity, 0).toFixed(3));
  const cartCount = cart.reduce((sum, line) => sum + (isWeighed(line.product.unit) ? 1 : line.quantity), 0);

  const chargeCart = async () => {
    if (!cart.length) return;
    setBusy("create");
    setError("");
    try {
      const result = await apiRequest<{ request: Sale }>("/api/employee/payment-requests", {
        method: "POST",
        body: JSON.stringify({ items: cart.map((line) => ({ productId: line.product.id, quantity: line.quantity })) }),
      });
      setSale(result.request);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le montant n'a pas pu être envoyé."));
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    apiRequest<{ user: { firstName: string; roles: string[] } }>("/api/auth/me")
      .then(({ user }) => {
        setCashier(user.firstName);
        setAccess(user.roles.includes("employee") || user.roles.includes("admin") ? "ok" : "forbidden");
      })
      .catch((reason: unknown) => setAccess(reason instanceof ApiError && reason.status === 401 ? "signed-out" : "forbidden"));
  }, []);

  const loadSummary = useCallback(() => {
    apiRequest<{ summary: Summary }>("/api/employee/summary").then(({ summary: value }) => setSummary(value)).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (access !== "ok") return;
    loadSummary();
    apiRequest<{ path: string }>("/api/employee/pay-point")
      .then(({ path }) => QRCode.toDataURL(`${window.location.origin}${path}`, { width: 640, margin: 1, errorCorrectionLevel: "M" }))
      .then(setQrImage)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t("Le QR code n'a pas pu être chargé.")));
  }, [access, loadSummary, t]);

  // Watch the open sale: the customer's phone pays it (credit) or the cashier confirms cash/card.
  const onPaidRef = useRef(false);
  useEffect(() => {
    if (!sale || sale.status !== "pending") return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const result = await apiRequest<{ request: Sale }>(`/api/employee/payment-requests/${sale.id}`);
        if (!stopped) setSale(result.request);
      } catch { /* next tick */ }
    }, 1500);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [sale?.id, sale?.status]);

  // Paid: sound, refresh the day's total, then back to the keypad for the next customer.
  useEffect(() => {
    if (sale?.status !== "paid") { onPaidRef.current = false; return; }
    if (!onPaidRef.current) {
      onPaidRef.current = true;
      successSound();
      loadSummary();
    }
    const timer = window.setTimeout(() => { setSale(null); setAmount(""); setDescription(""); setCart([]); }, resetAfterMs);
    return () => window.clearTimeout(timer);
  }, [sale?.status, loadSummary]);

  const countdown = useCountdown(sale?.status === "pending" ? sale.expiresAt : null);
  const expired = sale?.status === "expired" || (sale?.status === "pending" && (sale.expired || countdown === "0:00"));

  const value = Number(amount.replace(",", "."));
  const validAmount = Number.isFinite(value) && value >= 0.001 && value <= maxAmount;

  const press = (key: string) => {
    setError("");
    setAmount((current) => {
      if (key === "back") return current.slice(0, -1);
      if (key === "clear") return "";
      if (key === ",") return current.includes(",") ? current : `${current || "0"},`;
      const [whole, decimals] = current.split(",");
      if (decimals !== undefined && decimals.length >= 3) return current;
      if (decimals === undefined && whole.length >= 4) return current;
      if (current === "0") return key;
      return current + key;
    });
  };

  // Physical keyboard on a computer till.
  useEffect(() => {
    if (sale || mode !== "amount") return;
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.tagName === "INPUT") return;
      if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === "," || event.key === ".") press(",");
      else if (event.key === "Backspace") press("back");
      else if (event.key === "Escape") press("clear");
      else if (event.key === "Enter" && validAmount) void charge();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const charge = async () => {
    if (!validAmount) { setError(t("Entrez un montant entre 0,001 et 5000 DT.")); return; }
    setBusy("create");
    setError("");
    try {
      const result = await apiRequest<{ request: Sale }>("/api/employee/payment-requests", {
        method: "POST",
        body: JSON.stringify({ amountTnd: Number(value.toFixed(3)), description: description.trim() || undefined }),
      });
      setSale(result.request);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le montant n'a pas pu être envoyé."));
    } finally {
      setBusy("");
    }
  };

  const cancel = async () => {
    if (sale?.status === "pending") {
      await apiRequest(`/api/employee/payment-requests/${sale.id}/cancel`, { method: "POST" }).catch(() => undefined);
    }
    setSale(null);
  };

  const collect = async (method: "cash" | "card") => {
    if (!sale) return;
    if (!window.confirm(`${t("Confirmer avoir reçu")} ${money(sale.amountTnd)} ${t("en")} ${t(method === "cash" ? "espèces" : "carte bancaire")} ?`)) return;
    setBusy(method);
    setError("");
    try {
      const result = await apiRequest<{ request: Sale }>(`/api/employee/payment-requests/${sale.id}/collect`, { method: "POST", body: JSON.stringify({ method }) });
      setSale(result.request);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être enregistré."));
    } finally {
      setBusy("");
    }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  if (access !== "ok") {
    return (
      <div className="tm tm-gate">
        <img src="/marcheo-wordmark.jpg" alt="MARCHA" className="tm-logo" />
        {access === "checking" && <p>{t("Vérification…")}</p>}
        {access === "signed-out" && (
          <>
            <p>{t("Connectez-vous avec un compte employé pour ouvrir la caisse.")}</p>
            <a className="tm-btn tm-btn-primary" href="/compte">{t("Se connecter")}</a>
          </>
        )}
        {access === "forbidden" && <p>{t("Cette caisse est réservée aux employés MARCHA.")}</p>}
        <button type="button" className="tm-btn" onClick={onExit}>{t("Retour au site")}</button>
      </div>
    );
  }

  const total = summary ? summary.walletTnd + summary.cashTnd + summary.cardTnd : null;

  return (
    <div className="tm">
      <header className="tm-bar">
        <a className="tm-icon" href="/employe" aria-label={t("Retour à l'espace employé")}><ArrowLeft size={20} /></a>
        <img src="/marcheo-wordmark.jpg" alt="MARCHA" className="tm-logo" />
        <div className="tm-bar-info">
          <strong>{t("Caisse")} · {cashier}</strong>
          <span>{clock.toLocaleTimeString("fr-TN", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" })}</span>
        </div>
        <div className="tm-today" title={t("Encaissé aujourd'hui")}>
          <span>{t("Aujourd'hui")}</span>
          <strong>{total === null ? "…" : money(total)}</strong>
        </div>
        <button type="button" className="tm-icon" onClick={toggleFullscreen} aria-label={t(fullscreen ? "Quitter le plein écran" : "Plein écran")}>
          {fullscreen ? <Minimize2 size={20} /> : <Maximize2 size={20} />}
        </button>
      </header>

      {!sale && (
        <nav className="tm-modes" aria-label={t("Mode de vente")}>
          <button type="button" className={mode === "scan" ? "is-active" : ""} onClick={() => switchMode("scan")}><ScanLine size={18} /> {t("Scanner les produits")}</button>
          <button type="button" className={mode === "amount" ? "is-active" : ""} onClick={() => switchMode("amount")}><Calculator size={18} /> {t("Montant libre")}</button>
        </nav>
      )}

      {!sale && mode === "scan" && (
        <main className="tm-scan-view">
          <section className="tm-scan-input">
            <form onSubmit={(event) => { event.preventDefault(); void lookup(scanCode); }} className="tm-scan-form">
              <ScanLine size={20} aria-hidden="true" />
              <input
                ref={scanInputRef}
                value={scanCode}
                onChange={(event) => setScanCode(event.target.value)}
                placeholder={t("Scannez un produit ou tapez son nom / code")}
                aria-label={t("Code ou nom du produit")}
                autoFocus
                autoComplete="off"
              />
              <button type="submit" className="tm-icon" aria-label={t("Chercher")}><Search size={18} /></button>
              <button type="button" className={`tm-icon${camera ? " is-on" : ""}`} onClick={() => setCamera((value) => !value)} aria-pressed={camera} aria-label={t(camera ? "Fermer la caméra" : "Scanner avec la caméra")}>
                {camera ? <CameraOff size={18} /> : <Camera size={18} />}
              </button>
            </form>
            {camera && <ProductCamera t={t} onCode={(code) => void lookup(code)} />}
            {results.length > 0 && (
              <ul className="tm-results">
                {results.map((product) => (
                  <li key={product.id}>
                    <button type="button" onClick={() => { addProduct(product); scanBeep(true); setResults([]); setScanCode(""); scanInputRef.current?.focus(); }}>
                      <span>{product.name} <small>/ {product.unit}</small></span><strong>{money(product.priceTnd)}</strong>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="tm-error" role="alert">{error}</p>}
          </section>

          <section className="tm-cart" aria-label={t("Panier")}>
            {cart.length === 0 ? (
              <div className="tm-cart-empty">
                <ShoppingBasket size={40} />
                <strong>{t("Scannez le premier produit")}</strong>
                <span>{t("Le QR code de l'étiquette, le code-barres ou la recherche par nom.")}</span>
              </div>
            ) : (
              <ul className="tm-lines">
                {cart.map((line) => {
                  const weighed = isWeighed(line.product.unit);
                  const step = weighed ? 0.1 : 1;
                  return (
                    <li key={line.product.id} className={lastScanned === line.product.id ? "is-new" : ""}>
                      {line.product.imageUrl ? <img src={line.product.imageUrl} alt="" /> : <span className="tm-line-img">{line.product.name.charAt(0)}</span>}
                      <div className="tm-line-main">
                        <strong>{line.product.name}</strong>
                        <span>{money(line.product.priceTnd)} / {line.product.unit}{line.product.promotionTitle ? <em> · {line.product.promotionTitle}</em> : null}</span>
                      </div>
                      <div className="tm-qty">
                        <button type="button" onClick={() => setQuantity(line.product.id, Number((line.quantity - step).toFixed(3)))} aria-label={t("Moins")}><Minus size={16} /></button>
                        <input
                          type="number" inputMode="decimal" min={0} step={weighed ? 0.001 : 1} value={line.quantity}
                          onChange={(event) => { const next = Number(event.target.value); if (Number.isFinite(next)) setQuantity(line.product.id, next); }}
                          aria-label={`${t("Quantité")} ${line.product.name}`}
                        />
                        <button type="button" onClick={() => setQuantity(line.product.id, Number((line.quantity + step).toFixed(3)))} aria-label={t("Plus")}><Plus size={16} /></button>
                      </div>
                      <strong className="tm-line-total">{money(line.product.priceTnd * line.quantity)}</strong>
                      <button type="button" className="tm-line-remove" onClick={() => setQuantity(line.product.id, 0)} aria-label={`${t("Retirer")} ${line.product.name}`}><Trash2 size={16} /></button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <footer className="tm-cart-foot">
            <div className="tm-cart-total">
              <span>{cart.length} {t(cart.length > 1 ? "produits" : "produit")}{cartCount !== cart.length ? ` · ${cartCount} ${t("articles")}` : ""}</span>
              <strong>{money(cartTotal)}</strong>
            </div>
            <button type="button" className="tm-btn" onClick={() => { setCart([]); setError(""); scanInputRef.current?.focus(); }} disabled={!cart.length}><X size={18} /> {t("Vider")}</button>
            <button type="button" className="tm-btn tm-btn-primary tm-charge" onClick={() => void chargeCart()} disabled={!cart.length || busy === "create" || !qrImage || cartTotal > maxAmount}>
              <QrCode size={22} /> {busy === "create" ? t("Envoi…") : `${t("Payer")} ${money(cartTotal)}`}
            </button>
          </footer>
        </main>
      )}

      {!sale && mode === "amount" && (
        <main className="tm-keypad-view">
          <section className="tm-display" aria-live="polite">
            <span>{t("Montant à encaisser")}</span>
            <strong className={amount ? "" : "is-empty"}>{amount || "0"}<em>DT</em></strong>
            <input className="tm-description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={120} placeholder={t("Description (facultatif)")} aria-label={t("Description (facultatif)")} />
          </section>
          <div className="tm-quick">
            {quickAmounts.map((quick) => <button key={quick} type="button" onClick={() => setAmount(String(quick))}>{quick} DT</button>)}
          </div>
          <div className="tm-keys">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9", ",", "0", "back"].map((key) => (
              <button key={key} type="button" className={`tm-key${key === "back" ? " is-muted" : ""}`} onClick={() => press(key)} aria-label={key === "back" ? t("Effacer") : key}>
                {key === "back" ? <Delete size={26} /> : key}
              </button>
            ))}
          </div>
          <div className="tm-actions">
            <button type="button" className="tm-btn" onClick={() => press("clear")} disabled={!amount}><X size={18} /> {t("Effacer")}</button>
            <button type="button" className="tm-btn tm-btn-primary tm-charge" onClick={() => void charge()} disabled={!validAmount || busy === "create" || !qrImage}>
              <QrCode size={22} /> {busy === "create" ? t("Envoi…") : `${t("Encaisser")} ${validAmount ? money(value) : ""}`}
            </button>
          </div>
          {error && <p className="tm-error" role="alert">{error}</p>}
        </main>
      )}

      {sale?.status === "pending" && !expired && (
        <main className="tm-customer-view">
          <section className="tm-customer">
            <span className="tm-eyebrow">{sale.description ?? t("Montant à payer")}</span>
            <strong className="tm-big-amount">{money(sale.amountTnd)}</strong>
            {sale.items && sale.items.length > 0 && (
              <ul className="tm-receipt-lines">
                {sale.items.map((line) => (
                  <li key={line.productId}><span>{line.quantity} {line.unit} · {line.name}</span><span>{money(line.lineTotalTnd)}</span></li>
                ))}
              </ul>
            )}
            <div className="tm-qr"><img src={qrImage} alt={t("QR code de paiement MARCHA")} /></div>
            <p className="tm-instruction"><QrCode size={20} /> {t("Scannez avec votre téléphone")} <span>·</span> <Nfc size={20} /> {t("ou touchez le badge NFC")}</p>
            <p className="tm-sub">{t("Le paiement se fait automatiquement avec votre crédit MARCHA.")}</p>
            {sale.customerChoice && (
              <p className="tm-choice" role="status">
                {sale.customerChoice === "cash" ? <Banknote size={18} /> : <CreditCard size={18} />}
                {t(sale.customerChoice === "cash" ? "Le client va payer en espèces." : "Le client va payer par carte sur votre terminal.")}
              </p>
            )}
            <div className="tm-waiting"><span className="tm-pulse" aria-hidden="true" /> {t("En attente du paiement…")} <b>{countdown}</b></div>
          </section>
          <aside className="tm-cashier">
            <span>{t("Encaisser autrement")}</span>
            <button type="button" className="tm-btn" onClick={() => void collect("cash")} disabled={Boolean(busy)}><Banknote size={18} /> {busy === "cash" ? "…" : t("Espèces reçues")}</button>
            <button type="button" className="tm-btn" onClick={() => void collect("card")} disabled={Boolean(busy)}><CreditCard size={18} /> {busy === "card" ? "…" : t("Carte encaissée")}</button>
            <button type="button" className="tm-btn tm-btn-ghost" onClick={() => void cancel()}><X size={18} /> {t("Annuler")}</button>
            {error && <p className="tm-error" role="alert">{error}</p>}
          </aside>
        </main>
      )}

      {sale?.status === "paid" && (
        <main className="tm-done">
          <PaymentSuccessAnimation
            amount={money(sale.amountTnd)}
            title={t("Paiement accepté")}
            subtitle={`${sale.payerFirstName ? `${t("Merci")} ${sale.payerFirstName} · ` : ""}${t(methodLabels[sale.method ?? "wallet"])}`}
          />
          <button type="button" className="tm-btn tm-btn-primary" onClick={() => { setSale(null); setAmount(""); setDescription(""); setCart([]); }}>{t("Client suivant")}</button>
          <span className="tm-sub">{t("Retour automatique à la caisse dans 5 secondes")}</span>
        </main>
      )}

      {sale && (sale.status === "cancelled" || expired) && (
        <main className="tm-done">
          <p className="tm-ended">{t(expired ? "Le délai de 15 minutes est dépassé." : "Ce paiement a été annulé.")}</p>
          {expired && (
            <div className="tm-row">
              <button type="button" className="tm-btn" onClick={() => void collect("cash")} disabled={Boolean(busy)}><Banknote size={18} /> {t("Espèces reçues")}</button>
              <button type="button" className="tm-btn" onClick={() => void collect("card")} disabled={Boolean(busy)}><CreditCard size={18} /> {t("Carte encaissée")}</button>
            </div>
          )}
          <button type="button" className="tm-btn tm-btn-primary" onClick={() => setSale(null)}><RotateCcw size={18} /> {t("Nouvelle vente")}</button>
          {error && <p className="tm-error" role="alert">{error}</p>}
        </main>
      )}
    </div>
  );
}
