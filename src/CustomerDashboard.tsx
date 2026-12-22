import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDownLeft, ArrowRight, ArrowUpRight, Bell, CalendarDays, Check, CheckCheck, ChevronDown, Eye, EyeOff, Gift, KeyRound,
  LayoutDashboard, LogOut, MapPin, Package, PackageOpen, Pencil, Plus, QrCode, ReceiptText,
  RotateCcw, ScanLine, Settings, ShieldCheck, ShoppingBag, Ticket, Trash2, UserRound, Wallet,
} from "lucide-react";
import { ApiError, apiRequest } from "./api";
import { AppDownloadCard } from "./AppDownload";
import { QrScanner, ReceiptModal } from "./PaymentShared";
import "./customer-dashboard.css";

type Translate = (text: string) => string;

export type DashboardUser = {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  createdAt?: string | null;
  roles?: string[];
};

type Props = {
  t: Translate;
  language: "fr" | "ar";
  user: DashboardUser;
  onUserChange: (user: DashboardUser) => void;
  onLogout: () => void;
  loggingOut: boolean;
  showCatalog: () => void;
  message?: string;
};

type Tab = "overview" | "wallet" | "orders" | "notifications" | "settings";
const tabs: { id: Tab; label: string; icon: typeof Wallet }[] = [
  { id: "overview", label: "Aperçu", icon: LayoutDashboard },
  { id: "wallet", label: "Portefeuille", icon: Wallet },
  { id: "orders", label: "Commandes", icon: Package },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "settings", label: "Paramètres", icon: Settings },
];

type WalletTransaction = { id: string; type: string; amountTnd: number; balanceAfterTnd: number; reference: string | null; createdAt: string; counterpartName?: string | null; description?: string | null };

/** "4821739010" → "4821 7390 10". */
const formatAccountNumber = (value: string) => `${value.slice(0, 4)} ${value.slice(4, 8)} ${value.slice(8)}`;
type OrderItem = { id: string; productName: string; quantity: number; unit?: string | null; lineTotalTnd: number; imageUrl?: string | null };
type Order = {
  id: string; orderNumber: string; status: string; totalTnd: number; subtotalTnd: number; deliveryFeeTnd: number;
  createdAt: string; paymentPreference?: string | null; deliveredAt?: string | null; deliveryFailedAt?: string | null;
  items: OrderItem[]; payments: { status: string; provider?: string | null; amountTnd: number }[];
};
type NotificationEntry = { id: string; type: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string };
type Address = { id: string; label: string | null; recipient: string; phone: string; street: string; city: string; postalCode: string | null; region: string };

const walletTypes: Record<string, { label: string; group: "deposit" | "payment" | "refund"; icon: typeof Gift }> = {
  signup_bonus: { label: "Bonus de bienvenue", group: "deposit", icon: Gift },
  recharge_code: { label: "Recharge par code", group: "deposit", icon: Ticket },
  order_payment: { label: "Paiement de commande", group: "payment", icon: ShoppingBag },
  pos_payment: { label: "Paiement QR / NFC", group: "payment", icon: QrCode },
  order_refund: { label: "Remboursement", group: "refund", icon: RotateCcw },
  pos_refund: { label: "Remboursement QR / NFC", group: "refund", icon: RotateCcw },
  transfer_in: { label: "Crédit reçu", group: "deposit", icon: ArrowDownLeft },
  transfer_out: { label: "Crédit envoyé", group: "payment", icon: ArrowUpRight },
};
const walletFilters = [
  { id: "all", label: "Toutes" },
  { id: "deposit", label: "Dépôts" },
  { id: "payment", label: "Paiements" },
  { id: "refund", label: "Remboursements" },
] as const;

const orderStatusLabels: Record<string, string> = {
  pending: "En attente", confirmed: "Confirmée", preparing: "En préparation", ready: "Prête",
  out_for_delivery: "En livraison", delivered: "Livrée", cancelled: "Annulée",
};
const orderFilters = [
  { id: "all", label: "Toutes", statuses: null },
  { id: "pending", label: "En attente", statuses: ["pending"] },
  { id: "processing", label: "En cours", statuses: ["confirmed", "preparing", "ready", "out_for_delivery"] },
  { id: "delivered", label: "Livrées", statuses: ["delivered"] },
  { id: "cancelled", label: "Annulées", statuses: ["cancelled"] },
] as const;
const preferenceLabels: Record<string, string> = {
  wallet: "Crédit MARCHA", qr_nfc: "QR code / NFC", card_terminal: "Carte bancaire (terminal)", cash: "Espèces",
};

function readTab(): Tab {
  const hash = window.location.hash.replace("#", "");
  return tabs.some((tab) => tab.id === hash) ? hash as Tab : "overview";
}

