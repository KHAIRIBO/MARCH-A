import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Download, KeyRound, Plus, Printer, QrCode, ReceiptText, RefreshCw, Undo2 } from "lucide-react";
import { apiRequest } from "./api";
import { formatPrice } from "./data";
import { ReceiptModal } from "./PaymentShared";

type PanelProps = { onError: (message: string) => void; onNotice: (message: string) => void };

type Employee = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  isActive: boolean;
  createdAt: string;
  actions: number;
  lastActivityAt: string | null;
  collectedTnd: number;
};

type ActivityEntry = {
  id: string;
  actorUserId: string;
  actorName: string;
  actorRole: string;
  action: string;
  summary: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
};

type RechargeCode = {
  id: string;
  codeHint: string;
  amountTnd: number;
  channel: "ooredoo" | "boutique";
  batchLabel: string | null;
  status: "active" | "redeemed" | "disabled";
  redeemedBy: string | null;
  redeemedAt: string | null;
  createdAt: string;
  revealable?: boolean;
};

const actionLabels: Record<string, string> = {
  payment_link_created: "QR code",
  payment_collected: "Encaissement",
  qr_wallet_payment: "Paiement QR (crédit)",
  pay_point_payment: "Paiement QR / NFC",
  payment_request_created: "Montant QR / NFC",
  payment_request_cancelled: "Montant annulé",
  order_delivered: "Livraison",
  delivery_failed: "⚠ Non livrée",
  order_status_changed: "Statut commande",
  employee_created: "Employé créé",
  employee_role_granted: "Rôle employé",
  employee_role_removed: "Rôle employé",
  employee_deactivated: "Compte désactivé",
  employee_reactivated: "Compte réactivé",
  wallet_settings_updated: "Bonus",
  recharge_codes_created: "Codes créés",
  recharge_code_disabled: "Code désactivé",
  recharge_code_revealed: "Code affiché en entier",
  recharge_redeemed: "Recharge",
  staff_login: "Connexion",
  payment_failed: "Paiement refusé",
  recharge_failed: "Recharge refusée",
  suspicious_activity: "⚠ Activité suspecte",
  order_assigned: "Assignation",
  employee_password_reset: "Mot de passe",
  employee_qr_regenerated: "Nouveau QR",
  pos_refund: "Remboursement QR",
};

const alertActions = new Set(["suspicious_activity", "payment_failed", "recharge_failed"]);

const codeStatusLabels: Record<RechargeCode["status"], string> = {
  active: "Disponible",
  redeemed: "Utilisé",
  disabled: "Désactivé",
};

