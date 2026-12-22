import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import QRCode from "qrcode";
import { ArrowLeft, Store, Banknote, CreditCard, History, Nfc, Plus, Printer, QrCode, ReceiptText, RefreshCw, Search, Truck, Wallet, X } from "lucide-react";
import { ApiError, apiRequest } from "./api";
import { nfcBadgeMode } from "./nfc-badge";
import { NotificationBell, ReceiptModal, formatDateTime, receiptMethodLabel } from "./PaymentShared";

type Translate = (text: string) => string;

type EmployeeOrder = {
  id: string;
  orderNumber: string;
  status: string;
  createdAt: string;
  subtotalTnd: number;
  deliveryFeeTnd: number;
  totalTnd: number;
  address: { recipient: string; phone: string; street: string; city: string } | null;
  items: { id: string; productName: string; unit: string; quantity: number; lineTotalTnd: number }[];
  payment: { id: string; status: string; amountTnd: number; collectedMethod: "cash" | "card" | "wallet" | null; collectedAt: string | null } | null;
  delivery?: { deliveredAt: string | null; failedAt: string | null; failureReason: string | null; attempts: number };
  assignedToMe?: boolean;
  paymentPreference?: "wallet" | "qr_nfc" | "card_terminal" | "cash" | null;
};

const preferenceLabels: Record<string, string> = {
  wallet: "Crédit MARCHA",
  qr_nfc: "QR code / NFC (crédit MARCHA)",
  card_terminal: "Carte bancaire sur votre terminal",
  cash: "Espèces",
};

const deliveryReasonOptions = [
  { id: "client_absent", label: "Client absent" },
  { id: "unreachable", label: "Client injoignable" },
  { id: "wrong_address", label: "Adresse introuvable" },
  { id: "client_refused", label: "Client a refusé la commande" },
  { id: "other", label: "Autre" },
] as const;

type Receipt = {
  orderNumber: string;
  orderStatus: string;
  createdAt: string;
  subtotalTnd: number;
  deliveryFeeTnd: number;
  totalTnd: number;
  itemCount: number;
  items: { id: string; productName: string; unit: string; quantity: number; lineTotalTnd: number }[];
  paymentStatus: string;
  collectedMethod: "cash" | "card" | "wallet" | null;
  collectedAt: string | null;
};

// Web NFC is only in Chrome on Android and is not in TypeScript's DOM types.
type NdefWriter = { write: (message: { records: { recordType: string; data: string }[] }) => Promise<void> };
type NdefWindow = Window & { NDEFReader?: new () => NdefWriter };

const statusLabels: Record<string, string> = {
  pending: "En attente",
  confirmed: "Confirmée",
  preparing: "En préparation",
  ready: "Prête",
  out_for_delivery: "En livraison",
  delivered: "Livrée",
  cancelled: "Annulée",
};

function formatTnd(value: number): string {
  return `${value.toLocaleString("fr-TN", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} TND`;
}

function formatTime(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short" });
}