function errorText(reason: unknown, fallback: string) {
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

export default function CustomerDashboard({ t, language, user, onUserChange, onLogout, loggingOut, showCatalog, message }: Props) {
  const locale = language === "ar" ? "ar-TN" : "fr-TN";
  const money = (value: number) => `${value.toLocaleString(locale, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} DT`;
  const date = (value: string, withTime = false) => new Date(value).toLocaleString(locale, withTime
    ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" }
    : { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Tunis" });

  const [tab, setTabState] = useState<Tab>(readTab);
  // Payer: camera (QR) or NFC, then the till's payment page.
  const [paying, setPaying] = useState(false);
  const setTab = (next: Tab) => {
    setTabState(next);
    window.history.replaceState(null, "", next === "overview" ? "/compte" : `/compte#${next}`);
  };

  // ---- Wallet (one request, shared by the overview and the wallet tab) ----
  const [balance, setBalance] = useState<number | null>(null);
  const [accountNumber, setAccountNumber] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [walletLoading, setWalletLoading] = useState(true);
  const [walletError, setWalletError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const loadWallet = async (before?: string) => {
    try {
      const params = new URLSearchParams({ limit: "15" });
      if (before) params.set("before", before);
      const result = await apiRequest<{ balanceTnd: number; accountNumber?: string | null; transactions: WalletTransaction[]; nextBefore?: string | null }>(`/api/customer/wallet?${params}`);
      setBalance(result.balanceTnd);
      setAccountNumber(result.accountNumber ?? null);
      setTransactions((current) => before ? [...current, ...result.transactions] : result.transactions);
      setNextBefore(result.nextBefore ?? null);
      setWalletError("");
    } catch (reason) {
      setWalletError(errorText(reason, t("Le crédit n'a pas pu être chargé.")));
    } finally {
      setWalletLoading(false);
    }
  };

  // ---- Orders ----
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const loadOrders = async () => {
    try {
      const result = await apiRequest<{ orders: Order[] }>("/api/customer/orders");
      setOrders(result.orders);
      setOrdersError("");
    } catch (reason) {
      setOrdersError(errorText(reason, t("Les commandes n'ont pas pu être chargées.")));
    } finally {
      setOrdersLoading(false);
    }
  };

  // ---- Notifications ----
  const [notifications, setNotifications] = useState<NotificationEntry[]>([]);
  const [unread, setUnread] = useState(0);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState("");
  const loadNotifications = async () => {
    try {
      const result = await apiRequest<{ notifications: NotificationEntry[]; unreadCount: number }>("/api/notifications");
      setNotifications(result.notifications);
      setUnread(result.unreadCount);
      setNotificationsError("");
    } catch (reason) {
      setNotificationsError(errorText(reason, t("Les notifications n'ont pas pu être chargées.")));
    } finally {
      setNotificationsLoading(false);
    }
  };
  const markRead = async (ids?: string[]) => {
    const now = new Date().toISOString();
    setNotifications((current) => current.map((entry) => !ids || ids.includes(entry.id) ? { ...entry, readAt: entry.readAt ?? now } : entry));
    setUnread((count) => ids ? Math.max(0, count - ids.length) : 0);
    await apiRequest("/api/notifications/read", { method: "POST", body: JSON.stringify(ids ? { ids } : {}) }).catch(() => undefined);
  };

  useEffect(() => {
    void loadWallet();
    void loadOrders();
    void loadNotifications();
    const onHash = () => setTabState(readTab());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const [focusRecharge, setFocusRecharge] = useState(0);
  const openRecharge = () => { setTab("wallet"); setFocusRecharge((value) => value + 1); };

  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase() || "M";
  const isStaff = user.roles?.includes("employee") || user.roles?.includes("admin");
  const membership = user.roles?.includes("admin") ? "Administrateur" : user.roles?.includes("employee") ? "Équipe MARCHA" : "Membre MARCHA";

  return (
    <section className="cd" dir={language === "ar" ? "rtl" : "ltr"}>
      <header className="cd-hero cd-enter">
        <div className="cd-hero-id">
          <div className="cd-avatar" aria-hidden="true">{initials}</div>
          <div className="cd-hero-text">
            <span className="cd-badge"><ShieldCheck size={13} /> {t(membership)}</span>
            <h1>{user.firstName} {user.lastName}</h1>
            <p>{user.email}</p>
            {user.createdAt && <p className="cd-since"><CalendarDays size={14} /> {t("Membre depuis le")} {date(user.createdAt)}</p>}
          </div>
        </div>
        <div className="cd-hero-actions">
          {isStaff && <a className="cd-btn cd-btn-ghost" href="/employe">{t("Espace employé")} <ArrowRight size={15} /></a>}
          <button type="button" className="cd-btn cd-btn-ghost" onClick={() => setTab("settings")}><Pencil size={15} /> {t("Modifier le profil")}</button>
          <button type="button" className="cd-btn cd-btn-dark" onClick={onLogout} disabled={loggingOut}><LogOut size={15} /> {t(loggingOut ? "Déconnexion…" : "Se déconnecter")}</button>
        </div>
      </header>

      {message && <p className="cd-alert" role="status">{message}</p>}

      <div className="cd-layout">
        <nav className="cd-nav" aria-label={t("Sections du compte")}>
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={`cd-nav-item${tab === id ? " is-active" : ""}`} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>
              <span className="cd-nav-icon"><Icon size={18} />{id === "notifications" && unread > 0 && <span className="cd-dot-count">{unread > 9 ? "9+" : unread}</span>}</span>
              <span className="cd-nav-label">{t(label)}</span>
            </button>
          ))}
        </nav>

        <div className="cd-content" key={tab}>
          {tab === "overview" && (
            <div className="cd-overview">
              <div className="cd-col">
                <WalletCard t={t} money={money} date={date} balance={balance} accountNumber={accountNumber} loading={walletLoading} error={walletError} transactions={transactions}
                  onPay={() => setPaying(true)} onRecharge={openRecharge} onHistory={() => setTab("wallet")} />
                <div className="cd-stats cd-enter">
                  <Stat label={t("Commandes")} value={ordersLoading ? "…" : String(orders.length)} />
                  <Stat label={t("En cours")} value={ordersLoading ? "…" : String(orders.filter((order) => !["delivered", "cancelled"].includes(order.status)).length)} />
                  <Stat label={t("Livrées")} value={ordersLoading ? "…" : String(orders.filter((order) => order.status === "delivered").length)} />
                </div>
                <AppDownloadCard t={t} />
                <Card title={t("Activité récente")} action={transactions.length > 0 ? { label: t("Tout voir"), onClick: () => setTab("wallet") } : undefined}>
                  <TransactionList t={t} money={money} date={date} loading={walletLoading} items={transactions.slice(0, 4)} />
                </Card>
              </div>
              <div className="cd-col">
                <Card title={t("Commandes récentes")} action={orders.length > 0 ? { label: t("Tout voir"), onClick: () => setTab("orders") } : undefined}>
                  <OrderList t={t} money={money} date={date} loading={ordersLoading} error={ordersError} orders={orders.slice(0, 3)} showCatalog={showCatalog} compact />
                </Card>
                <Card title={t("Notifications")} action={{ label: t("Tout voir"), onClick: () => setTab("notifications") }}>
                  <NotificationList t={t} date={date} loading={notificationsLoading} error={notificationsError} items={notifications.slice(0, 3)} onRead={markRead} />
                </Card>
              </div>
            </div>
          )}

          {tab === "wallet" && (
            <WalletTab t={t} money={money} date={date} balance={balance} accountNumber={accountNumber} loading={walletLoading} error={walletError} transactions={transactions}
              nextBefore={nextBefore} loadingMore={loadingMore} focusRecharge={focusRecharge}
              onLoadMore={async () => { if (!nextBefore) return; setLoadingMore(true); await loadWallet(nextBefore); setLoadingMore(false); }}
              onRecharged={() => { void loadWallet(); void loadNotifications(); }} onRecharge={openRecharge} onPay={() => setPaying(true)} />
          )}

          {tab === "orders" && <OrdersTab t={t} money={money} date={date} loading={ordersLoading} error={ordersError} orders={orders} showCatalog={showCatalog} />}

          {tab === "notifications" && (
            <Card title={t("Centre de notifications")} action={unread > 0 ? { label: t("Tout marquer comme lu"), onClick: () => void markRead() } : undefined}>
              <NotificationList t={t} date={date} loading={notificationsLoading} error={notificationsError} items={notifications} onRead={markRead} />
            </Card>
          )}

          {tab === "settings" && <SettingsTab t={t} user={user} onUserChange={onUserChange} />}
        </div>
      </div>
      {paying && <QrScanner t={t} purpose="till" onClose={() => setPaying(false)} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

type Money = (value: number) => string;
type DateFormat = (value: string, withTime?: boolean) => string;

function Card({ title, action, children, className = "" }: { title: string; action?: { label: string; onClick: () => void }; children: ReactNode; className?: string }) {
  return (
    <section className={`cd-card cd-enter ${className}`}>
      <div className="cd-card-head">
        <h2>{title}</h2>
        {action && <button type="button" className="cd-link" onClick={action.onClick}>{action.label} <ArrowRight size={14} className="cd-flip" /></button>}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return <div className="cd-stat"><strong>{value}</strong><span>{label}</span></div>;
}

function Skeleton({ rows = 3 }: { rows?: number }) {
  return <div className="cd-skeleton" aria-hidden="true">{Array.from({ length: rows }, (_, index) => <span key={index} />)}</div>;
}

function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="cd-empty">
      <div className="cd-empty-icon">{icon}</div>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  );
}

function WalletCard({ t, money, date, balance, accountNumber, loading, error, transactions, onPay, onRecharge, onHistory }: {
  t: Translate; money: Money; date: DateFormat; balance: number | null; accountNumber: string | null; loading: boolean; error: string;
  transactions: WalletTransaction[]; onPay: () => void; onRecharge: () => void; onHistory: () => void;
}) {
  const [hidden, setHidden] = useState(() => { try { return window.localStorage.getItem("marcha-hide-balance") === "1"; } catch { return false; } });
  const toggle = () => {
    setHidden((value) => {
      try { window.localStorage.setItem("marcha-hide-balance", value ? "0" : "1"); } catch { /* storage unavailable */ }
      return !value;
    });
  };
  const last = transactions[0];
  const recent = last ? Date.now() - new Date(last.createdAt).getTime() < 7 * 24 * 3600 * 1000 : false;
  return (
    <section className="cd-wallet cd-enter" aria-label={t("Portefeuille MARCHA")}>
      <div className="cd-wallet-top">
        <span className="cd-wallet-brand"><Wallet size={16} /> MARCHA Wallet</span>
        <button type="button" className="cd-wallet-eye" onClick={toggle} aria-label={t(hidden ? "Afficher le solde" : "Masquer le solde")} aria-pressed={hidden}>
          {hidden ? <Eye size={17} /> : <EyeOff size={17} />}
        </button>
      </div>
      <div className="cd-wallet-balance">
        {loading ? <span className="cd-wallet-loading" aria-label={t("Chargement…")} /> : error && balance === null
          ? <span className="cd-wallet-error">{error}</span>
          : <strong className={hidden ? "is-hidden" : "is-shown"} aria-live="polite">{hidden ? "•••••• DT" : money(balance ?? 0)}</strong>}
        <span>{t("Solde disponible")}</span>
        {accountNumber && <span className="cd-wallet-account">{t("N° de compte")} <b>{formatAccountNumber(accountNumber)}</b></span>}
      </div>
      <div className="cd-wallet-actions">
        <button type="button" className="cd-btn cd-btn-white" onClick={onPay}><ScanLine size={16} /> {t("Payer")}</button>
        <button type="button" className="cd-btn cd-btn-glass" onClick={onRecharge}><Plus size={16} /> {t("Recharger")}</button>
        <button type="button" className="cd-btn cd-btn-glass" onClick={onHistory}><ReceiptText size={16} /> {t("Transactions")}</button>
      </div>
      <p className="cd-wallet-activity">
        <span className={`cd-pulse${recent ? " is-live" : ""}`} aria-hidden="true" />
        {last ? `${t("Dernière activité")} : ${date(last.createdAt, true)}` : t("Aucune activité pour l'instant")}
      </p>
    </section>
  );
}

function TransactionList({ t, money, date, loading, items, onOpen }: {
  t: Translate; money: Money; date: DateFormat; loading: boolean; items: WalletTransaction[]; onOpen?: (id: string) => void;
}) {
  if (loading) return <Skeleton rows={4} />;
  if (!items.length) return <Empty icon={<ReceiptText size={22} />} title={t("Aucune transaction")} text={t("Vos recharges et paiements apparaîtront ici.")} />;
  return (
    <ul className="cd-tx-list">
      {items.map((item) => {
        const meta = walletTypes[item.type];
        const Icon = meta?.icon ?? ReceiptText;
        const credit = item.amountTnd >= 0;
        const content = (
          <>
            <span className={`cd-tx-icon ${credit ? "is-credit" : "is-debit"}`}><Icon size={17} /></span>
            <span className="cd-tx-main">
              <strong>{t(meta?.label ?? item.type)}</strong>
              <span>{date(item.createdAt, true)}{item.description ? ` · ${item.description}` : item.reference && item.type !== "recharge_code" ? ` · ${item.reference}` : ""}</span>
            </span>
            <span className="cd-tx-side">
              <strong className={credit ? "cd-plus" : "cd-minus"}>{credit ? "+" : "−"}{money(Math.abs(item.amountTnd))}</strong>
              <span className="cd-chip">{t(credit ? "Crédit" : "Débit")}</span>
            </span>
          </>
        );
        return <li key={item.id}>{onOpen ? <button type="button" className="cd-tx" onClick={() => onOpen(item.id)} aria-label={`${t("Voir le reçu")} — ${t(meta?.label ?? item.type)}`}>{content}</button> : <div className="cd-tx">{content}</div>}</li>;
      })}
    </ul>
  );
}

function WalletTab({ t, money, date, balance, accountNumber, loading, error, transactions, nextBefore, loadingMore, focusRecharge, onLoadMore, onRecharged, onRecharge, onPay }: {
  t: Translate; money: Money; date: DateFormat; balance: number | null; accountNumber: string | null; loading: boolean; error: string; transactions: WalletTransaction[];
  nextBefore: string | null; loadingMore: boolean; focusRecharge: number; onLoadMore: () => void; onRecharged: () => void; onRecharge: () => void; onPay: () => void;
}) {
  const [filter, setFilter] = useState<(typeof walletFilters)[number]["id"]>("all");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [failure, setFailure] = useState("");
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  // Came from a QR / NFC payment page without enough credit: offer to go back after recharging.
  const [returnTo, setReturnTo] = useState<string | null>(() => {
    try {
      const target = window.sessionStorage.getItem("marcha-return-to");
      return target && /^\/payer\/(?:e\/)?[A-Za-z0-9_-]+$/.test(target) ? target : null;
    } catch { return null; }
  });
  const goBackToPayment = () => {
    if (!returnTo) return;
    try { window.sessionStorage.removeItem("marcha-return-to"); } catch { /* storage unavailable */ }
    setReturnTo(null);
    window.location.assign(returnTo);
  };

  useEffect(() => {
    if (!focusRecharge) return;
    inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    inputRef.current?.focus({ preventScroll: true });
  }, [focusRecharge]);

  const visible = useMemo(() => filter === "all" ? transactions : transactions.filter((item) => walletTypes[item.type]?.group === filter), [filter, transactions]);

  const redeem = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setSuccess("");
    setFailure("");
    try {
      const result = await apiRequest<{ amountTnd: number; balanceTnd: number }>("/api/customer/wallet/redeem", { method: "POST", body: JSON.stringify({ code }) });
      setSuccess(`${t("Recharge réussie")} : +${money(result.amountTnd)}`);
      setCode("");
      onRecharged();
    } catch (reason) {
      setFailure(errorText(reason, t("Le code n'a pas pu être utilisé.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cd-wallet-tab">
      <div className="cd-wallet-grid">
        <WalletCard t={t} money={money} date={date} balance={balance} accountNumber={accountNumber} loading={loading} error={error} transactions={transactions}
          onPay={onPay} onRecharge={onRecharge} onHistory={() => document.getElementById("cd-history")?.scrollIntoView({ behavior: "smooth" })} />
        <Card title={t("Recharger mon portefeuille")}>
          <p className="cd-muted">{t("Entrez le code acheté dans un point Ooredoo ou une boutique partenaire.")}</p>
          <form className="cd-redeem" onSubmit={redeem}>
            <label className="cd-label" htmlFor="cd-code">{t("Code de recharge")}</label>
            <div className="cd-redeem-row">
              <input ref={inputRef} id="cd-code" className="cd-input cd-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX" maxLength={20} autoComplete="off" inputMode="text" required />
              <button className="cd-btn cd-btn-primary" type="submit" disabled={busy || code.trim().length < 12}>{t(busy ? "Vérification…" : "Recharger")}</button>
            </div>
          </form>
          {success && <p className="cd-success" role="status"><span className="cd-success-check"><Check size={14} /></span>{success}</p>}
          {failure && <p className="cd-error" role="alert">{failure}</p>}
          {returnTo && (
            <button type="button" className="cd-btn cd-btn-primary cd-return" onClick={goBackToPayment}>
              <QrCode size={16} /> {t("Revenir au paiement")}
            </button>
          )}
        </Card>
      </div>

      <section className="cd-card cd-enter" id="cd-history">
        <div className="cd-card-head"><h2>{t("Historique des transactions")}</h2></div>
        <div className="cd-filters" role="tablist" aria-label={t("Filtrer les transactions")}>
          {walletFilters.map((item) => (
            <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} className={`cd-filter${filter === item.id ? " is-active" : ""}`} onClick={() => setFilter(item.id)}>{t(item.label)}</button>
          ))}
        </div>
        {error && !loading && <p className="cd-error" role="alert">{error}</p>}
        <TransactionList t={t} money={money} date={date} loading={loading} items={visible} onOpen={setReceiptId} />
        {nextBefore && (
          <button type="button" className="cd-btn cd-btn-ghost cd-more" onClick={onLoadMore} disabled={loadingMore}>
            {t(loadingMore ? "Chargement…" : "Charger plus")}
          </button>
        )}
      </section>
      {receiptId && <ReceiptModal url={`/api/customer/wallet/transactions/${receiptId}/receipt`} t={t} onClose={() => setReceiptId(null)} />}
    </div>
  );
}

function paymentState(order: Order): { label: string; tone: "ok" | "wait" | "off" } {
  const payment = order.payments[0];
  if (payment?.status === "paid") return { label: "Payée", tone: "ok" };
  if (payment?.status === "refunded") return { label: "Remboursée", tone: "off" };
  if (order.status === "cancelled") return { label: "Non payée", tone: "off" };
  return { label: "Paiement à la livraison", tone: "wait" };
}

function deliveryTone(status: string) {
  if (status === "delivered") return "ok";
  if (status === "cancelled") return "off";
  return "wait";
}

function OrderList({ t, money, date, loading, error, orders, showCatalog, compact = false }: {
  t: Translate; money: Money; date: DateFormat; loading: boolean; error: string; orders: Order[]; showCatalog: () => void; compact?: boolean;
}) {
  const [open, setOpen] = useState<string | null>(null);
  if (loading) return <Skeleton rows={compact ? 3 : 4} />;
  if (error) return <p className="cd-error" role="alert">{error}</p>;
  if (!orders.length) {
    return <Empty icon={<PackageOpen size={24} />} title={t("Aucune commande pour l'instant")} text={t("Découvrez les produits frais de nos producteurs et passez votre première commande.")}
      action={<button type="button" className="cd-btn cd-btn-primary" onClick={showCatalog}>{t("Voir le catalogue")} <ArrowRight size={15} className="cd-flip" /></button>} />;
  }
  return (
    <div className="cd-orders">
      {orders.map((order) => {
        const pay = paymentState(order);
        const shown = order.items.slice(0, 4);
        const extra = order.items.length - shown.length;
        const expanded = open === order.id;
        return (
          <article key={order.id} className={`cd-order${expanded ? " is-open" : ""}`}>
            <div className="cd-order-head">
              <div>
                <strong className="cd-order-number">{order.orderNumber}</strong>
                <span className="cd-muted">{date(order.createdAt)}</span>
              </div>
              <strong className="cd-order-total">{money(order.totalTnd)}</strong>
            </div>
            <div className="cd-order-body">
              <div className="cd-thumbs" aria-label={`${order.items.length} ${t("articles")}`}>
                {shown.map((item) => item.imageUrl
                  ? <img key={item.id} src={item.imageUrl} alt={item.productName} loading="lazy" />
                  : <span key={item.id} className="cd-thumb-fallback" title={item.productName}>{item.productName.charAt(0)}</span>)}
                {extra > 0 && <span className="cd-thumb-more">+{extra}</span>}
              </div>
              <div className="cd-order-badges">
                <span className={`cd-status is-${pay.tone}`}>{t(pay.label)}</span>
                <span className={`cd-status is-${deliveryTone(order.status)}`}>{t(orderStatusLabels[order.status] ?? order.status)}</span>
              </div>
            </div>
            {!compact && (
              <>
                <button type="button" className="cd-order-toggle" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : order.id)}>
                  {t(expanded ? "Masquer les détails" : "Voir les détails")} <ChevronDown size={15} />
                </button>
                {expanded && (
                  <div className="cd-order-details">
                    <ul>
                      {order.items.map((item) => (
                        <li key={item.id}><span>{item.productName} <em>× {item.quantity}{item.unit ? ` ${item.unit}` : ""}</em></span><span>{money(item.lineTotalTnd)}</span></li>
                      ))}
                    </ul>
                    <dl>
                      <div><dt>{t("Sous-total")}</dt><dd>{money(order.subtotalTnd)}</dd></div>
                      <div><dt>{t("Livraison")}</dt><dd>{order.deliveryFeeTnd > 0 ? money(order.deliveryFeeTnd) : t("Offerte")}</dd></div>
                      {order.paymentPreference && <div><dt>{t("Mode de paiement choisi")}</dt><dd>{t(preferenceLabels[order.paymentPreference] ?? order.paymentPreference)}</dd></div>}
                      {order.deliveredAt && <div><dt>{t("Livrée le")}</dt><dd>{date(order.deliveredAt, true)}</dd></div>}
                      <div className="cd-total-row"><dt>{t("Total")}</dt><dd>{money(order.totalTnd)}</dd></div>
                    </dl>
                  </div>
                )}
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}

function OrdersTab({ t, money, date, loading, error, orders, showCatalog }: {
  t: Translate; money: Money; date: DateFormat; loading: boolean; error: string; orders: Order[]; showCatalog: () => void;
}) {
  const [filter, setFilter] = useState<(typeof orderFilters)[number]["id"]>("all");
  const active = orderFilters.find((item) => item.id === filter)!;
  const visible = active.statuses ? orders.filter((order) => (active.statuses as readonly string[]).includes(order.status)) : orders;
  return (
    <section className="cd-card cd-enter">
      <div className="cd-card-head"><h2>{t("Mes commandes")}</h2></div>
      <div className="cd-filters" role="tablist" aria-label={t("Filtrer les commandes")}>
        {orderFilters.map((item) => {
          const count = item.statuses ? orders.filter((order) => (item.statuses as readonly string[]).includes(order.status)).length : orders.length;
          return (
            <button key={item.id} type="button" role="tab" aria-selected={filter === item.id} className={`cd-filter${filter === item.id ? " is-active" : ""}`} onClick={() => setFilter(item.id)}>
              {t(item.label)} {!loading && <span className="cd-filter-count">{count}</span>}
            </button>
          );
        })}
      </div>
      {!loading && !error && orders.length > 0 && visible.length === 0
        ? <p className="cd-muted cd-pad">{t("Aucune commande dans cette catégorie.")}</p>
        : <OrderList t={t} money={money} date={date} loading={loading} error={error} orders={visible} showCatalog={showCatalog} />}
    </section>
  );
}

function notificationIcon(type: string) {
  if (type.includes("refund")) return RotateCcw;
  if (type.includes("recharge") || type.includes("wallet")) return Wallet;
  if (type.includes("pay")) return Check;
  if (type.includes("order") || type.includes("deliver")) return Package;
  return Bell;
}

function NotificationList({ t, date, loading, error, items, onRead }: {
  t: Translate; date: DateFormat; loading: boolean; error: string; items: NotificationEntry[]; onRead: (ids?: string[]) => void;
}) {
  if (loading) return <Skeleton rows={3} />;
  if (error) return <p className="cd-error" role="alert">{error}</p>;
  if (!items.length) return <Empty icon={<Bell size={22} />} title={t("Aucune notification")} text={t("Les mises à jour de commandes et de paiements apparaîtront ici.")} />;
  return (
    <ul className="cd-notif-list">
      {items.map((item) => {
        const Icon = notificationIcon(item.type);
        return (
          <li key={item.id} className={item.readAt ? "" : "is-unread"}>
            <span className="cd-notif-icon"><Icon size={16} /></span>
            <div className="cd-notif-main">
              <strong>{item.title}</strong>
              {item.body && <p>{item.body}</p>}
              <span className="cd-muted">{date(item.createdAt, true)}</span>
            </div>
            {!item.readAt && (
              <button type="button" className="cd-icon-btn" onClick={() => onRead([item.id])} aria-label={t("Marquer comme lu")} title={t("Marquer comme lu")}>
                <CheckCheck size={16} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function SettingsTab({ t, user, onUserChange }: { t: Translate; user: DashboardUser; onUserChange: (user: DashboardUser) => void }) {
  return (
    <div className="cd-settings">
      <ProfileForm t={t} user={user} onUserChange={onUserChange} />
      <PasswordForm t={t} />
      <AddressBook t={t} />
    </div>
  );
}

function ProfileForm({ t, user, onUserChange }: { t: Translate; user: DashboardUser; onUserChange: (user: DashboardUser) => void }) {
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState("");
  const [failure, setFailure] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true); setSuccess(""); setFailure("");
    try {
      const result = await apiRequest<{ user: DashboardUser }>("/api/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ firstName: values.get("firstName"), lastName: values.get("lastName"), phone: String(values.get("phone") ?? "").replace(/\s+/g, "") }),
      });
      onUserChange(result.user);
      setSuccess(t("Vos informations ont été enregistrées."));
    } catch (reason) {
      setFailure(reason instanceof ApiError && reason.status === 400 ? t("Vérifiez les champs : le téléphone doit être un numéro tunisien.") : errorText(reason, t("L'enregistrement a échoué.")));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={t("Informations personnelles")}>
      <form className="cd-form" onSubmit={submit}>
        <div className="cd-form-row">
          <label className="cd-field"><span className="cd-label">{t("Prénom")}</span><input className="cd-input" name="firstName" defaultValue={user.firstName} maxLength={80} required autoComplete="given-name" /></label>
          <label className="cd-field"><span className="cd-label">{t("Nom")}</span><input className="cd-input" name="lastName" defaultValue={user.lastName} maxLength={80} required autoComplete="family-name" /></label>
        </div>
        <label className="cd-field"><span className="cd-label">{t("Adresse e-mail")}</span><input className="cd-input" value={user.email} readOnly aria-describedby="cd-email-note" /></label>
        <p className="cd-hint" id="cd-email-note">{t("L'adresse e-mail sert à vous connecter et ne peut pas être modifiée ici.")}</p>
        <label className="cd-field"><span className="cd-label">{t("Téléphone tunisien (facultatif)")}</span><input className="cd-input" name="phone" type="tel" defaultValue={user.phone ?? ""} placeholder="+216 20 000 000" autoComplete="tel" /></label>
        <div className="cd-form-foot">
          <button type="submit" className="cd-btn cd-btn-primary" disabled={busy}><UserRound size={15} /> {t(busy ? "Enregistrement…" : "Enregistrer")}</button>
          {success && <p className="cd-success" role="status"><span className="cd-success-check"><Check size={14} /></span>{success}</p>}
          {failure && <p className="cd-error" role="alert">{failure}</p>}
        </div>
      </form>
    </Card>
  );
}

function PasswordForm({ t }: { t: Translate }) {
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [success, setSuccess] = useState("");
  const [failure, setFailure] = useState("");
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const currentPassword = String(values.get("current"));
    const newPassword = String(values.get("next"));
    setSuccess(""); setFailure("");
    if (newPassword !== String(values.get("confirm"))) { setFailure(t("Les deux nouveaux mots de passe ne correspondent pas.")); return; }
    if (newPassword.length < 12) { setFailure(t("Le nouveau mot de passe doit contenir au moins 12 caractères.")); return; }
    setBusy(true);
    try {
      await apiRequest("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) });
      form.reset();
      setSuccess(t("Mot de passe modifié."));
    } catch (reason) {
      setFailure(errorText(reason, t("Le mot de passe n'a pas pu être modifié.")));
    } finally {
      setBusy(false);
    }
  };
  const type = visible ? "text" : "password";
  return (
    <Card title={t("Mot de passe")}>
      <form className="cd-form" onSubmit={submit}>
        <label className="cd-field"><span className="cd-label">{t("Mot de passe actuel")}</span><input className="cd-input" name="current" type={type} autoComplete="current-password" required /></label>
        <div className="cd-form-row">
          <label className="cd-field"><span className="cd-label">{t("Nouveau mot de passe")}</span><input className="cd-input" name="next" type={type} autoComplete="new-password" minLength={12} required /></label>
          <label className="cd-field"><span className="cd-label">{t("Confirmer")}</span><input className="cd-input" name="confirm" type={type} autoComplete="new-password" minLength={12} required /></label>
        </div>
        <label className="cd-check"><input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} /> {t("Afficher les mots de passe")}</label>
        <div className="cd-form-foot">
          <button type="submit" className="cd-btn cd-btn-primary" disabled={busy}><KeyRound size={15} /> {t(busy ? "Vérification…" : "Changer le mot de passe")}</button>
          {success && <p className="cd-success" role="status"><span className="cd-success-check"><Check size={14} /></span>{success}</p>}
          {failure && <p className="cd-error" role="alert">{failure}</p>}
        </div>
      </form>
    </Card>
  );
}

function AddressBook({ t }: { t: Translate }) {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiRequest<{ addresses: Address[] }>("/api/customer/addresses")
      .then((result) => setAddresses(result.addresses))
      .catch((reason: unknown) => setFailure(errorText(reason, t("Les adresses n'ont pas pu être chargées."))))
      .finally(() => setLoading(false));
  }, []);

  const remove = async (id: string) => {
    if (!window.confirm(t("Supprimer cette adresse ?"))) return;
    setFailure("");
    try {
      await apiRequest(`/api/customer/addresses/${encodeURIComponent(id)}`, { method: "DELETE" });
      setAddresses((current) => current.filter((address) => address.id !== id));
    } catch (reason) {
      setFailure(reason instanceof ApiError && reason.status >= 500
        ? t("Cette adresse est utilisée par une commande et ne peut pas être supprimée.")
        : errorText(reason, t("La suppression a échoué.")));
    }
  };

  const add = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setBusy(true); setFailure("");
    try {
      const body: Record<string, string> = { recipient: values.recipient, phone: values.phone.replace(/\s+/g, ""), street: values.street, city: values.city, region: values.region || "Tunis" };
      if (values.label) body.label = values.label;
      if (values.postalCode) body.postalCode = values.postalCode;
      const result = await apiRequest<{ address: Address }>("/api/customer/addresses", { method: "POST", body: JSON.stringify(body) });
      setAddresses((current) => [result.address, ...current]);
      setAdding(false);
    } catch (reason) {
      setFailure(reason instanceof ApiError && reason.status === 400 ? t("Vérifiez les champs : le téléphone doit être un numéro tunisien.") : errorText(reason, t("L'adresse n'a pas pu être enregistrée.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title={t("Adresses de livraison")} action={adding ? undefined : { label: t("Ajouter"), onClick: () => setAdding(true) }}>
      {loading ? <Skeleton rows={2} /> : addresses.length === 0 && !adding
        ? <Empty icon={<MapPin size={22} />} title={t("Aucune adresse")} text={t("Ajoutez une adresse pour commander plus vite.")} />
        : (
          <ul className="cd-addresses">
            {addresses.map((address) => (
              <li key={address.id}>
                <span className="cd-tx-icon is-credit"><MapPin size={16} /></span>
                <div>
                  <strong>{address.label || address.recipient}</strong>
                  <span>{address.recipient} · {address.phone}</span>
                  <span>{address.street}, {address.city}{address.postalCode ? ` ${address.postalCode}` : ""} — {address.region}</span>
                </div>
                <button type="button" className="cd-icon-btn" onClick={() => void remove(address.id)} aria-label={t("Supprimer l'adresse")}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      {adding && (
        <form className="cd-form cd-address-form" onSubmit={add}>
          <div className="cd-form-row">
            <label className="cd-field"><span className="cd-label">{t("Libellé (facultatif)")}</span><input className="cd-input" name="label" maxLength={80} placeholder={t("Maison, bureau…")} /></label>
            <label className="cd-field"><span className="cd-label">{t("Destinataire")}</span><input className="cd-input" name="recipient" minLength={2} maxLength={160} required autoComplete="name" /></label>
          </div>
          <div className="cd-form-row">
            <label className="cd-field"><span className="cd-label">{t("Téléphone")}</span><input className="cd-input" name="phone" type="tel" required placeholder="+216 20 000 000" autoComplete="tel" /></label>
            <label className="cd-field"><span className="cd-label">{t("Rue")}</span><input className="cd-input" name="street" minLength={3} maxLength={240} required autoComplete="street-address" /></label>
          </div>
          <div className="cd-form-row cd-form-row-3">
            <label className="cd-field"><span className="cd-label">{t("Ville")}</span><input className="cd-input" name="city" minLength={2} maxLength={100} required /></label>
            <label className="cd-field"><span className="cd-label">{t("Code postal")}</span><input className="cd-input" name="postalCode" maxLength={20} inputMode="numeric" /></label>
            <label className="cd-field"><span className="cd-label">{t("Gouvernorat")}</span><input className="cd-input" name="region" defaultValue="Tunis" minLength={2} maxLength={100} required /></label>
          </div>
          <div className="cd-form-foot">
            <button type="submit" className="cd-btn cd-btn-primary" disabled={busy}>{t(busy ? "Enregistrement…" : "Enregistrer l'adresse")}</button>
            <button type="button" className="cd-btn cd-btn-ghost" onClick={() => setAdding(false)}>{t("Annuler")}</button>
          </div>
        </form>
      )}
      {failure && <p className="cd-error" role="alert">{failure}</p>}
    </Card>
  );
}