function formatDateTime(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short" });
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function AdminEmployeesPanel({ onError, onNotice, onShowActivity }: PanelProps & { onShowActivity: (employeeId: string) => void }) {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "" });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ employees: Employee[] }>("/api/admin/employees");
      setEmployees(result.employees);
    } catch (error) {
      onError(messageOf(error, "Les employés n’ont pas pu être chargés."));
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      await apiRequest("/api/admin/employees", { method: "POST", body: JSON.stringify(draft) });
      onNotice(`Compte employé créé pour ${draft.firstName} ${draft.lastName}. Donnez-lui son e-mail et son mot de passe : il se connecte depuis « Mon compte ».`);
      setDraft({ firstName: "", lastName: "", email: "", phone: "", password: "" });
      await load();
    } catch (error) {
      onError(messageOf(error, "Le compte employé n’a pas pu être créé."));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (employee: Employee) => {
    try {
      await apiRequest(`/api/admin/employees/${employee.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !employee.isActive }) });
      onNotice(employee.isActive ? "Compte employé désactivé." : "Compte employé réactivé.");
      await load();
    } catch (error) {
      onError(messageOf(error, "Le compte n’a pas pu être modifié."));
    }
  };

  const resetPassword = async (employee: Employee) => {
    const password = window.prompt(`Nouveau mot de passe pour ${employee.firstName} ${employee.lastName} (10 caractères minimum) :`);
    if (password === null) return;
    if (password.length < 10) {
      onError("Le mot de passe doit contenir au moins 10 caractères.");
      return;
    }
    try {
      await apiRequest(`/api/admin/employees/${employee.id}/reset-password`, { method: "POST", body: JSON.stringify({ password }) });
      onNotice(`Mot de passe de ${employee.firstName} changé. Communiquez-le lui en personne.`);
    } catch (error) {
      onError(messageOf(error, "Le mot de passe n’a pas pu être changé."));
    }
  };

  const regenerateQr = async (employee: Employee) => {
    const confirmed = window.confirm(`Remplacer le QR code de paiement de ${employee.firstName} ?\n\nL’ancien QR code imprimé et le badge NFC cesseront de fonctionner immédiatement. Un paiement en attente sera annulé.`);
    if (!confirmed) return;
    try {
      await apiRequest(`/api/admin/employees/${employee.id}/regenerate-qr`, { method: "POST" });
      onNotice(`Nouveau QR code créé pour ${employee.firstName}. Il apparaît dans son espace /employe : à réimprimer et à reprogrammer sur le badge NFC.`);
    } catch (error) {
      onError(messageOf(error, "Le QR code n’a pas pu être remplacé."));
    }
  };

  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <div><h2>Employés</h2><p>Créez les comptes des livreurs et caissiers. Ils encaissent depuis l’espace /employe.</p></div>
      </div>
      <form className="admin-zone-form" onSubmit={create}>
        <label>Prénom<input value={draft.firstName} onChange={(event) => setDraft({ ...draft, firstName: event.target.value })} required maxLength={80} /></label>
        <label>Nom<input value={draft.lastName} onChange={(event) => setDraft({ ...draft, lastName: event.target.value })} required maxLength={80} /></label>
        <label>E-mail<input type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} required /></label>
        <label>Téléphone (facultatif)<input type="tel" value={draft.phone} onChange={(event) => setDraft({ ...draft, phone: event.target.value })} placeholder="+216 20 000 000" pattern="(?:\+216)?[24579][0-9]{7}" /></label>
        <label>Mot de passe (10 caractères min.)<input type="text" value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} required minLength={10} maxLength={128} autoComplete="new-password" /></label>
        <button className="admin-primary" disabled={saving}><Plus size={16} /> {saving ? "Création…" : "Créer le compte employé"}</button>
      </form>
      {loading ? <p className="admin-loading">Chargement…</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Nom</th><th>E-mail</th><th>Téléphone</th><th>Actions</th><th>Encaissé</th><th>Dernière activité</th><th>Compte</th><th /></tr></thead>
            <tbody>
              {employees.length === 0 && <tr><td colSpan={8}>Aucun employé pour l’instant.</td></tr>}
              {employees.map((employee) => (
                <tr key={employee.id}>
                  <td>{employee.firstName} {employee.lastName}</td>
                  <td>{employee.email}</td>
                  <td>{employee.phone ?? "—"}</td>
                  <td>{employee.actions}</td>
                  <td>{formatPrice(employee.collectedTnd)}</td>
                  <td>{formatDateTime(employee.lastActivityAt)}</td>
                  <td><button className="admin-text-button" onClick={() => void toggleActive(employee)}>{employee.isActive ? "Désactiver" : "Réactiver"}</button></td>
                  <td className="admin-row-actions">
                    <button className="admin-text-button" onClick={() => onShowActivity(employee.id)}>Voir l’activité</button>
                    <button className="admin-text-button" onClick={() => void resetPassword(employee)}><KeyRound size={13} /> Mot de passe</button>
                    <button className="admin-text-button danger" onClick={() => void regenerateQr(employee)}><QrCode size={13} /> Nouveau QR</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function AdminActivityPanel({ onError, initialActorId = "" }: PanelProps & { initialActorId?: string }) {
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [actorId, setActorId] = useState(initialActorId);
  const [role, setRole] = useState<"" | "employee" | "admin" | "customer">("");
  const [alertsOnly, setAlertsOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => { setActorId(initialActorId); }, [initialActorId]);

  useEffect(() => {
    apiRequest<{ employees: Employee[] }>("/api/admin/employees")
      .then((result) => setEmployees(result.employees))
      .catch(() => { /* the filter list is optional */ });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (actorId) params.set("actorId", actorId);
      if (role) params.set("role", role);
      if (alertsOnly) params.set("alerts", "1");
      const result = await apiRequest<{ activity: ActivityEntry[] }>(`/api/admin/activity?${params}`);
      setEntries(result.activity);
    } catch (error) {
      onError(messageOf(error, "Le journal n’a pas pu être chargé."));
    } finally {
      setLoading(false);
    }
  }, [actorId, role, alertsOnly, onError]);

  useEffect(() => { void load(); }, [load]);

  return (
    <section className="admin-panel">
      <div className="admin-panel-heading">
        <div><h2>Journal d’activité</h2><p>Tout ce que font les employés et les administrateurs : encaissements, livraisons, codes, comptes…</p></div>
        <button className="admin-secondary" onClick={() => void load()}><RefreshCw size={14} /> Actualiser</button>
      </div>
      <div className="admin-staff-filters">
        <label>Personne
          <select value={actorId} onChange={(event) => setActorId(event.target.value)}>
            <option value="">Tout le monde</option>
            {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName}</option>)}
          </select>
        </label>
        <label>Rôle
          <select value={role} onChange={(event) => setRole(event.target.value as typeof role)}>
            <option value="">Tous</option>
            <option value="employee">Employés</option>
            <option value="admin">Administrateurs</option>
            <option value="customer">Clients</option>
          </select>
        </label>
        <label className="admin-checkbox-label">
          <input type="checkbox" checked={alertsOnly} onChange={(event) => setAlertsOnly(event.target.checked)} />
          <AlertTriangle size={14} /> Alertes seulement
        </label>
      </div>
      {loading ? <p className="admin-loading">Chargement…</p> : (
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Date</th><th>Personne</th><th>Rôle</th><th>Action</th><th>Détail</th></tr></thead>
            <tbody>
              {entries.length === 0 && <tr><td colSpan={5}>Aucune activité enregistrée.</td></tr>}
              {entries.map((entry) => (
                <tr key={entry.id} className={alertActions.has(entry.action) ? "admin-row-alert" : undefined}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actorName}</td>
                  <td>{entry.actorRole === "admin" ? "Admin" : entry.actorRole === "employee" ? "Employé" : "Client"}</td>
                  <td>{actionLabels[entry.action] ?? entry.action}</td>
                  <td>{entry.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="admin-muted">Les 300 dernières actions sont affichées.</p>
    </section>
  );
}

export function AdminWalletPanel({ onError, onNotice }: PanelProps) {
  const [bonus, setBonus] = useState("1000");
  const [savingBonus, setSavingBonus] = useState(false);
  const [codes, setCodes] = useState<RechargeCode[]>([]);
  const [statusFilter, setStatusFilter] = useState<"" | RechargeCode["status"]>("");
  const [draft, setDraft] = useState({ count: "20", amountTnd: "10", channel: "ooredoo" as RechargeCode["channel"], batchLabel: "" });
  const [generating, setGenerating] = useState(false);
  const [generated, setGenerated] = useState<{ codes: string[]; amountTnd: number; channel: string; batchLabel: string } | null>(null);
  const [canReveal, setCanReveal] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [revealing, setRevealing] = useState<string | null>(null);

  const reveal = async (code: RechargeCode) => {
    if (revealed[code.id]) {
      setRevealed(({ [code.id]: _hidden, ...rest }) => rest);
      return;
    }
    setRevealing(code.id);
    try {
      const result = await apiRequest<{ code: string }>(`/api/admin/recharge-codes/${code.id}/reveal`, { method: "POST" });
      setRevealed((current) => ({ ...current, [code.id]: result.code }));
    } catch (error) {
      onError(messageOf(error, "Le code n’a pas pu être affiché."));
    } finally {
      setRevealing(null);
    }
  };

  const copyCode = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      onNotice(`Code ${value} copié.`);
    } catch {
      onError("La copie a échoué : sélectionnez le code à la main.");
    }
  };

  const loadCodes = useCallback(async () => {
    try {
      const params = statusFilter ? `?status=${statusFilter}` : "";
      const result = await apiRequest<{ codes: RechargeCode[]; canReveal?: boolean }>(`/api/admin/recharge-codes${params}`);
      setCodes(result.codes);
      setCanReveal(Boolean(result.canReveal));
    } catch (error) {
      onError(messageOf(error, "Les codes n’ont pas pu être chargés."));
    }
  }, [statusFilter, onError]);

  useEffect(() => {
    apiRequest<{ signupBonusTnd: number }>("/api/admin/wallet-settings")
      .then((result) => setBonus(String(result.signupBonusTnd)))
      .catch((error: unknown) => onError(messageOf(error, "Le bonus n’a pas pu être chargé.")));
  }, [onError]);

  useEffect(() => { void loadCodes(); }, [loadCodes]);

  const saveBonus = async (event: FormEvent) => {
    event.preventDefault();
    setSavingBonus(true);
    try {
      const result = await apiRequest<{ signupBonusTnd: number }>("/api/admin/wallet-settings", {
        method: "PUT",
        body: JSON.stringify({ signupBonusTnd: Number(bonus) }),
      });
      onNotice(`Bonus de bienvenue : ${formatPrice(result.signupBonusTnd)} pour chaque nouveau compte.`);
    } catch (error) {
      onError(messageOf(error, "Le bonus n’a pas pu être enregistré."));
    } finally {
      setSavingBonus(false);
    }
  };

  const generate = async (event: FormEvent) => {
    event.preventDefault();
    setGenerating(true);
    try {
      const result = await apiRequest<{ codes: string[]; amountTnd: number; channel: string; batchLabel: string }>("/api/admin/recharge-codes", {
        method: "POST",
        body: JSON.stringify({ ...draft, count: Number(draft.count), amountTnd: Number(draft.amountTnd) }),
      });
      setGenerated(result);
      onNotice(`${result.codes.length} code(s) créés. Téléchargez-les ou imprimez-les maintenant : ils ne seront plus affichés ensuite.`);
      await loadCodes();
    } catch (error) {
      onError(messageOf(error, "Les codes n’ont pas pu être créés."));
    } finally {
      setGenerating(false);
    }
  };

  const disable = async (code: RechargeCode) => {
    try {
      await apiRequest(`/api/admin/recharge-codes/${code.id}`, { method: "PATCH", body: JSON.stringify({ status: "disabled" }) });
      onNotice(`Code …${code.codeHint} désactivé.`);
      await loadCodes();
    } catch (error) {
      onError(messageOf(error, "Le code n’a pas pu être désactivé."));
    }
  };

  const downloadCsv = () => {
    if (!generated) return;
    const rows = [["code", "montant_tnd", "canal", "lot"], ...generated.codes.map((code) => [code, generated.amountTnd.toFixed(3), generated.channel, generated.batchLabel])];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `codes-marcha-${generated.channel}-${generated.amountTnd}tnd-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const printTickets = () => {
    if (!generated) return;
    const ticket = (code: string) => `<div class="t"><b>MARCHA</b><span>Crédit ${generated.amountTnd.toFixed(3)} TND</span><code>${code}</code><small>Entrez ce code dans « Mon compte » sur MARCHA</small></div>`;
    const popup = window.open("", "_blank", "width=800,height=900");
    if (!popup) {
      onError("Autorisez les fenêtres pop-up pour imprimer les tickets.");
      return;
    }
    popup.document.write(`<!doctype html><html><head><title>Codes MARCHA</title><style>
      body{font-family:system-ui,sans-serif;margin:16px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
      .t{border:1px dashed #555;padding:12px;display:flex;flex-direction:column;gap:6px;break-inside:avoid;text-align:center}
      code{font-size:17px;font-weight:700;letter-spacing:.08em}small{color:#555;font-size:10px}
    </style></head><body>${generated.codes.map(ticket).join("")}</body></html>`);
    popup.document.close();
    popup.focus();
    popup.print();
  };

  const totals = codes.reduce((sum, code) => {
    sum[code.status] += code.amountTnd;
    return sum;
  }, { active: 0, redeemed: 0, disabled: 0 });

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-heading"><div><h2>Bonus de bienvenue</h2><p>Crédit offert à chaque nouveau compte client à l’inscription. Mettez 0 pour l’arrêter.</p></div></div>
        <form className="admin-zone-form" onSubmit={saveBonus}>
          <label>Montant (TND)<input type="number" min="0" max="100000" step="0.001" value={bonus} onChange={(event) => setBonus(event.target.value)} required /></label>
          <button className="admin-primary" disabled={savingBonus}>{savingBonus ? "Enregistrement…" : "Enregistrer le bonus"}</button>
        </form>
      </section>

      <section className="admin-panel">
        <div className="admin-panel-heading"><div><h2>Codes de recharge</h2><p>Codes vendus dans les points Ooredoo et les boutiques. Le client les saisit dans « Mon compte » pour créditer son solde.</p></div></div>
        <form className="admin-zone-form" onSubmit={generate}>
          <label>Nombre de codes<input type="number" min="1" max="500" value={draft.count} onChange={(event) => setDraft({ ...draft, count: event.target.value })} required /></label>
          <label>Montant par code (TND)<input type="number" min="0.001" max="10000" step="0.001" value={draft.amountTnd} onChange={(event) => setDraft({ ...draft, amountTnd: event.target.value })} required /></label>
          <label>Canal de vente
            <select value={draft.channel} onChange={(event) => setDraft({ ...draft, channel: event.target.value as RechargeCode["channel"] })}>
              <option value="ooredoo">Ooredoo (points de vente / distributeurs)</option>
              <option value="boutique">Boutique</option>
            </select>
          </label>
          <label>Nom du lot (facultatif)<input value={draft.batchLabel} onChange={(event) => setDraft({ ...draft, batchLabel: event.target.value })} maxLength={80} placeholder="Ooredoo Tunis – décembre" /></label>
          <button className="admin-primary" disabled={generating}><Plus size={16} /> {generating ? "Création…" : "Créer les codes"}</button>
        </form>

        {generated && (
          <div className="admin-generated-codes">
            <p><strong>{generated.codes.length} code(s) de {formatPrice(generated.amountTnd)}</strong> : enregistrez-les maintenant, ils ne pourront plus être affichés.</p>
            <div className="admin-generated-actions">
              <button className="admin-secondary" onClick={downloadCsv}><Download size={14} /> Télécharger (CSV)</button>
              <button className="admin-secondary" onClick={printTickets}><Printer size={14} /> Imprimer les tickets</button>
              <button className="admin-text-button" onClick={() => setGenerated(null)}>Masquer</button>
            </div>
            <ul>{generated.codes.map((code) => <li key={code}><code>{code}</code></li>)}</ul>
          </div>
        )}

        <div className="admin-staff-filters">
          <label>Statut
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
              <option value="">Tous</option>
              <option value="active">Disponibles</option>
              <option value="redeemed">Utilisés</option>
              <option value="disabled">Désactivés</option>
            </select>
          </label>
          <p className="admin-muted">Disponibles : {formatPrice(totals.active)} · Utilisés : {formatPrice(totals.redeemed)}</p>
        </div>
        <p className="admin-muted">
          {canReveal
            ? "« Voir le code » affiche le code complet des codes créés depuis l’activation. Chaque affichage est noté dans l’activité. Les codes plus anciens n’existent qu’en …XXXX."
            : "Le serveur n’a pas de clé RECHARGE_CODE_KEY : les codes complets ne sont affichés qu’à la création. Ajoutez la clé dans .env (ou sur Vercel), puis redémarrez le serveur."}
        </p>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead><tr><th>Code</th><th>Montant</th><th>Canal</th><th>Lot</th><th>Statut</th><th>Utilisé par</th><th>Créé le</th><th /></tr></thead>
            <tbody>
              {codes.length === 0 && <tr><td colSpan={8}>Aucun code.</td></tr>}
              {codes.map((code) => (
                <tr key={code.id}>
                  <td className="admin-code-cell">
                    {revealed[code.id]
                      ? <><code className="admin-full-code">{revealed[code.id]}</code><button className="admin-text-button" onClick={() => void copyCode(revealed[code.id])}>Copier</button></>
                      : <span title={code.revealable ? undefined : "Code créé avant l’enregistrement des codes complets : seuls les 4 derniers caractères existent."}>…{code.codeHint}{canReveal && !code.revealable && <small className="admin-code-old"> ancien</small>}</span>}
                    {code.revealable && (
                      <button className="admin-text-button" onClick={() => void reveal(code)} disabled={revealing === code.id}>
                        {revealing === code.id ? "…" : revealed[code.id] ? "Masquer" : "Voir le code"}
                      </button>
                    )}
                  </td>
                  <td>{formatPrice(code.amountTnd)}</td>
                  <td>{code.channel === "ooredoo" ? "Ooredoo" : "Boutique"}</td>
                  <td>{code.batchLabel ?? "—"}</td>
                  <td>{codeStatusLabels[code.status]}</td>
                  <td>{code.redeemedBy ? `${code.redeemedBy} · ${formatDateTime(code.redeemedAt)}` : "—"}</td>
                  <td>{formatDateTime(code.createdAt)}</td>
                  <td>{code.status === "active" && <button className="admin-text-button danger" onClick={() => void disable(code)}>Désactiver</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------------------
// Finance: real money and virtual MARCHA credit, never added together
// ---------------------------------------------------------------------------

type FinanceSummary = {
  realMoney: { cashTnd: number; cardTnd: number; rechargeCodesSoldTnd: number };
  credit: { bonusIssuedTnd: number; rechargedTnd: number; spentOnOrdersTnd: number; spentAtPosTnd: number; refundedTnd: number; outstandingTnd: number };
  qr: { count: number; totalTnd: number; orderCount: number; posCount: number; refundedCount: number };
  rechargeCodes: { unusedCount: number; unusedTnd: number };
  daily: { day: string; cashTnd: number; cardTnd: number; creditSpentTnd: number; rechargedTnd: number }[];
};

type QrPayment = {
  id: string;
  amountTnd: number;
  description: string | null;
  orderId: string | null;
  status: "pending" | "paid" | "cancelled" | "expired";
  createdAt: string;
  paidAt: string | null;
  refundedAt: string | null;
  employeeName: string;
  payerName: string | null;
  method?: "wallet" | "cash" | "card" | null;
};

const qrMethodLabels: Record<string, string> = { wallet: "Crédit", cash: "Espèces", card: "Carte" };

const periods = [
  { id: "today", label: "Aujourd’hui" },
  { id: "7d", label: "7 jours" },
  { id: "30d", label: "30 jours" },
  { id: "month", label: "Ce mois" },
] as const;

const qrStatusLabels: Record<QrPayment["status"], string> = {
  pending: "En attente",
  paid: "Payé",
  cancelled: "Annulé",
  expired: "Expiré",
};

function num(value: unknown): number {
  return Number(value ?? 0);
}

function dayLabel(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("fr-TN", { day: "2-digit", month: "2-digit" });
}

type BarSeries = { key: string; label: string; className: string; value: (day: FinanceSummary["daily"][number]) => number };

/** Bars per day; several series are stacked with a 2px surface gap. One y-axis, starting at zero. */
function FinanceBars({ title, caption, daily, series }: { title: string; caption: string; daily: FinanceSummary["daily"]; series: BarSeries[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = daily.map((day) => series.reduce((sum, entry) => sum + entry.value(day), 0));
  const max = Math.max(...totals, 1);
  const width = 640;
  const height = 200;
  const top = 12;
  const bottom = 24;
  const left = 4;
  const plot = height - top - bottom;
  const slot = (width - left) / Math.max(daily.length, 1);
  const barWidth = Math.max(4, Math.min(28, slot * 0.6));
  const labelEvery = Math.ceil(daily.length / 10);
  const hovered = hover !== null ? daily[hover] : null;

  return (
    <figure className="finance-chart">
      <figcaption>
        <strong>{title}</strong>
        <span>{caption}</span>
      </figcaption>
      {series.length > 1 && (
        <ul className="finance-legend">
          {series.map((entry) => <li key={entry.key}><i className={entry.className} aria-hidden="true" />{entry.label}</li>)}
        </ul>
      )}
      <div className="finance-plot" onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title} : ${daily.length} jours`}>
          <line x1={0} x2={width} y1={top + plot} y2={top + plot} className="finance-axis" />
          <line x1={0} x2={width} y1={top} y2={top} className="finance-grid" />
          {daily.map((day, index) => {
            const x = left + index * slot + (slot - barWidth) / 2;
            let y = top + plot;
            const segments = series.map((entry, segmentIndex) => {
              const value = entry.value(day);
              if (value <= 0) return null;
              const fullHeight = (value / max) * plot;
              // 2px gap between stacked segments, except under the first one.
              const gap = segmentIndex > 0 && y < top + plot ? 2 : 0;
              const h = Math.max(1, fullHeight - gap);
              y -= fullHeight;
              const isTop = series.slice(segmentIndex + 1).every((next) => next.value(day) <= 0);
              return (
                <rect
                  key={entry.key}
                  x={x}
                  y={y}
                  width={barWidth}
                  height={h}
                  rx={isTop ? Math.min(4, barWidth / 2) : 0}
                  className={entry.className}
                />
              );
            });
            return (
              <g key={day.day} className={hover === index ? "is-hover" : undefined}>
                {segments}
                <rect x={left + index * slot} y={top} width={slot} height={plot} fill="transparent" onMouseEnter={() => setHover(index)} onFocus={() => setHover(index)} />
                {index % labelEvery === 0 && <text x={x + barWidth / 2} y={height - 6} textAnchor="middle" className="finance-tick">{dayLabel(day.day)}</text>}
              </g>
            );
          })}
          <text x={width - 2} y={top - 2} textAnchor="end" className="finance-tick">{formatPrice(max)}</text>
        </svg>
        {hovered && hover !== null && (
          <div className="finance-tooltip" style={{ left: `${((hover + 0.5) / daily.length) * 100}%` }}>
            <strong>{dayLabel(hovered.day)}</strong>
            {series.map((entry) => <span key={entry.key}><i className={entry.className} aria-hidden="true" />{entry.label}<b>{formatPrice(entry.value(hovered))}</b></span>)}
            {series.length > 1 && <span className="finance-tooltip-total">Total<b>{formatPrice(totals[hover])}</b></span>}
          </div>
        )}
      </div>
    </figure>
  );
}

export function AdminFinancePanel({ onError, onNotice }: PanelProps) {
  const [period, setPeriod] = useState<(typeof periods)[number]["id"]>("7d");
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [showTable, setShowTable] = useState(false);
  const [payments, setPayments] = useState<QrPayment[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<"" | QrPayment["status"]>("paid");
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ summary: FinanceSummary }>(`/api/admin/finance?period=${period}`);
      setSummary(result.summary);
      setMigrationMissing(false);
    } catch (error) {
      const message = messageOf(error, "Le rapport financier n’a pas pu être chargé.");
      if (/migration/i.test(message)) setMigrationMissing(true);
      else onError(message);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [period, onError]);

  const loadPayments = useCallback(async (before?: string) => {
    try {
      const params = new URLSearchParams({ limit: "30" });
      if (statusFilter) params.set("status", statusFilter);
      if (before) params.set("before", before);
      const result = await apiRequest<{ requests: QrPayment[]; nextBefore: string | null }>(`/api/admin/payment-requests?${params}`);
      setPayments((current) => before ? [...current, ...result.requests] : result.requests);
      setNextBefore(result.nextBefore);
    } catch (error) {
      onError(messageOf(error, "Les paiements QR n’ont pas pu être chargés."));
    }
  }, [statusFilter, onError]);

  useEffect(() => { void loadSummary(); }, [loadSummary]);
  useEffect(() => { void loadPayments(); }, [loadPayments]);

  const refund = async (payment: QrPayment) => {
    const confirmed = window.confirm(`Rembourser ${formatPrice(payment.amountTnd)} à ${payment.payerName ?? "ce client"} ?\n\nLe montant est remis sur son crédit MARCHA. Cette action ne peut pas être annulée.`);
    if (!confirmed) return;
    setRefunding(payment.id);
    try {
      await apiRequest(`/api/admin/payment-requests/${payment.id}/refund`, { method: "POST" });
      onNotice(`${formatPrice(payment.amountTnd)} remboursés sur le crédit du client.`);
      await Promise.all([loadPayments(), loadSummary()]);
    } catch (error) {
      onError(messageOf(error, "Le remboursement n’a pas pu être effectué."));
    } finally {
      setRefunding(null);
    }
  };

  const real = summary?.realMoney;
  const credit = summary?.credit;
  const daily = (summary?.daily ?? []).map((day) => ({
    day: day.day, cashTnd: num(day.cashTnd), cardTnd: num(day.cardTnd), creditSpentTnd: num(day.creditSpentTnd), rechargedTnd: num(day.rechargedTnd),
  }));

  return (
    <section className="admin-panel finance-panel">
      <div className="admin-panel-heading">
        <div>
          <h2>Finances</h2>
          <p>L’argent réel encaissé (espèces, terminal de carte) est séparé du crédit MARCHA, qui est une monnaie virtuelle et n’est pas un revenu bancaire.</p>
        </div>
        <div className="finance-periods" role="group" aria-label="Période">
          {periods.map((entry) => (
            <button key={entry.id} type="button" className={period === entry.id ? "active" : ""} aria-pressed={period === entry.id} onClick={() => setPeriod(entry.id)}>{entry.label}</button>
          ))}
          <button type="button" className="admin-secondary" onClick={() => { void loadSummary(); void loadPayments(); }} aria-label="Actualiser"><RefreshCw size={14} /></button>
        </div>
      </div>

      {migrationMissing && (
        <p className="admin-notice-warning" role="status">
          Le rapport financier nécessite la migration <code>20261220200000_pos_security_finance.sql</code>. Appliquez-la dans l’éditeur SQL de Supabase puis actualisez.
        </p>
      )}
      {loading && !summary && <p className="admin-loading">Chargement…</p>}

      {summary && real && credit && (
        <>
          <h3 className="finance-group-title">Argent réel encaissé</h3>
          <div className="admin-metric-grid finance-kpis">
            <article className="admin-metric finance-kpi-real"><span>Total encaissé</span><strong>{formatPrice(num(real.cashTnd) + num(real.cardTnd))}</strong><small>espèces + carte</small></article>
            <article className="admin-metric"><span><i className="finance-swatch finance-cash" aria-hidden="true" />Espèces</span><strong>{formatPrice(num(real.cashTnd))}</strong><small>remises par les employés</small></article>
            <article className="admin-metric"><span><i className="finance-swatch finance-card" aria-hidden="true" />Terminal de carte</span><strong>{formatPrice(num(real.cardTnd))}</strong><small>à rapprocher du relevé TPE</small></article>
            <article className="admin-metric"><span>Codes de recharge utilisés</span><strong>{formatPrice(num(real.rechargeCodesSoldTnd))}</strong><small>argent encaissé par les revendeurs (Ooredoo, boutiques)</small></article>
          </div>

          <h3 className="finance-group-title">Crédit MARCHA (virtuel)</h3>
          <div className="admin-metric-grid finance-kpis">
            <article className="admin-metric"><span>Bonus offerts</span><strong>{formatPrice(num(credit.bonusIssuedTnd))}</strong><small>pas d’argent reçu</small></article>
            <article className="admin-metric"><span>Crédit rechargé</span><strong>{formatPrice(num(credit.rechargedTnd))}</strong><small>par codes</small></article>
            <article className="admin-metric"><span><i className="finance-swatch finance-credit" aria-hidden="true" />Crédit dépensé</span><strong>{formatPrice(num(credit.spentOnOrdersTnd) + num(credit.spentAtPosTnd))}</strong><small>commandes {formatPrice(num(credit.spentOnOrdersTnd))} · QR {formatPrice(num(credit.spentAtPosTnd))}</small></article>
            <article className="admin-metric"><span>Remboursé en crédit</span><strong>{formatPrice(num(credit.refundedTnd))}</strong><small>{summary.qr.refundedCount} vente(s) QR remboursée(s)</small></article>
            <article className="admin-metric"><span>Crédit en circulation</span><strong>{formatPrice(num(credit.outstandingTnd))}</strong><small>soldes clients aujourd’hui</small></article>
            <article className="admin-metric"><span>Codes non utilisés</span><strong>{summary.rechargeCodes.unusedCount}</strong><small>{formatPrice(num(summary.rechargeCodes.unusedTnd))} de crédit possible</small></article>
          </div>

          <div className="finance-charts">
            <FinanceBars
              title="Argent réel par jour"
              caption="Espèces et carte encaissées (heure de Tunis)"
              daily={daily}
              series={[
                { key: "cash", label: "Espèces", className: "finance-cash", value: (day) => day.cashTnd },
                { key: "card", label: "Carte", className: "finance-card", value: (day) => day.cardTnd },
              ]}
            />
            <FinanceBars
              title="Crédit MARCHA dépensé par jour"
              caption="Monnaie virtuelle : commandes et ventes QR / NFC"
              daily={daily}
              series={[{ key: "credit", label: "Crédit dépensé", className: "finance-credit", value: (day) => day.creditSpentTnd }]}
            />
          </div>
          <button type="button" className="admin-text-button" onClick={() => setShowTable((value) => !value)} aria-expanded={showTable}>
            {showTable ? "Masquer le tableau" : "Voir les chiffres en tableau"}
          </button>
          {showTable && (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Jour</th><th>Espèces</th><th>Carte</th><th>Crédit dépensé</th><th>Crédit rechargé</th></tr></thead>
                <tbody>
                  {daily.map((day) => (
                    <tr key={day.day}><td>{dayLabel(day.day)}</td><td>{formatPrice(day.cashTnd)}</td><td>{formatPrice(day.cardTnd)}</td><td>{formatPrice(day.creditSpentTnd)}</td><td>{formatPrice(day.rechargedTnd)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <div className="admin-panel-heading finance-qr-heading">
        <div><h3>Paiements QR / NFC</h3><p>{summary ? `${summary.qr.count} paiement(s) sur la période · ${formatPrice(num(summary.qr.totalTnd))}` : "Derniers paiements par QR code ou badge NFC."}</p></div>
        <label className="admin-staff-filters">Statut
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)}>
            <option value="">Tous</option>
            <option value="paid">Payés</option>
            <option value="pending">En attente</option>
            <option value="expired">Expirés</option>
            <option value="cancelled">Annulés</option>
          </select>
        </label>
      </div>
      <div className="admin-table-wrap">
        <table className="admin-table">
          <thead><tr><th>Date</th><th>Employé</th><th>Client</th><th>Objet</th><th>Montant</th><th>Statut</th><th /></tr></thead>
          <tbody>
            {payments.length === 0 && <tr><td colSpan={7}>Aucun paiement QR pour ce filtre.</td></tr>}
            {payments.map((payment) => (
              <tr key={payment.id}>
                <td>{formatDateTime(payment.paidAt ?? payment.createdAt)}</td>
                <td>{payment.employeeName}</td>
                <td>{payment.payerName ?? "—"}</td>
                <td>{payment.description ?? (payment.orderId ? "Commande" : "Vente")}</td>
                <td>{formatPrice(payment.amountTnd)}</td>
                <td>{payment.refundedAt ? "Remboursé" : qrStatusLabels[payment.status]}{payment.method ? ` · ${qrMethodLabels[payment.method]}` : ""}</td>
                <td className="admin-row-actions">
                  {payment.status === "paid" && <button className="admin-text-button" onClick={() => setReceiptId(payment.id)}><ReceiptText size={13} /> Reçu</button>}
                  {payment.status === "paid" && !payment.refundedAt && !payment.orderId && (payment.method ?? "wallet") === "wallet" && (
                    <button className="admin-text-button danger" disabled={refunding === payment.id} onClick={() => void refund(payment)}>
                      <Undo2 size={13} /> {refunding === payment.id ? "…" : "Rembourser"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {nextBefore && <button type="button" className="admin-secondary" onClick={() => void loadPayments(nextBefore)}>Voir plus</button>}
      <p className="admin-muted">Une commande payée par QR se rembourse en l’annulant dans Commandes : le crédit est rendu automatiquement.</p>
      {receiptId && <ReceiptModal url={`/api/admin/payment-requests/${receiptId}/receipt`} t={(text) => text} onClose={() => setReceiptId(null)} />}
    </section>
  );
}
