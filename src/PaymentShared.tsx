import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Camera, CheckCheck, Nfc, Printer, ReceiptText, X } from "lucide-react";
import { apiRequest } from "./api";
import { createBarcodeDetector } from "./barcode";
import { payPathFromCode, payPathFromNdefRecords, type NdefRecordLike } from "./pay-links";

type Translate = (text: string) => string;

export function formatTnd(value: number): string {
  return `${value.toLocaleString("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} TND`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "";
  return new Date(value).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Tunis" });
}

// ---------------------------------------------------------------------------
// Receipt
// ---------------------------------------------------------------------------

export type ReceiptData = {
  reference: string;
  kind: "pos_sale" | "order" | "wallet";
  title: string;
  status: "paid" | "pending" | "cancelled" | "expired" | "refunded" | "completed";
  method: "wallet" | "cash" | "card" | null;
  amountTnd: number;
  date: string;
  orderNumber: string | null;
  description: string | null;
  employeeFirstName: string | null;
  payerFirstName: string | null;
  balanceAfterTnd: number | null;
  refundedAt: string | null;
  items: { productName: string; unit: string; quantity: number; lineTotalTnd: number }[];
};

const receiptStatus: Record<ReceiptData["status"], string> = {
  paid: "Payé",
  completed: "Effectué",
  pending: "En attente",
  cancelled: "Annulé",
  expired: "Expiré",
  refunded: "Remboursé",
};

export function receiptMethodLabel(method: ReceiptData["method"]): string {
  if (method === "wallet") return "Crédit MARCHA";
  if (method === "card") return "Carte bancaire (terminal)";
  if (method === "cash") return "Espèces";
  return "—";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[char]!));
}

function printReceipt(receipt: ReceiptData, t: Translate) {
  const popup = window.open("", "_blank", "width=420,height=720");
  if (!popup) return;
  const rows = receipt.items.map((item) =>
    `<tr><td>${escapeHtml(item.productName)}<br><small>${item.quantity} × ${escapeHtml(item.unit)}</small></td><td>${formatTnd(item.lineTotalTnd)}</td></tr>`).join("");
  const line = (label: string, value: string | null) => value ? `<p><span>${escapeHtml(t(label))}</span><b>${escapeHtml(value)}</b></p>` : "";
  popup.document.write(`<!doctype html><html><head><title>${escapeHtml(receipt.reference)}</title><style>
    body{font-family:ui-monospace,Menlo,monospace;max-width:320px;margin:20px auto;color:#111;font-size:13px}
    h1{text-align:center;font-size:20px;margin:0 0 4px}.c{text-align:center;color:#555;margin:0 0 14px}
    p{display:flex;justify-content:space-between;gap:12px;margin:4px 0}table{width:100%;border-collapse:collapse;margin:10px 0}
    td{padding:5px 0;border-bottom:1px dashed #bbb;vertical-align:top}td:last-child{text-align:right;white-space:nowrap}
    .total{font-size:18px;border-top:2px solid #111;padding-top:8px;margin-top:10px}hr{border:0;border-top:1px dashed #bbb}
  </style></head><body><h1>MARCHA</h1><p class="c">${escapeHtml(t("Reçu de paiement"))}</p>
  ${line("Référence", receipt.reference)}${line("Date", formatDateTime(receipt.date))}${line("Opération", receipt.title)}
  ${line("Moyen de paiement", t(receiptMethodLabel(receipt.method)))}${line("Statut", t(receiptStatus[receipt.status]))}
  ${line("Servi par", receipt.employeeFirstName)}${line("Client", receipt.payerFirstName)}
  ${rows ? `<table>${rows}</table>` : "<hr>"}
  <p class="total"><span>${escapeHtml(t("Total"))}</span><b>${formatTnd(Math.abs(receipt.amountTnd))}</b></p>
  ${receipt.balanceAfterTnd !== null ? line("Solde après l'opération", formatTnd(receipt.balanceAfterTnd)) : ""}
  ${receipt.refundedAt ? line("Remboursé le", formatDateTime(receipt.refundedAt)) : ""}
  <p class="c" style="margin-top:18px">${escapeHtml(t("Le crédit MARCHA est un crédit d'achat, non remboursable en espèces."))}</p>
  </body></html>`);
  popup.document.close();
  popup.focus();
  window.setTimeout(() => popup.print(), 300);
}

