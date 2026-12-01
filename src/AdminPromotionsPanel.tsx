import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BadgePercent, CalendarClock, Plus, Trash2, X } from "lucide-react";
import { apiRequest } from "./api";
import { formatPrice } from "./data";

type PromotionStatus = "inactive" | "scheduled" | "active" | "expired";
type Promotion = {
  id: string;
  title: string;
  description: string;
  bannerImageUrl: string | null;
  discountType: "percentage" | "fixed";
  discountValue: number;
  startAt: string;
  endAt: string | null;
  isActive: boolean;
  isFeatured: boolean;
  displayPosition: "homepage" | "catalog" | "both";
  productIds: string[];
  categoryIds: string[];
  status: PromotionStatus;
};
type ProductOption = { id: string; name: string; priceTnd: number; category?: { name: string } | null };
type CategoryOption = { id: string; name: string; parentId?: string | null };
type Draft = Omit<Promotion, "id" | "status"> & { id?: string };

function localDateTime(value = new Date()): string {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function dateTimeToLocal(value: string): string {
  return localDateTime(new Date(value));
}

function blankDraft(): Draft {
  return {
    title: "",
    description: "",
    bannerImageUrl: null,
    discountType: "percentage",
    discountValue: 10,
    startAt: localDateTime(),
    endAt: "",
    isActive: true,
    isFeatured: false,
    displayPosition: "homepage",
    productIds: [],
    categoryIds: [],
  };
}

function statusLabel(status: PromotionStatus): string {
  return {
    inactive: "Inactive",
    scheduled: "Programmée",
    active: "Active",
    expired: "Terminée",
  }[status];
}

export default function AdminPromotionsPanel({
  onError,
  onNotice,
}: {
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    onError("");
    try {
      const [promotionResult, productResult, categoryResult] = await Promise.all([
        apiRequest<{ promotions: Promotion[] }>("/api/admin/promotions"),
        apiRequest<{ products: ProductOption[] }>("/api/admin/products?status=published&pageSize=500"),
        apiRequest<{ categories: CategoryOption[] }>("/api/admin/categories"),
      ]);
      setPromotions(promotionResult.promotions);
      setProducts(productResult.products);
      setCategories(categoryResult.categories);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Les promotions n’ont pas pu être chargées.");
    } finally {
      setLoading(false);
    }
  }, [onError]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!bannerFile) {
      setBannerPreview("");
      return;
    }
    const url = URL.createObjectURL(bannerFile);
    setBannerPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [bannerFile]);

  const openNew = () => {
    setBannerFile(null);
    setDraft(blankDraft());
    onError("");
  };

  const openEdit = (promotion: Promotion) => {
    setBannerFile(null);
    setDraft({
      id: promotion.id,
      title: promotion.title,
      description: promotion.description,
      bannerImageUrl: promotion.bannerImageUrl,
      discountType: promotion.discountType,
      discountValue: promotion.discountValue,
      startAt: dateTimeToLocal(promotion.startAt),
      endAt: promotion.endAt ? dateTimeToLocal(promotion.endAt) : "",
      isActive: promotion.isActive,
      isFeatured: promotion.isFeatured,
      displayPosition: promotion.displayPosition,
      productIds: promotion.productIds,
      categoryIds: promotion.categoryIds,
    });
    onError("");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    onError("");
    try {
      let bannerImageUrl = draft.bannerImageUrl;
      if (bannerFile) {
        const body = new FormData();
        body.append("images", bannerFile);
        body.append("kind", "promotions");
        const uploaded = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
          method: "POST",
          body,
        });
        bannerImageUrl = uploaded.images[0]?.url ?? null;
        if (!bannerImageUrl) throw new Error("La bannière n’a pas été téléversée.");
      }
      const payload = {
        ...draft,
        startAt: new Date(draft.startAt).toISOString(),
        endAt: draft.endAt ? new Date(draft.endAt).toISOString() : null,
        bannerImageUrl,
        productIds: [...new Set(draft.productIds)],
        categoryIds: [...new Set(draft.categoryIds)],
      };
      const { promotion: savedPromotion } = await apiRequest<{ promotion: Promotion }>(
        draft.id ? `/api/admin/promotions/${draft.id}` : "/api/admin/promotions",
        {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
        },
      );
      setDraft(null);
      setBannerFile(null);
      const action = draft.id ? "Promotion mise à jour" : "Promotion créée";
      onNotice(savedPromotion.status === "inactive"
        ? `${action}, mais elle est inactive et ne s’affiche pas sur le site. Activez-la pour la publier.`
        : savedPromotion.status === "scheduled"
          ? `${action} et programmée. Elle apparaîtra à la date de début.`
          : `${action} et visible sur le site.`);
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "La promotion n’a pas pu être enregistrée.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (promotion: Promotion) => {
    onError("");
    try {
      await apiRequest(`/api/admin/promotions/${promotion.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: promotion.title,
          description: promotion.description,
          bannerImageUrl: promotion.bannerImageUrl,
          discountType: promotion.discountType,
          discountValue: promotion.discountValue,
          startAt: promotion.startAt,
          endAt: promotion.endAt,
          isActive: !promotion.isActive,
          isFeatured: promotion.isFeatured,
          displayPosition: promotion.displayPosition,
          productIds: promotion.productIds,
          categoryIds: promotion.categoryIds,
        }),
      });
      onNotice(`Promotion ${promotion.isActive ? "désactivée" : "activée"}.`);
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Le statut de la promotion n’a pas pu être modifié.");
    }
  };

  const remove = async (promotion: Promotion) => {
    if (!window.confirm(`Supprimer la promotion « ${promotion.title} » ?`)) return;
    onError("");
    try {
      await apiRequest(`/api/admin/promotions/${promotion.id}`, { method: "DELETE" });
      onNotice("Promotion supprimée.");
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "La promotion n’a pas pu être supprimée.");
    }
  };

  const updateDraft = <K extends keyof Draft>(field: K, value: Draft[K]) => {
    setDraft((current) => current && ({ ...current, [field]: value }));
  };

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Promotions</h2><p>Les prix sont calculés côté serveur. Les périodes et chevauchements sont contrôlés automatiquement.</p></div>
          <button className="admin-primary" onClick={openNew}><Plus size={16} /> Nouvelle promotion</button>
        </div>
        {loading ? <div className="admin-loading">Chargement des promotions…</div> : promotions.length ? (
          <div className="admin-promotion-grid">{promotions.map((promotion) => (
            <article className="admin-promotion-card" key={promotion.id}>
              {promotion.bannerImageUrl && <img className="admin-promotion-banner" src={promotion.bannerImageUrl} alt="" />}
              <div className="admin-promotion-content">
                <div className="admin-promotion-topline"><span className={`admin-status ${promotion.status}`}>{statusLabel(promotion.status)}</span><span>{promotion.isFeatured ? "À la une" : promotion.displayPosition}</span></div>
                <h3>{promotion.title}</h3>
                <p>{promotion.description || "Aucune description."}</p>
                <strong className="admin-promotion-discount">
                  <BadgePercent size={16} /> {promotion.discountType === "percentage" ? `-${promotion.discountValue}%` : `-${formatPrice(promotion.discountValue)}`}
                </strong>
                <small><CalendarClock size={13} /> {new Date(promotion.startAt).toLocaleString("fr-TN")} → {promotion.endAt ? new Date(promotion.endAt).toLocaleString("fr-TN") : "sans date de fin"}</small>
                <small>{promotion.productIds.length} produit(s) · {promotion.categoryIds.length} catégorie(s)</small>
                <div className="admin-promotion-actions">
                  <button className="admin-text-button" onClick={() => openEdit(promotion)}>Modifier</button>
                  <button className="admin-text-button" onClick={() => void toggleActive(promotion)}>{promotion.isActive ? "Désactiver" : "Activer"}</button>
                  <button className="admin-icon-danger" aria-label={`Supprimer ${promotion.title}`} onClick={() => void remove(promotion)}><Trash2 size={15} /></button>
                </div>
              </div>
            </article>
          ))}</div>
        ) : <p>Aucune campagne enregistrée.</p>}
      </section>

      {draft && <div className="admin-modal-backdrop" role="presentation">
        <section className="admin-editor admin-promotion-editor" role="dialog" aria-modal="true" aria-labelledby="promotion-editor-title">
          <header><div><p className="admin-eyebrow">CAMPAGNES</p><h2 id="promotion-editor-title">{draft.id ? "Modifier la promotion" : "Nouvelle promotion"}</h2></div><button type="button" onClick={() => setDraft(null)} aria-label="Fermer"><X size={20} /></button></header>
          <form onSubmit={(event) => void save(event)}>
            <div className="admin-form-grid">
              <label>Titre<input value={draft.title} onChange={(event) => updateDraft("title", event.target.value)} minLength={2} maxLength={160} required /></label>
              <label>Position d’affichage<select value={draft.displayPosition} onChange={(event) => updateDraft("displayPosition", event.target.value as Draft["displayPosition"])}><option value="homepage">Accueil</option><option value="catalog">Catalogue</option><option value="both">Accueil et catalogue</option></select></label>
              <label className="admin-form-wide">Description<textarea value={draft.description} onChange={(event) => updateDraft("description", event.target.value)} maxLength={10000} rows={3} /></label>
              <label>Type de réduction<select value={draft.discountType} onChange={(event) => updateDraft("discountType", event.target.value as Draft["discountType"])}><option value="percentage">Pourcentage</option><option value="fixed">Montant fixe (TND)</option></select></label>
              <label>{draft.discountType === "percentage" ? "Réduction (%)" : "Réduction par unité (TND)"}<input type="number" min="0.001" max={draft.discountType === "percentage" ? "99.999" : "10000000"} step="0.001" value={draft.discountValue} onChange={(event) => updateDraft("discountValue", Number(event.target.value))} required /></label>
              <label>Début<input type="datetime-local" value={draft.startAt} onChange={(event) => updateDraft("startAt", event.target.value)} required /></label>
              <label>Fin (facultative)<input type="datetime-local" value={draft.endAt ?? ""} onChange={(event) => updateDraft("endAt", event.target.value)} /></label>
              <label className="admin-checkbox-label"><input type="checkbox" checked={draft.isActive} onChange={(event) => updateDraft("isActive", event.target.checked)} /> Campagne activée</label>
              <label className="admin-checkbox-label"><input type="checkbox" checked={draft.isFeatured} onChange={(event) => updateDraft("isFeatured", event.target.checked)} /> Campagne mise en avant</label>
              <label className="admin-form-wide">Bannière (JPG, PNG ou WebP · 8 Mo max)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { setBannerFile(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} /></label>
              {(bannerPreview || draft.bannerImageUrl) && <img className="admin-promotion-preview admin-form-wide" src={bannerPreview || draft.bannerImageUrl || ""} alt="Aperçu de la bannière" />}
            </div>
            <div className="admin-promotion-targets">
              <fieldset><legend>Produits concernés</legend><div className="admin-promotion-options">
                {products.map((product) => <label key={product.id}><input type="checkbox" checked={draft.productIds.includes(product.id)} onChange={(event) => updateDraft("productIds", event.target.checked ? [...draft.productIds, product.id] : draft.productIds.filter((id) => id !== product.id))} /><span>{product.name}<small>{product.category?.name ?? "Sans catégorie"} · {formatPrice(product.priceTnd)}</small></span></label>)}
                {!products.length && <small>Aucun produit publié disponible.</small>}
              </div></fieldset>
              <fieldset><legend>Catégories concernées</legend><div className="admin-promotion-options admin-promotion-category-options">
                {categories.map((category) => <label key={category.id}><input type="checkbox" checked={draft.categoryIds.includes(category.id)} onChange={(event) => updateDraft("categoryIds", event.target.checked ? [...draft.categoryIds, category.id] : draft.categoryIds.filter((id) => id !== category.id))} /><span>{category.parentId ? "↳ " : ""}{category.name}</span></label>)}
                {!categories.length && <small>Aucune catégorie disponible.</small>}
              </div></fieldset>
            </div>
            <p className="admin-promotion-help">Une promotion planifiée s’affiche automatiquement pendant sa période. Les remises actives ne se cumulent pas; les chevauchements sont refusés.</p>
            <footer><button type="button" className="admin-secondary" onClick={() => setDraft(null)}>Annuler</button><button className="admin-primary" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer la promotion"}</button></footer>
          </form>
        </section>
      </div>}
    </>
  );
}