export function EmployeeDashboard({ t, onExit }: { t: Translate; onExit: () => void }) {
  const [access, setAccess] = useState<"checking" | "signed-out" | "forbidden" | "ok">("checking");
  const [userName, setUserName] = useState("");
  const [orders, setOrders] = useState<EmployeeOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [payPoint, setPayPoint] = useState<PayPoint | null>(null);
  const [payPointError, setPayPointError] = useState("");
  const [charge, setCharge] = useState<{ orderId?: string; orderNumber?: string } | null>(null);
  const [nfc, setNfc] = useState<{ state: "idle" | "waiting" | "done" | "error"; message: string }>({ state: "idle", message: "" });
  const [badgeMode] = useState(() => nfcBadgeMode({ hasWebNfc: nfcSupported(), userAgent: navigator.userAgent, maxTouchPoints: navigator.maxTouchPoints ?? 0 }));
  const [linkCopied, setLinkCopied] = useState(false);
  const [tab, setTab] = useState<"orders" | "history">("orders");
  const [summary, setSummary] = useState<DaySummary | null>(null);
  const [historyKey, setHistoryKey] = useState(0);

  const loadSummary = useCallback(async () => {
    try {
      const result = await apiRequest<{ summary: DaySummary }>("/api/employee/summary");
      setSummary(result.summary);
    } catch { /* figures are optional: the POS keeps working */ }
  }, []);

  useEffect(() => {
    apiRequest<{ user: { firstName: string; roles: string[] } }>("/api/auth/me")
      .then(({ user }) => {
        setUserName(user.firstName);
        setAccess(user.roles.includes("employee") || user.roles.includes("admin") ? "ok" : "forbidden");
      })
      .catch((reason: unknown) => {
        setAccess(reason instanceof ApiError && reason.status === 401 ? "signed-out" : "forbidden");
      });
  }, []);

  const loadOrders = useCallback(async (query = "") => {
    setLoading(true);
    setError("");
    try {
      const params = query ? `?search=${encodeURIComponent(query)}` : "";
      const result = await apiRequest<{ orders: EmployeeOrder[] }>(`/api/employee/orders${params}`);
      setOrders(result.orders);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Les commandes n'ont pas pu être chargées."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (access === "ok") {
      void loadOrders();
      void loadSummary();
    }
  }, [access, loadOrders, loadSummary]);

  useEffect(() => {
    if (access !== "ok") return;
    apiRequest<{ path: string }>("/api/employee/pay-point")
      .then(async ({ path }) => {
        const link = `${window.location.origin}${path}`;
        const qrImage = await QRCode.toDataURL(link, { width: 420, margin: 1, errorCorrectionLevel: "M" });
        setPayPoint({ link, qrImage });
      })
      .catch((reason: unknown) => setPayPointError(reason instanceof Error ? reason.message : t("Le QR code n'a pas pu être créé.")));
  }, [access, t]);

  const copyBadgeLink = async () => {
    if (!payPoint) return;
    try {
      await navigator.clipboard.writeText(payPoint.link);
      setLinkCopied(true);
    } catch {
      // No clipboard (old browser): the link stays visible below, to select by hand.
      setLinkCopied(false);
    }
  };

  const programBadge = async () => {
    if (!payPoint) return;
    setNfc({ state: "waiting", message: t("Approchez le badge ou l'autocollant NFC du dos du téléphone…") });
    try {
      await writeNfcLink(payPoint.link);
      setNfc({ state: "done", message: t("Badge NFC prêt : les clients approchent leur téléphone pour payer.") });
    } catch (reason) {
      setNfc({ state: "error", message: reason instanceof Error ? reason.message : t("Le tag NFC n'a pas pu être écrit.") });
    }
  };

  const printQr = () => {
    if (!payPoint) return;
    const popup = window.open("", "_blank", "width=520,height=720");
    if (!popup) return;
    popup.document.write(`<!doctype html><html><head><title>QR MARCHA</title><style>
      body{font-family:system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;gap:10px;padding:30px;text-align:center}
      img{width:340px;height:340px}h1{margin:0;font-size:26px}p{margin:0;color:#444}
    </style></head><body><h1>MARCHA</h1><p>${t("Scannez pour payer avec votre crédit MARCHA")}</p>
    <img src="${payPoint.qrImage}" alt="QR"/><p><b>${userName}</b></p></body></html>`);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 300);
  };

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    void loadOrders(search.trim());
  };

  const replaceOrder = useCallback((order: EmployeeOrder) => {
    setOrders((current) => current.map((entry) => entry.id === order.id ? order : entry));
  }, []);

  const selected = orders.find((order) => order.id === selectedId) ?? null;

  if (access !== "ok") {
    return (
      <div className="staff-page">
        <div className="staff-gate">
          <QrCode size={34} />
          <h1>{t("Espace employé")}</h1>
          {access === "checking" && <p>{t("Vérification de votre compte…")}</p>}
          {access === "signed-out" && <p>{t("Connectez-vous avec votre compte employé pour encaisser les commandes.")}</p>}
          {access === "forbidden" && <p>{t("Cet espace est réservé aux employés MARCHA. Demandez à un administrateur de vous donner l'accès.")}</p>}
          <div className="staff-gate-actions">
            {access === "signed-out" && <a className="staff-button staff-button-dark" href="/compte">{t("Se connecter")}</a>}
            <button type="button" className="staff-button" onClick={onExit}><ArrowLeft size={15} /> {t("Retour au site")}</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="staff-page">
      <header className="staff-header">
        <button type="button" className="staff-icon-button" onClick={onExit} aria-label={t("Retour au site")}><ArrowLeft size={18} /></button>
        <div>
          <span className="staff-eyebrow">{t("Espace employé")}</span>
          <h1>{t("Encaissement")}{userName ? ` · ${userName}` : ""}</h1>
        </div>
        <NotificationBell t={t} pollMs={20000} />
        <button
          type="button"
          className="staff-icon-button"
          onClick={() => { void loadOrders(search.trim()); void loadSummary(); setHistoryKey((value) => value + 1); }}
          aria-label={t("Actualiser")}
        >
          <RefreshCw size={17} className={loading ? "staff-spin" : ""} />
        </button>
      </header>

      {summary && (
        <section className="staff-stats" aria-label={t("Aujourd'hui")}>
          <div className="staff-stat staff-stat-total">
            <span>{t("Aujourd'hui")}</span>
            <strong>{formatTnd(summary.walletTnd + summary.cashTnd + summary.cardTnd)}</strong>
            <small>{summary.walletCount + summary.cashCount + summary.cardCount} {t("paiements")}</small>
          </div>
          <div className="staff-stat"><span><Wallet size={14} /> {t("Crédit MARCHA")}</span><strong>{formatTnd(summary.walletTnd)}</strong><small>{summary.walletCount}</small></div>
          <div className="staff-stat"><span><Banknote size={14} /> {t("Espèces")}</span><strong>{formatTnd(summary.cashTnd)}</strong><small>{summary.cashCount}</small></div>
          <div className="staff-stat"><span><CreditCard size={14} /> {t("Carte")}</span><strong>{formatTnd(summary.cardTnd)}</strong><small>{summary.cardCount}</small></div>
        </section>
      )}

      <section className="staff-paypoint">
        <div className="staff-paypoint-qr">
          {payPoint ? <img src={payPoint.qrImage} alt={t("Mon QR code de paiement")} /> : <QrCode size={40} />}
        </div>
        <div className="staff-paypoint-body">
          <span className="staff-eyebrow">{t("Mon QR code de paiement")}</span>
          <strong>{t("Les clients scannent ce code ou touchent votre badge NFC pour payer avec leur crédit.")}</strong>
          {payPointError && <p className="staff-note staff-note-error">{payPointError}</p>}
          <div className="staff-paypoint-actions">
            <button type="button" className="staff-button staff-button-dark" onClick={() => setCharge({})} disabled={!payPoint}>
              <Plus size={16} /> {t("Nouvelle vente")}
            </button>
            <a className="staff-button" href="/caisse"><Store size={16} /> {t("Mode caisse boutique")}</a>
            {badgeMode === "write" && (
              <button type="button" className="staff-button" onClick={() => void programBadge()} disabled={!payPoint || nfc.state === "waiting"}>
                <Nfc size={16} /> {t("Programmer mon badge NFC")}
              </button>
            )}
            <button type="button" className="staff-button" onClick={printQr} disabled={!payPoint}><Printer size={16} /> {t("Imprimer")}</button>
          </div>
          {nfc.message && <p className={`staff-note ${nfc.state === "error" ? "staff-note-error" : ""}`}>{nfc.message}</p>}
          {badgeMode !== "write" && payPoint && (
            <div className="staff-badge-help">
              <p className="staff-note"><Nfc size={14} /> {badgeMode === "ios"
                ? t("Un iPhone ne peut pas servir de badge NFC, mais il peut programmer un autocollant NFC à coller au dos :")
                : t("Pour payer par NFC, programmez un autocollant NFC avec votre lien :")}</p>
              <ol>
                <li>{t("Installez une app gratuite d'écriture NFC, par exemple « NFC Tools ».")}</li>
                <li>
                  {t("Copiez votre lien de paiement :")}{" "}
                  <button type="button" className="staff-button staff-badge-copy" onClick={() => void copyBadgeLink()}>
                    {linkCopied ? t("Lien copié") : t("Copier le lien du badge")}
                  </button>
                  <code className="staff-badge-link">{payPoint.link}</code>
                </li>
                <li>{t("Dans l'app : Écrire, Ajouter un enregistrement, URL, collez le lien, puis Écrire.")}</li>
                <li>{badgeMode === "ios"
                  ? t("Approchez l'autocollant du haut de l'iPhone, puis collez-le au dos.")
                  : t("Approchez l'autocollant du téléphone, puis collez-le au dos ou sur le comptoir.")}</li>
              </ol>
              <p className="staff-note">{t("Le client paie en approchant son téléphone Android (app MARCHA Wallet) de l'autocollant.")}</p>
            </div>
          )}
        </div>
      </section>

      <div className="staff-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "orders"} className={tab === "orders" ? "active" : ""} onClick={() => setTab("orders")}>
          <Truck size={15} /> {t("Commandes")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "history"} className={tab === "history" ? "active" : ""} onClick={() => setTab("history")}>
          <History size={15} /> {t("Historique")}
        </button>
      </div>

      {tab === "history" && <StaffHistory key={historyKey} t={t} />}

      {tab === "orders" && <>
      <form className="staff-search" onSubmit={onSearch}>
        <Search size={16} />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Numéro de commande")} aria-label={t("Numéro de commande")} />
        <button type="submit" className="staff-button staff-button-dark">{t("Chercher")}</button>
      </form>

      {error && <p className="staff-error" role="alert">{error}</p>}
      {!loading && !error && orders.length === 0 && (
        <div className="staff-empty">
          <QrCode size={30} />
          <strong>{t(search.trim() ? "Aucune commande ne correspond à ce numéro." : "Aucune commande à encaisser pour l'instant.")}</strong>
          <span>{t("Les commandes passées par les clients sur le site apparaissent ici. Ouvrez-en une pour afficher son QR code de paiement.")}</span>
        </div>
      )}

      <ul className="staff-orders">
        {orders.map((order) => {
          const paid = order.payment?.status === "paid";
          return (
            <li key={order.id}>
              <button type="button" className="staff-order" onClick={() => setSelectedId(order.id)}>
                <div className="staff-order-main">
                  <strong>{order.orderNumber}</strong>
                  <span>{order.address ? `${order.address.recipient} · ${order.address.city}` : "—"}</span>
                  <span className="staff-order-status">
                    {t(statusLabels[order.status] ?? order.status)}
                    {order.delivery?.failedAt && order.status !== "delivered" && <em className="staff-order-failed"> · {t("Non livrée")}</em>}
                    {order.assignedToMe && <em className="staff-order-mine"> · {t("Pour moi")}</em>}
                  </span>
                </div>
                <div className="staff-order-side">
                  <strong>{formatTnd(order.totalTnd)}</strong>
                  <span className={`staff-badge ${paid ? "staff-badge-paid" : "staff-badge-due"}`}>{t(paid ? "Payée" : "À encaisser")}</span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      </>}

      {selected && (
        <OrderPaymentSheet
          order={selected}
          t={t}
          onClose={() => setSelectedId(null)}
          onUpdated={replaceOrder}
          onChargeByQr={() => {
            setCharge({ orderId: selected.id, orderNumber: selected.orderNumber });
            setSelectedId(null);
          }}
          canChargeByQr={Boolean(payPoint)}
        />
      )}
      {charge && payPoint && (
        <ChargeSheet
          t={t}
          payPoint={payPoint}
          orderId={charge.orderId}
          orderNumber={charge.orderNumber}
          onClose={() => setCharge(null)}
          onPaid={() => {
            if (charge.orderId) void loadOrders(search.trim());
            void loadSummary();
            setHistoryKey((value) => value + 1);
          }}
        />
      )}
    </div>
  );
}

function OrderPaymentSheet({ order, t, onClose, onUpdated, onChargeByQr, canChargeByQr }: {
  order: EmployeeOrder;
  t: Translate;
  onClose: () => void;
  onUpdated: (order: EmployeeOrder) => void;
  onChargeByQr: () => void;
  canChargeByQr: boolean;
}) {
  const [busy, setBusy] = useState<"" | "cash" | "card" | "delivered" | "failed">("");
  const [actionError, setActionError] = useState("");
  const [failing, setFailing] = useState(false);
  const [reason, setReason] = useState<(typeof deliveryReasonOptions)[number]["id"] | "">("");
  const [note, setNote] = useState("");
  const paid = order.payment?.status === "paid";
  const canDeliver = order.status !== "delivered" && order.status !== "cancelled";

  useEffect(() => {
    if (paid) return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const result = await apiRequest<{ order: EmployeeOrder }>(`/api/employee/orders/${order.id}`);
        if (!stopped && result.order.payment?.status === "paid") onUpdated(result.order);
      } catch { /* try again on the next tick */ }
    }, 4000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [order.id, paid, onUpdated]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const collect = async (method: "cash" | "card") => {
    setBusy(method);
    setActionError("");
    try {
      const result = await apiRequest<{ order: EmployeeOrder }>(`/api/employee/orders/${order.id}/collect`, {
        method: "POST",
        body: JSON.stringify({ method }),
      });
      onUpdated(result.order);
    } catch (reason) {
      setActionError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être enregistré."));
    } finally {
      setBusy("");
    }
  };

  const confirmDelivery = async (delivered: boolean) => {
    if (!delivered && !reason) {
      setActionError(t("Choisissez pourquoi la commande n'a pas été livrée."));
      return;
    }
    if (delivered && !paid && !window.confirm(t("Cette commande n'est pas encore payée. La marquer quand même comme livrée ?"))) return;
    setBusy(delivered ? "delivered" : "failed");
    setActionError("");
    try {
      const result = await apiRequest<{ order: EmployeeOrder }>(`/api/employee/orders/${order.id}/delivery`, {
        method: "POST",
        body: JSON.stringify(delivered ? { delivered: true } : { delivered: false, reason, note: note.trim() || undefined }),
      });
      onUpdated(result.order);
      setFailing(false);
      setReason("");
      setNote("");
    } catch (error) {
      setActionError(error instanceof Error ? error.message : t("La commande n'a pas pu être mise à jour."));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="staff-sheet-backdrop" onClick={onClose}>
      <section className="staff-sheet" role="dialog" aria-modal="true" aria-label={order.orderNumber} onClick={(event) => event.stopPropagation()}>
        <header className="staff-sheet-header">
          <div>
            <span className="staff-eyebrow">{t(statusLabels[order.status] ?? order.status)}</span>
            <h2>{order.orderNumber}</h2>
          </div>
          <button type="button" className="staff-icon-button" onClick={onClose} aria-label={t("Fermer")}><X size={18} /></button>
        </header>

        <p className="staff-amount">{formatTnd(order.totalTnd)}</p>
        {order.paymentPreference && !paid && (
          <p className="staff-preference">{t("Le client a choisi de payer par")} : <strong>{t(preferenceLabels[order.paymentPreference] ?? order.paymentPreference)}</strong></p>
        )}

        {paid ? (
          <PaymentSuccessAnimation
            title={t("Paiement reçu")}
            subtitle={`${t(methodLabel(order.payment?.collectedMethod ?? null))} · ${formatTime(order.payment?.collectedAt ?? null)}`}
          />
        ) : (
          <>
            <button type="button" className="pay-button staff-qr-charge" onClick={onChargeByQr} disabled={!canChargeByQr || Boolean(busy)}>
              <QrCode size={20} /> {t("Faire payer par QR / NFC (crédit client)")}
            </button>
            <p className="staff-note staff-or">{t("ou encaissez vous-même :")}</p>

            <div className="staff-collect">
              <button type="button" className="staff-button staff-button-dark" onClick={() => void collect("cash")} disabled={Boolean(busy)}>
                <Banknote size={17} /> {busy === "cash" ? t("Enregistrement…") : t("Encaissé en espèces")}
              </button>
              <button type="button" className="staff-button staff-button-dark" onClick={() => void collect("card")} disabled={Boolean(busy)}>
                <CreditCard size={17} /> {busy === "card" ? t("Enregistrement…") : t("Encaissé par carte")}
              </button>
            </div>
          </>
        )}

        {order.status === "delivered" && (
          <p className="staff-delivery-done"><Truck size={16} /> {t("Livrée")}{order.delivery?.deliveredAt ? ` · ${formatTime(order.delivery.deliveredAt)}` : ""}</p>
        )}
        {order.delivery?.failedAt && order.status !== "delivered" && (
          <p className="staff-note staff-note-error">
            {t("Dernière tentative non livrée")} · {formatTime(order.delivery.failedAt)} · {order.delivery.failureReason}
          </p>
        )}
        {canDeliver && !failing && (
          <div className="staff-delivery-actions">
            <button type="button" className="staff-button staff-deliver-ok" onClick={() => void confirmDelivery(true)} disabled={Boolean(busy)}>
              <Truck size={16} /> {busy === "delivered" ? t("Enregistrement…") : t("Livrée")}
            </button>
            <button type="button" className="staff-button staff-deliver-fail" onClick={() => { setFailing(true); setActionError(""); }} disabled={Boolean(busy)}>
              <X size={16} /> {t("Non livrée")}
            </button>
          </div>
        )}
        {canDeliver && failing && (
          <div className="staff-delivery-fail-form">
            <strong>{t("Pourquoi la commande n'a pas été livrée ?")}</strong>
            <div className="staff-chips">
              {deliveryReasonOptions.map((option) => (
                <button key={option.id} type="button" className={`staff-chip ${reason === option.id ? "is-selected" : ""}`} aria-pressed={reason === option.id} onClick={() => setReason(option.id)}>
                  {t(option.label)}
                </button>
              ))}
            </div>
            <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={160} placeholder={t("Précision (facultatif)")} aria-label={t("Précision (facultatif)")} />
            <div className="staff-delivery-actions">
              <button type="button" className="staff-button staff-deliver-fail" onClick={() => void confirmDelivery(false)} disabled={Boolean(busy) || !reason}>
                {busy === "failed" ? t("Enregistrement…") : t("Confirmer : non livrée")}
              </button>
              <button type="button" className="staff-button" onClick={() => { setFailing(false); setReason(""); }} disabled={Boolean(busy)}>{t("Annuler")}</button>
            </div>
          </div>
        )}

        {actionError && <p className="staff-error" role="alert">{actionError}</p>}

        {order.address && (
          <div className="staff-details">
            <strong>{order.address.recipient}</strong>
            <span>{order.address.street}, {order.address.city}</span>
            <a href={`tel:${order.address.phone}`}>{order.address.phone}</a>
          </div>
        )}
        <ul className="staff-items">
          {order.items.map((item) => (
            <li key={item.id}><span>{item.quantity} {item.unit} · {item.productName}</span><span>{formatTnd(item.lineTotalTnd)}</span></li>
          ))}
          <li><span>{t("Livraison")}</span><span>{formatTnd(order.deliveryFeeTnd)}</span></li>
        </ul>
      </section>
    </div>
  );
}

type PayPoint = { link: string; qrImage: string };

type DaySummary = {
  day: string;
  walletTnd: number; walletCount: number;
  cashTnd: number; cashCount: number;
  cardTnd: number; cardCount: number;
  cancelledCount: number;
};

type HistoryEntry = {
  id: string;
  kind: "request" | "payment";
  title: string;
  amountTnd: number;
  method: "wallet" | "cash" | "card" | null;
  status: string;
  at: string;
};

const historyStatus: Record<string, string> = {
  paid: "Payé",
  cancelled: "Annulé",
  expired: "Expiré",
  refunded: "Remboursé",
  pending: "En attente",
};

function StaffHistory({ t }: { t: Translate }) {
  const [entries, setEntries] = useState<HistoryEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<HistoryEntry | null>(null);

  const load = useCallback(async (before?: string) => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "20" });
      if (before) params.set("before", before);
      const result = await apiRequest<{ entries: HistoryEntry[]; nextBefore: string | null }>(`/api/employee/history?${params}`);
      setEntries((current) => before ? [...current, ...result.entries] : result.entries);
      setNextBefore(result.nextBefore);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("L'historique n'a pas pu être chargé."));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="staff-history">
      {error && <p className="staff-error" role="alert">{error}</p>}
      {!loading && !error && entries.length === 0 && (
        <div className="staff-empty">
          <History size={28} />
          <strong>{t("Aucun paiement pour l'instant.")}</strong>
          <span>{t("Vos ventes QR / NFC et les paiements encaissés en espèces ou par carte apparaîtront ici.")}</span>
        </div>
      )}
      <ul className="staff-history-list">
        {entries.map((entry) => (
          <li key={`${entry.kind}-${entry.id}`}>
            <button type="button" onClick={() => setReceipt(entry)} disabled={entry.status !== "paid" && entry.status !== "refunded"}>
              <span className={`staff-history-icon staff-history-${entry.method ?? "none"}`}>
                {entry.method === "cash" ? <Banknote size={16} /> : entry.method === "card" ? <CreditCard size={16} /> : <QrCode size={16} />}
              </span>
              <span className="staff-history-main">
                <strong>{entry.title}</strong>
                <small>{formatDateTime(entry.at)} · {t(receiptMethodLabel(entry.method))}</small>
              </span>
              <span className="staff-history-side">
                <strong className={entry.status === "paid" ? "" : "staff-history-muted"}>{formatTnd(entry.amountTnd)}</strong>
                <small className={`staff-history-status staff-history-status-${entry.status}`}>{t(historyStatus[entry.status] ?? entry.status)}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {loading && <div className="pay-skeleton"><span /><span /></div>}
      {nextBefore && !loading && (
        <button type="button" className="staff-button staff-more" onClick={() => void load(nextBefore)}>{t("Voir plus")}</button>
      )}
      {receipt && (
        <ReceiptModal url={`/api/employee/receipts/${receipt.kind}/${receipt.id}`} t={t} onClose={() => setReceipt(null)} />
      )}
    </section>
  );
}

type ChargeRequest = {
  id: string;
  amountTnd: number;
  description: string | null;
  status: "pending" | "paid" | "cancelled" | "expired";
  expired: boolean;
  expiresAt: string;
  payerFirstName?: string | null;
  method?: "wallet" | "cash" | "card" | null;
  customerChoice?: "cash" | "card" | null;
};

const collectedLabels: Record<string, string> = { wallet: "Crédit MARCHA", cash: "Espèces", card: "Carte bancaire (terminal)" };

function nfcSupported(): boolean {
  return typeof window !== "undefined" && "NDEFReader" in window;
}

/** Writes a link to an NFC badge or sticker (Chrome on Android only). */
async function writeNfcLink(link: string): Promise<void> {
  const Reader = (window as NdefWindow).NDEFReader;
  if (!Reader) throw new Error("NFC indisponible sur cet appareil.");
  await new Reader().write({ records: [{ recordType: "url", data: link }] });
}

function useCountdown(until: string | null): string {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [until]);
  if (!until) return "";
  const left = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}

const quickAmounts = [5, 10, 20, 50, 100];

/** Employee enters an amount (or uses an order total) and the customer pays with the employee's QR / NFC. */
function ChargeSheet({ t, payPoint, orderId, orderNumber, onClose, onPaid }: {
  t: Translate;
  payPoint: PayPoint;
  orderId?: string;
  orderNumber?: string;
  onClose: () => void;
  onPaid: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [request, setRequest] = useState<ChargeRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const countdown = useCountdown(request?.status === "pending" ? request.expiresAt : null);

  const create = useCallback(async (body: Record<string, unknown>) => {
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ request: ChargeRequest }>("/api/employee/payment-requests", {
        method: "POST",
        body: JSON.stringify(body),
      });
      setRequest(result.request);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le montant n'a pas pu être envoyé."));
    } finally {
      setBusy(false);
    }
  }, [t]);

  // For an order the amount is its total: start right away.
  useEffect(() => {
    if (orderId) void create({ orderId });
  }, [orderId, create]);

  // Watch for the customer's payment.
  useEffect(() => {
    if (!request || request.status !== "pending" || request.expired) return;
    let stopped = false;
    const timer = window.setInterval(async () => {
      try {
        const result = await apiRequest<{ request: ChargeRequest }>(`/api/employee/payment-requests/${request.id}`);
        if (stopped) return;
        setRequest(result.request);
        if (result.request.status === "paid") onPaid();
      } catch { /* try again on the next tick */ }
    }, 2500);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [request, onPaid]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!Number.isFinite(value) || value <= 0) {
      setError(t("Entrez un montant valide."));
      return;
    }
    void create({ amountTnd: value, description: description.trim() || undefined });
  };

  const cancel = async () => {
    if (request?.status === "pending") {
      await apiRequest(`/api/employee/payment-requests/${request.id}/cancel`, { method: "POST" }).catch(() => undefined);
    }
    onClose();
  };

  const restart = () => {
    setRequest(null);
    setError("");
    if (orderId) void create({ orderId });
  };

  const expired = request?.status === "expired" || (request?.status === "pending" && (request.expired || countdown === "0:00"));
  const [showReceipt, setShowReceipt] = useState(false);
  const [collecting, setCollecting] = useState<"" | "cash" | "card">("");

  // The customer paid in cash or by card on the terminal: the employee confirms it.
  const collect = async (method: "cash" | "card") => {
    if (!request) return;
    const label = method === "cash" ? t("espèces") : t("carte bancaire");
    if (!window.confirm(`${t("Confirmer avoir reçu")} ${formatTnd(request.amountTnd)} ${t("en")} ${label} ?`)) return;
    setCollecting(method);
    setError("");
    try {
      const result = await apiRequest<{ request: ChargeRequest }>(`/api/employee/payment-requests/${request.id}/collect`, {
        method: "POST",
        body: JSON.stringify({ method }),
      });
      setRequest(result.request);
      onPaid();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être enregistré."));
    } finally {
      setCollecting("");
    }
  };

  const collectButtons = (
    <div className="staff-collect staff-collect-manual">
      <button type="button" className="staff-button staff-button-dark" onClick={() => void collect("cash")} disabled={Boolean(collecting)}>
        <Banknote size={17} /> {collecting === "cash" ? t("Enregistrement…") : t("Espèces reçues")}
      </button>
      <button type="button" className="staff-button staff-button-dark" onClick={() => void collect("card")} disabled={Boolean(collecting)}>
        <CreditCard size={17} /> {collecting === "card" ? t("Enregistrement…") : t("Carte encaissée")}
      </button>
    </div>
  );

  return (
    <div className="staff-sheet-backdrop" onClick={() => void cancel()}>
      <section className="staff-sheet staff-charge" role="dialog" aria-modal="true" aria-label={t("Nouvelle vente")} onClick={(event) => event.stopPropagation()}>
        <header className="staff-sheet-header">
          <div>
            <span className="staff-eyebrow">{orderNumber ? `${t("Commande")} ${orderNumber}` : t("Nouvelle vente")}</span>
            <h2>{t("Paiement par QR / NFC")}</h2>
          </div>
          <button type="button" className="staff-icon-button" onClick={() => void cancel()} aria-label={t("Fermer")}><X size={18} /></button>
        </header>

        {!request && !orderId && (
          <form className="staff-charge-form" onSubmit={submit}>
            <label className="staff-charge-amount">
              <span>{t("Montant à encaisser")}</span>
              <div>
                <input
                  value={amount}
                  onChange={(event) => setAmount(event.target.value.replace(/[^0-9.,]/g, ""))}
                  inputMode="decimal"
                  placeholder="0,000"
                  autoFocus
                  aria-label={t("Montant à encaisser")}
                />
                <em>TND</em>
              </div>
            </label>
            <div className="staff-chips">
              {quickAmounts.map((value) => (
                <button key={value} type="button" className="staff-chip" onClick={() => setAmount(String(value))}>{value} TND</button>
              ))}
            </div>
            <label className="staff-charge-description">
              <span>{t("Description (facultatif)")}</span>
              <input value={description} onChange={(event) => setDescription(event.target.value)} maxLength={120} placeholder={t("Ex. : fruits et légumes")} />
            </label>
            <button type="submit" className="pay-button" disabled={busy || !amount}>
              {busy ? <><span className="pay-spinner" aria-hidden="true" /> {t("Envoi…")}</> : <><QrCode size={20} /> {t("Afficher le QR code")}</>}
            </button>
          </form>
        )}

        {!request && orderId && busy && <div className="pay-skeleton"><span /><span /></div>}

        {request?.status === "pending" && !expired && (
          <div className="staff-charge-waiting">
            <p className="staff-amount pay-amount">{formatTnd(request.amountTnd)}</p>
            {request.description && <p className="staff-charge-label">{request.description}</p>}
            <div className="staff-qr staff-qr-live">
              <img src={payPoint.qrImage} alt={t("Mon QR code de paiement")} />
            </div>
            <p className="staff-charge-hint"><QrCode size={15} /> {t("Le client scanne ce code")} · <Nfc size={15} /> {t("ou approche son téléphone de votre badge NFC")}</p>
            {request.customerChoice && (
              <p className="staff-preference" role="status">
                {request.customerChoice === "cash" ? <Banknote size={16} /> : <CreditCard size={16} />}{" "}
                {t(request.customerChoice === "cash" ? "Le client va payer en espèces." : "Le client va payer par carte sur votre terminal.")}
              </p>
            )}
            <div className="staff-charge-status">
              <span className="staff-pulse" aria-hidden="true" />
              <span>{t("En attente du paiement du client…")}</span>
              <span className="staff-countdown">{countdown}</span>
            </div>
            <p className="staff-note">{t("Pas assez de crédit ? Encaissez en espèces ou par carte :")}</p>
            {collectButtons}
            <button type="button" className="staff-button" onClick={() => void cancel()}>{t("Annuler")}</button>
          </div>
        )}

        {request?.status === "paid" && (
          <>
            <PaymentSuccessAnimation
              amount={formatTnd(request.amountTnd)}
              title={t("Paiement reçu")}
              subtitle={`${request.payerFirstName ? `${t("Payé par")} ${request.payerFirstName} · ` : ""}${t(collectedLabels[request.method ?? "wallet"])}`}
            />
            <div className="staff-collect">
              {!orderId && <button type="button" className="staff-button staff-button-dark" onClick={restart}><Plus size={16} /> {t("Nouvelle vente")}</button>}
              <button type="button" className="staff-button" onClick={() => setShowReceipt(true)}><ReceiptText size={16} /> {t("Reçu")}</button>
              <button type="button" className="staff-button" onClick={onClose}>{t("Fermer")}</button>
            </div>
            {showReceipt && <ReceiptModal url={`/api/employee/receipts/request/${request.id}`} t={t} onClose={() => setShowReceipt(false)} />}
          </>
        )}

        {(request?.status === "cancelled" || expired) && (
          <div className="staff-charge-ended">
            <p>{t(expired ? "Le délai de 15 minutes est dépassé." : "Ce paiement a été annulé.")}</p>
            {expired && <p className="staff-note">{t("Le client vous a déjà payé en espèces ou par carte ? Enregistrez-le :")}</p>}
            {expired && collectButtons}
            <button type="button" className="staff-button staff-button-dark" onClick={restart}>{t("Recommencer")}</button>
          </div>
        )}

        {error && <p className="staff-error" role="alert">{error}</p>}
      </section>
    </div>
  );
}

type PayPointView = {
  employeeFirstName: string;
  request: {
    id: string;
    amountTnd: number;
    description: string | null;
    expiresAt: string;
    customerChoice?: "cash" | "card" | null;
    items: { id: string; productName: string; unit: string; quantity: number; lineTotalTnd: number }[];
  } | null;
  watched?: { id: string; status: string; method: string | null; amountTnd: number } | null;
};

// Automatic payment: once the amount appears, it is paid after a short countdown
// the customer can cancel. Bigger amounts always need a tap on "Payer".
const autoPaySeconds = 2;
const autoPayMaxTnd = 200;
const autoPayStorageKey = "marcha-auto-pay";

/**
 * Pays automatically once `eligible` is true for `key` (one request or order),
 * after a short countdown the customer can stop. Never fires twice for the same key.
 */
function useAutoPay(eligible: boolean, key: string | null, pay: () => Promise<void>) {
  const [left, setLeft] = useState<number | null>(null);
  const [stoppedFor, setStoppedFor] = useState<string | null>(null);
  const payRef = useRef(pay);
  payRef.current = pay;
  const active = eligible && key !== null && stoppedFor !== key;
  useEffect(() => {
    if (!active || !key) {
      setLeft(null);
      return;
    }
    let remaining = autoPaySeconds;
    setLeft(remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(timer);
        setLeft(null);
        setStoppedFor(key);
        void payRef.current();
      } else {
        setLeft(remaining);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [active, key]);
  return { left, stop: () => { if (key) setStoppedFor(key); }, stoppedFor };
}

function AutoPayCountdown({ t, left, amountTnd, onPayNow, onCancel }: {
  t: Translate; left: number; amountTnd: number; onPayNow: () => void; onCancel: () => void;
}) {
  return (
    <div className="pay-auto" role="status" aria-live="polite">
      <div className="pay-auto-ring" style={{ "--pay-auto-progress": (autoPaySeconds - left + 1) / autoPaySeconds } as CSSProperties}>
        <span>{left}</span>
      </div>
      <strong>{t("Paiement automatique")} : {formatTnd(amountTnd)}</strong>
      <div className="pay-auto-actions">
        <button type="button" className="pay-button" onClick={onPayNow}>{t("Payer maintenant")}</button>
        <button type="button" className="staff-button" onClick={onCancel}>{t("Annuler")}</button>
      </div>
    </div>
  );
}

function readAutoPay(): boolean {
  try { return window.localStorage.getItem(autoPayStorageKey) !== "off"; } catch { return true; }
}

/** Customer page behind an employee's QR code / NFC badge. */
export function EmployeePayPage({ token, t, onExit }: { token: string; t: Translate; onExit: () => void }) {
  const [view, setView] = useState<PayPointView | null>(null);
  const [error, setError] = useState("");
  const [account, setAccount] = useState<"checking" | "signed-out" | "signed-in">("checking");
  const [balance, setBalance] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");
  const [paid, setPaid] = useState<{ amountTnd: number; balanceTnd: number; reference?: string } | null>(null);
  const [autoPay, setAutoPay] = useState(readAutoPay);
  // Customer chose to pay the employee in cash or by card: wait for the employee to confirm.
  const [handOver, setHandOver] = useState<{ requestId: string; method: "cash" | "card"; amountTnd: number } | null>(null);
  const [choosing, setChoosing] = useState<"" | "cash" | "card">("");
  const [paidInPerson, setPaidInPerson] = useState<{ method: string; amountTnd: number } | null>(null);
  const watchId = handOver?.requestId ?? null;

  useEffect(() => {
    if (paid || paidInPerson) return;
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const result = await apiRequest<PayPointView>(`/api/pay/employee/${encodeURIComponent(token)}${watchId ? `?watch=${encodeURIComponent(watchId)}` : ""}`);
        if (stopped) return;
        setView(result);
        setError("");
        const watched = result.watched;
        if (watched && watched.status === "paid" && watched.method && watched.method !== "wallet") {
          setPaidInPerson({ method: watched.method, amountTnd: watched.amountTnd });
          setHandOver(null);
          return;
        }
        if (watched && (watched.status === "cancelled" || watched.status === "expired")) setHandOver(null);
      } catch (reason) {
        if (stopped) return;
        if (reason instanceof ApiError && reason.status === 404) {
          setError(t("Ce QR code de paiement n'est pas valide."));
          return;
        }
        setError(t("Connexion perdue. Nouvelle tentative…"));
      }
      timer = window.setTimeout(load, 3000);
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [token, t, paid, paidInPerson, watchId]);

  useEffect(() => {
    apiRequest<{ balanceTnd: number }>("/api/customer/wallet")
      .then(({ balanceTnd }) => {
        setBalance(balanceTnd);
        setAccount("signed-in");
      })
      .catch(() => setAccount("signed-out"));
  }, []);

  const chooseInPerson = async (method: "cash" | "card") => {
    if (!view?.request) return;
    setChoosing(method);
    setPayError("");
    try {
      await apiRequest(`/api/pay/employee/${encodeURIComponent(token)}/requests/${view.request.id}/choice`, {
        method: "POST",
        body: JSON.stringify({ method }),
      });
      setHandOver({ requestId: view.request.id, method, amountTnd: view.request.amountTnd });
    } catch (reason) {
      setPayError(reason instanceof Error ? reason.message : t("Votre choix n'a pas pu être envoyé."));
    } finally {
      setChoosing("");
    }
  };

  const rechargeAccount = () => {
    try { window.sessionStorage.setItem("marcha-return-to", window.location.pathname); } catch { /* storage unavailable */ }
    window.location.assign("/compte#wallet");
  };

  const signInToPay = () => {
    try { window.sessionStorage.setItem("marcha-return-to", window.location.pathname); } catch { /* storage unavailable */ }
    window.location.assign("/compte");
  };

  const pay = async () => {
    if (!view?.request) return;
    setPaying(true);
    setPayError("");
    try {
      const result = await apiRequest<{ amountTnd: number; balanceTnd: number; reference?: string }>(
        `/api/pay/employee/${encodeURIComponent(token)}/requests/${view.request.id}/wallet`,
        { method: "POST" },
      );
      setPaid(result);
      setBalance(result.balanceTnd);
    } catch (reason) {
      setPayError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être effectué."));
    } finally {
      setPaying(false);
    }
  };

  const request = view?.request ?? null;
  const enough = request !== null && balance !== null && balance >= request.amountTnd;
  // Enough credit: pay by itself after a short countdown. A new amount restarts it;
  // "Annuler" stops it for this amount only.
  const autoEligible = Boolean(
    autoPay && request && account === "signed-in" && enough && !paid && !paying && !payError
      && !handOver && request.amountTnd <= autoPayMaxTnd,
  );
  const { left: autoLeft, stop: stopAutoPay } = useAutoPay(autoEligible, request?.id ?? null, pay);

  const toggleAutoPay = (enabled: boolean) => {
    setAutoPay(enabled);
    try { window.localStorage.setItem(autoPayStorageKey, enabled ? "on" : "off"); } catch { /* storage unavailable */ }
  };

  return (
    <div className="staff-page staff-receipt-page">
      <section className={`staff-receipt ${paid ? "is-paid" : ""}`}>
        <img className="staff-receipt-logo" src="/marcheo-wordmark.jpg" alt="MARCHA" />
        {!view && !error && <div className="pay-skeleton"><span /><span /><span /></div>}
        {error && !view && <p className="staff-error">{error}</p>}

        {paid && (
          <PaymentSuccessAnimation
            amount={formatTnd(paid.amountTnd)}
            title={t("Paiement réussi !")}
            subtitle={`${t("Nouveau solde")} : ${formatTnd(paid.balanceTnd)}${paid.reference ? ` · ${t("Reçu")} ${paid.reference}` : ""}`}
          />
        )}

        {paidInPerson && (
          <PaymentSuccessAnimation
            amount={formatTnd(paidInPerson.amountTnd)}
            title={t("Paiement reçu !")}
            subtitle={`${t(collectedLabels[paidInPerson.method] ?? paidInPerson.method)} · ${t("confirmé par")} ${view?.employeeFirstName ?? "MARCHA"}`}
          />
        )}

        {!paid && !paidInPerson && handOver && (
          <div className="pay-handover" role="status" aria-live="polite">
            <div className="pay-wait-orb" aria-hidden="true">{handOver.method === "cash" ? <Banknote size={30} /> : <CreditCard size={30} />}</div>
            <p className="staff-amount pay-amount">{formatTnd(handOver.amountTnd)}</p>
            <strong>
              {handOver.method === "cash"
                ? `${t("Donnez ce montant en espèces à")} ${view?.employeeFirstName ?? ""}`
                : `${t("Payez ce montant par carte sur le terminal de")} ${view?.employeeFirstName ?? ""}`}
            </strong>
            <span className="pay-handover-wait"><span className="staff-pulse" aria-hidden="true" /> {t("En attente de la confirmation de l'employé…")}</span>
            <button type="button" className="staff-button" onClick={() => setHandOver(null)}>{t("Changer de moyen de paiement")}</button>
          </div>
        )}

        {!paid && !paidInPerson && !handOver && view && !request && (
          <div className="pay-wait">
            <div className="pay-wait-orb" aria-hidden="true"><QrCode size={30} /></div>
            <strong>{t("Payer")} {view.employeeFirstName} · MARCHA</strong>
            <span>{t("En attente du montant… L'employé saisit le montant à payer.")}</span>
          </div>
        )}

        {!paid && !paidInPerson && !handOver && view && request && (
          <>
            <span className="staff-eyebrow">{t("Payer")} {view.employeeFirstName} · MARCHA</span>
            <p className="pay-amount-label">{request.description ?? t("Montant à payer")}</p>
            <p className="staff-amount pay-amount" key={request.id}>{formatTnd(request.amountTnd)}</p>
            {request.items.length > 0 && (
              <ul className="staff-items pay-items">
                {request.items.map((item, index) => (
                  <li key={item.id} style={{ animationDelay: `${0.05 * index}s` }}>
                    <span><b>{item.quantity} {item.unit}</b> {item.productName}</span>
                    <span>{formatTnd(item.lineTotalTnd)}</span>
                  </li>
                ))}
                <li className="staff-items-total"><span>{t("Total")}</span><span>{formatTnd(request.amountTnd)}</span></li>
              </ul>
            )}
            <div className="pay-actions">
              {account === "checking" && <div className="pay-skeleton pay-skeleton-button"><span /></div>}
              {account === "signed-out" && (
                <button type="button" className="pay-button" onClick={signInToPay}>{t("Se connecter pour payer avec mon crédit")}</button>
              )}
              {account === "signed-in" && (
                <>
                  <p className="pay-balance">{t("Mon crédit MARCHA")} : <strong>{balance === null ? "…" : formatTnd(balance)}</strong></p>
                  {autoLeft !== null ? (
                    <AutoPayCountdown t={t} left={autoLeft} amountTnd={request.amountTnd}
                      onPayNow={() => { stopAutoPay(); void pay(); }} onCancel={stopAutoPay} />
                  ) : (
                    <button type="button" className="pay-button" onClick={() => void pay()} disabled={paying || !enough}>
                      {paying ? <><span className="pay-spinner" aria-hidden="true" /> {t("Paiement en cours…")}</> : `${t("Payer")} ${formatTnd(request.amountTnd)}`}
                    </button>
                  )}
                  {request.amountTnd > autoPayMaxTnd && autoPay && (
                    <p className="staff-note">{t("Au-delà de 200 TND, confirmez le paiement vous-même.")}</p>
                  )}
                  <label className="pay-auto-toggle">
                    <input type="checkbox" checked={autoPay} onChange={(event) => toggleAutoPay(event.target.checked)} />
                    {t("Payer automatiquement après le scan")}
                  </label>
                  {!enough && balance !== null && (
                    <p className="staff-note staff-note-error">{t("Crédit insuffisant pour payer par QR / NFC.")}</p>
                  )}
                </>
              )}
              {(account === "signed-out" || (account === "signed-in" && balance !== null && !enough)) && (
                <div className="pay-alternatives">
                  <span className="pay-alternatives-title">{t(account === "signed-out" ? "Ou payez directement l'employé" : "Payez autrement")}</span>
                  <div className="pay-alternatives-grid">
                    <button type="button" className="pay-alt" onClick={() => void chooseInPerson("cash")} disabled={Boolean(choosing)}>
                      <Banknote size={22} /><strong>{t("Espèces")}</strong><small>{t("à l'employé")}</small>
                    </button>
                    <button type="button" className="pay-alt" onClick={() => void chooseInPerson("card")} disabled={Boolean(choosing)}>
                      <CreditCard size={22} /><strong>{t("Carte bancaire")}</strong><small>{t("sur son terminal")}</small>
                    </button>
                  </div>
                  {account === "signed-in" && (
                    <button type="button" className="pay-alt pay-alt-wide" onClick={rechargeAccount}>
                      <Wallet size={20} /><span><strong>{t("Recharger mon crédit")}</strong><small>{t("avec un code Ooredoo ou boutique, puis revenez payer")}</small></span>
                    </button>
                  )}
                  <div className="pay-alt pay-alt-wide is-soon" aria-disabled="true">
                    <CreditCard size={20} /><span><strong>{t("Recharge par carte bancaire en ligne")}</strong><small>{t("Bientôt disponible")}</small></span>
                  </div>
                </div>
              )}
              {payError && <p className="staff-error" role="alert">{payError}</p>}
            </div>
          </>
        )}
        <button type="button" className="staff-button" onClick={onExit}>{t("Découvrir MARCHA")}</button>
      </section>
    </div>
  );
}

const confettiColors = ["#1f6b4a", "#f5c518", "#e8573f", "#3b82f6", "#a855f7", "#22c55e"];
const confettiPieces = Array.from({ length: 18 }, (_, index) => ({
  angle: (360 / 18) * index + (index % 2 ? 8 : -8),
  distance: 70 + (index % 3) * 22,
  color: confettiColors[index % confettiColors.length],
  delay: (index % 4) * 0.04,
}));

/** Animated "payment complete" badge: drawn circle and check, ripples and confetti. */
export function PaymentSuccessAnimation({ title, subtitle, amount }: { title: string; subtitle?: string; amount?: string }) {
  useEffect(() => {
    // A short buzz on phones that support it.
    navigator.vibrate?.([30, 40, 70]);
  }, []);
  return (
    <div className="pay-success" role="status" aria-live="polite">
      <div className="pay-success-badge" aria-hidden="true">
        <span className="pay-ring pay-ring-1" />
        <span className="pay-ring pay-ring-2" />
        {confettiPieces.map((piece, index) => (
          <span
            key={index}
            className="pay-confetti"
            style={{
              "--angle": `${piece.angle}deg`,
              "--distance": `${piece.distance}px`,
              "--color": piece.color,
              animationDelay: `${0.55 + piece.delay}s`,
            } as CSSProperties}
          />
        ))}
        <svg className="pay-check" viewBox="0 0 52 52">
          <circle className="pay-check-circle" cx="26" cy="26" r="24" />
          <path className="pay-check-mark" d="M15 27.5l7 7 15-15" />
        </svg>
      </div>
      {amount && <p className="pay-success-amount">{amount}</p>}
      <strong className="pay-success-title">{title}</strong>
      {subtitle && <span className="pay-success-subtitle">{subtitle}</span>}
    </div>
  );
}

function methodLabel(method: string | null): string {
  if (method === "wallet") return "Crédit MARCHA (QR code)";
  if (method === "card") return "Par carte";
  return "En espèces";
}

export function PaymentReceipt({ token, t, onExit }: { token: string; t: Translate; onExit: () => void }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [account, setAccount] = useState<"checking" | "signed-out" | "signed-in">("checking");
  const [balance, setBalance] = useState<number | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");
  const [paidNow, setPaidNow] = useState<{ amountTnd: number; balanceTnd: number } | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const result = await apiRequest<{ receipt: Receipt }>(`/api/pay/${encodeURIComponent(token)}`);
        if (stopped) return;
        setReceipt(result.receipt);
        setError("");
        // Keep checking until the order is paid (by credit, cash or card).
        if (result.receipt.paymentStatus !== "paid") timer = window.setTimeout(load, 5000);
      } catch (reason) {
        if (stopped) return;
        const notFound = reason instanceof ApiError && reason.status === 404;
        setError(notFound ? t("Ce lien de paiement n'est pas valide.") : t("Le reçu n'a pas pu être chargé. Nouvelle tentative…"));
        if (!notFound) timer = window.setTimeout(load, 8000);
      }
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [token, t]);

  useEffect(() => {
    apiRequest<{ balanceTnd: number }>("/api/customer/wallet")
      .then(({ balanceTnd }) => {
        setBalance(balanceTnd);
        setAccount("signed-in");
      })
      .catch(() => setAccount("signed-out"));
  }, []);

  const signInToPay = () => {
    try { window.sessionStorage.setItem("marcha-return-to", window.location.pathname); } catch { /* storage unavailable */ }
    window.location.assign("/compte");
  };

  const payWithCredit = async () => {
    setPaying(true);
    setPayError("");
    try {
      const result = await apiRequest<{ amountTnd: number; balanceTnd: number }>(`/api/pay/${encodeURIComponent(token)}/wallet`, { method: "POST" });
      setPaidNow(result);
      setBalance(result.balanceTnd);
      setReceipt((current) => current && { ...current, paymentStatus: "paid", collectedMethod: "wallet", collectedAt: new Date().toISOString() });
    } catch (reason) {
      setPayError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être effectué."));
    } finally {
      setPaying(false);
    }
  };

  const paid = receipt?.paymentStatus === "paid";
  const cancelled = receipt?.orderStatus === "cancelled";
  const enough = receipt !== null && balance !== null && balance >= receipt.totalTnd;
  const [autoPay, setAutoPay] = useState(readAutoPay);
  const autoEligible = Boolean(
    autoPay && receipt && account === "signed-in" && enough && !paid && !cancelled && !paying && !payError
      && receipt.totalTnd <= autoPayMaxTnd,
  );
  const { left: autoLeft, stop: stopAutoPay } = useAutoPay(autoEligible, receipt?.orderNumber ?? null, payWithCredit);
  const toggleAutoPay = (enabled: boolean) => {
    setAutoPay(enabled);
    try { window.localStorage.setItem(autoPayStorageKey, enabled ? "on" : "off"); } catch { /* storage unavailable */ }
  };

  return (
    <div className="staff-page staff-receipt-page">
      <section className={`staff-receipt ${paid ? "is-paid" : ""}`}>
        <img className="staff-receipt-logo" src="/marcheo-wordmark.jpg" alt="MARCHA" />
        {!receipt && !error && <div className="pay-skeleton" aria-label={t("Chargement du reçu…")}><span /><span /><span /></div>}
        {error && !receipt && <p className="staff-error">{error}</p>}
        {receipt && (
          <>
            {paid ? (
              <PaymentSuccessAnimation
                amount={formatTnd(paidNow?.amountTnd ?? receipt.totalTnd)}
                title={t(paidNow ? "Paiement réussi !" : "Commande payée")}
                subtitle={paidNow
                  ? `${t("Nouveau solde")} : ${formatTnd(paidNow.balanceTnd)}`
                  : `${t(methodLabel(receipt.collectedMethod))} · ${formatTime(receipt.collectedAt)}`}
              />
            ) : (
              <>
                <span className="staff-eyebrow">{t("Commande")} {receipt.orderNumber}</span>
                <p className="pay-amount-label">{t("Montant à payer")}</p>
                <p className="staff-amount pay-amount">{formatTnd(receipt.totalTnd)}</p>
              </>
            )}

            <ul className="staff-items pay-items">
              {receipt.items.map((item, index) => (
                <li key={item.id} style={{ animationDelay: `${0.05 * index}s` }}>
                  <span><b>{item.quantity} {item.unit}</b> {item.productName}</span>
                  <span>{formatTnd(item.lineTotalTnd)}</span>
                </li>
              ))}
              <li><span>{t("Livraison")}</span><span>{formatTnd(receipt.deliveryFeeTnd)}</span></li>
              <li className="staff-items-total"><span>{t("Total")}</span><span>{formatTnd(receipt.totalTnd)}</span></li>
            </ul>

            {!paid && cancelled && <p className="staff-error">{t("Cette commande a été annulée.")}</p>}

            {!paid && !cancelled && (
              <div className="pay-actions">
                {account === "checking" && <div className="pay-skeleton pay-skeleton-button"><span /></div>}
                {account === "signed-out" && (
                  <>
                    <button type="button" className="pay-button" onClick={signInToPay}>{t("Se connecter pour payer avec mon crédit")}</button>
                    <p className="staff-note">{t("Ou réglez le livreur en espèces ou par carte.")}</p>
                  </>
                )}
                {account === "signed-in" && (
                  <>
                    <p className="pay-balance">{t("Mon crédit MARCHA")} : <strong>{balance === null ? "…" : formatTnd(balance)}</strong></p>
                    {autoLeft !== null ? (
                      <AutoPayCountdown t={t} left={autoLeft} amountTnd={receipt.totalTnd}
                        onPayNow={() => { stopAutoPay(); void payWithCredit(); }} onCancel={stopAutoPay} />
                    ) : (
                      <button type="button" className="pay-button" onClick={() => void payWithCredit()} disabled={paying || !enough}>
                        {paying
                          ? <><span className="pay-spinner" aria-hidden="true" /> {t("Paiement en cours…")}</>
                          : `${t("Payer")} ${formatTnd(receipt.totalTnd)}`}
                      </button>
                    )}
                    {receipt.totalTnd > autoPayMaxTnd && autoPay && enough && (
                      <p className="staff-note">{t("Au-delà de 200 TND, confirmez le paiement vous-même.")}</p>
                    )}
                    <label className="pay-auto-toggle">
                      <input type="checkbox" checked={autoPay} onChange={(event) => toggleAutoPay(event.target.checked)} />
                      {t("Payer automatiquement après le scan")}
                    </label>
                    {!enough && balance !== null && (
                      <p className="staff-note staff-note-error">{t("Crédit insuffisant. Rechargez avec un code dans « Mon compte » ou payez le livreur.")}</p>
                    )}
                    <p className="staff-note">{t("Ou réglez le livreur en espèces ou par carte.")}</p>
                  </>
                )}
                {payError && <p className="staff-error" role="alert">{payError}</p>}
              </div>
            )}
          </>
        )}
        <button type="button" className="staff-button" onClick={onExit}>{t("Découvrir MARCHA")}</button>
      </section>
    </div>
  );
}