/** Loads a receipt from `url` (an API route that checks who may see it) and shows it. */
export function ReceiptModal({ url, t, onClose }: { url: string; t: Translate; onClose: () => void }) {
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    apiRequest<{ receipt: ReceiptData }>(url)
      .then((result) => { if (active) setReceipt(result.receipt); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Le reçu n'a pas pu être chargé."); });
    return () => { active = false; };
  }, [url]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="receipt-backdrop" onClick={onClose}>
      <section className="receipt-card" role="dialog" aria-modal="true" aria-label={t("Reçu de paiement")} onClick={(event) => event.stopPropagation()}>
        <header>
          <ReceiptText size={18} />
          <strong>{t("Reçu de paiement")}</strong>
          <button type="button" className="receipt-close" onClick={onClose} aria-label={t("Fermer")}><X size={18} /></button>
        </header>
        {!receipt && !error && <div className="pay-skeleton"><span /><span /></div>}
        {error && <p className="staff-error" role="alert">{error}</p>}
        {receipt && (
          <>
            <div className="receipt-total">
              <span className={`receipt-status receipt-status-${receipt.status}`}>{t(receiptStatus[receipt.status])}</span>
              <strong>{formatTnd(Math.abs(receipt.amountTnd))}</strong>
              <span>{receipt.title}</span>
            </div>
            <dl className="receipt-lines">
              <div><dt>{t("Référence")}</dt><dd>{receipt.reference}</dd></div>
              <div><dt>{t("Date")}</dt><dd>{formatDateTime(receipt.date)}</dd></div>
              <div><dt>{t("Moyen de paiement")}</dt><dd>{t(receiptMethodLabel(receipt.method))}</dd></div>
              {receipt.employeeFirstName && <div><dt>{t("Servi par")}</dt><dd>{receipt.employeeFirstName}</dd></div>}
              {receipt.payerFirstName && <div><dt>{t("Client")}</dt><dd>{receipt.payerFirstName}</dd></div>}
              {receipt.balanceAfterTnd !== null && <div><dt>{t("Solde après l'opération")}</dt><dd>{formatTnd(receipt.balanceAfterTnd)}</dd></div>}
              {receipt.refundedAt && <div><dt>{t("Remboursé le")}</dt><dd>{formatDateTime(receipt.refundedAt)}</dd></div>}
            </dl>
            {receipt.items.length > 0 && (
              <ul className="receipt-items">
                {receipt.items.map((item, index) => (
                  <li key={`${item.productName}-${index}`}>
                    <span>{item.productName}<small>{item.quantity} × {item.unit}</small></span>
                    <b>{formatTnd(item.lineTotalTnd)}</b>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" className="staff-button staff-button-dark receipt-print" onClick={() => printReceipt(receipt, t)}>
              <Printer size={16} /> {t("Imprimer le reçu")}
            </button>
          </>
        )}
      </section>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------

type NotificationEntry = { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };

export function NotificationBell({ t, pollMs = 30000 }: { t: Translate; pollMs?: number }) {
  const [entries, setEntries] = useState<NotificationEntry[]>([]);
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await apiRequest<{ notifications: NotificationEntry[]; unreadCount: number }>("/api/notifications");
      setEntries(result.notifications);
      setUnread(result.unreadCount);
    } catch { /* signed out or offline: keep the last list */ }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, pollMs);
    return () => window.clearInterval(timer);
  }, [load, pollMs]);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (panel.current && !panel.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const markAllRead = async () => {
    setUnread(0);
    setEntries((current) => current.map((entry) => ({ ...entry, readAt: entry.readAt ?? new Date().toISOString() })));
    await apiRequest("/api/notifications/read", { method: "POST", body: JSON.stringify({}) }).catch(() => undefined);
  };

  return (
    <div className="notif" ref={panel}>
      <button
        type="button"
        className="notif-button"
        onClick={() => { setOpen((value) => !value); if (!open) void load(); }}
        aria-label={unread ? `${t("Notifications")} (${unread})` : t("Notifications")}
        aria-expanded={open}
      >
        <Bell size={18} />
        {unread > 0 && <span className="notif-count">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label={t("Notifications")}>
          <header>
            <strong>{t("Notifications")}</strong>
            {unread > 0 && <button type="button" onClick={() => void markAllRead()}><CheckCheck size={14} /> {t("Tout marquer comme lu")}</button>}
          </header>
          {entries.length === 0 && <p className="notif-empty">{t("Aucune notification pour l'instant.")}</p>}
          <ul>
            {entries.map((entry) => (
              <li key={entry.id} className={entry.readAt ? "" : "notif-unread"}>
                <strong>{t(entry.title)}</strong>
                {entry.body && <span>{entry.body}</span>}
                <time>{formatDateTime(entry.createdAt)}</time>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// QR scanner: opens the employee's payment page from their QR code
// ---------------------------------------------------------------------------

export { payPathFromCode } from "./pay-links";

type NdefReaderLike = {
  scan: (options?: { signal?: AbortSignal }) => Promise<void>;
  onreading: ((event: { message: { records: NdefRecordLike[] } }) => void) | null;
};
type NdefReaderWindow = Window & { NDEFReader?: new () => NdefReaderLike };

const scannerTexts = {
  delivery: { title: "Scanner le QR code du livreur", help: "Visez le QR code affiché par le livreur." },
  till: { title: "Payer avec MARCHA", help: "Visez le QR code de la caisse." },
} as const;

/** Camera (QR) and, on Chrome for Android, NFC: opens the MARCHA payment page of the code read. */
export function QrScanner({ t, onClose, purpose = "delivery" }: { t: Translate; onClose: () => void; purpose?: keyof typeof scannerTexts }) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"starting" | "scanning" | "unsupported" | "denied">("starting");
  const [message, setMessage] = useState("");
  const [nfcOn, setNfcOn] = useState(false);
  const texts = scannerTexts[purpose];

  // NFC (Web NFC, Chrome on Android): the till phone or the sticker carries the same payment link as the QR code.
  useEffect(() => {
    const Reader = (window as NdefReaderWindow).NDEFReader;
    if (!Reader) return;
    const controller = new AbortController();
    const reader = new Reader();
    reader.onreading = (event) => {
      const path = payPathFromNdefRecords(event.message.records);
      if (path) {
        controller.abort();
        window.location.assign(path);
      } else {
        setMessage(t("Ce badge n'est pas un badge de paiement MARCHA."));
      }
    };
    reader.scan({ signal: controller.signal }).then(() => setNfcOn(true)).catch(() => setNfcOn(false));
    return () => controller.abort();
  }, [t]);

  useEffect(() => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setState("unsupported");
      return;
    }
    let stream: MediaStream | null = null;
    let timer: number | undefined;
    let stopped = false;
    createBarcodeDetector(["qr_code"])
      .then((detector) => {
        if (!detector) throw new Error("unsupported");
        return navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false }).then((media) => ({ detector, media }));
      })
      .then(async ({ detector, media }) => {
        if (stopped) { media.getTracks().forEach((track) => track.stop()); return; }
        stream = media;
        if (!video.current) return;
        video.current.srcObject = media;
        await video.current.play();
        setState("scanning");
        timer = window.setInterval(async () => {
          if (!video.current || video.current.readyState < 2) return;
          try {
            const codes = await detector.detect(video.current);
            for (const code of codes) {
              const path = payPathFromCode(code.rawValue);
              if (path) {
                window.clearInterval(timer);
                stream?.getTracks().forEach((track) => track.stop());
                window.location.assign(path);
                return;
              }
              setMessage(t("Ce QR code n'est pas un QR de paiement MARCHA."));
            }
          } catch { /* next frame */ }
        }, 350);
      })
      .catch((reason: unknown) => { if (!stopped) setState(reason instanceof Error && reason.message === "unsupported" ? "unsupported" : "denied"); });
    return () => {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [t]);

  return (
    <div className="receipt-backdrop" onClick={onClose}>
      <section className="receipt-card qr-scanner" role="dialog" aria-modal="true" aria-label={t(texts.title)} onClick={(event) => event.stopPropagation()}>
        <header>
          <Camera size={18} />
          <strong>{t(texts.title)}</strong>
          <button type="button" className="receipt-close" onClick={onClose} aria-label={t("Fermer")}><X size={18} /></button>
        </header>
        {(state === "starting" || state === "scanning") && (
          <div className="qr-scanner-view">
            <video ref={video} muted playsInline />
            <span className="qr-scanner-frame" aria-hidden="true" />
          </div>
        )}
        {state === "scanning" && <p className="qr-scanner-help">{t(texts.help)}</p>}
        {nfcOn && <p className="qr-scanner-help"><Nfc size={16} /> {t("Ou approchez le téléphone caisse ou le badge NFC.")}</p>}
        {state === "unsupported" && (
          <p className="qr-scanner-help">{t("Ouvrez l'appareil photo de votre téléphone et visez le QR code du livreur : la page de paiement s'ouvre. Vous pouvez aussi approcher votre téléphone de son badge NFC.")}</p>
        )}
        {state === "denied" && <p className="staff-error">{t("L'accès à la caméra a été refusé. Utilisez l'appareil photo du téléphone pour scanner le QR code.")}</p>}
        {message && <p className="staff-note staff-note-error">{message}</p>}
      </section>
    </div>
  );
}
