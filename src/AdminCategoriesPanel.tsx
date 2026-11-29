import { useEffect, useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { apiRequest } from "./api";

type Category = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  imageUrl: string | null;
  isVisible?: boolean;
  sortOrder?: number;
  parentId?: string | null;
  _count?: { products: number };
};

type CategoryDraft = {
  id?: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string | null;
  isVisible: boolean;
  sortOrder: string;
  parentId: string;
};

const slugify = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function blankDraft(sortOrder: number): CategoryDraft {
  return { name: "", slug: "", description: "", imageUrl: null, isVisible: true, sortOrder: String(sortOrder), parentId: "" };
}

export default function AdminCategoriesPanel({
  categories,
  onReload,
  onError,
  onNotice,
}: {
  categories: Category[];
  onReload: () => Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingImageId, setSavingImageId] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  useEffect(() => {
    if (!imageFile) {
      setPreviewUrl("");
      return;
    }
    const url = URL.createObjectURL(imageFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const openNew = () => {
    setImageFile(null);
    setDraft(blankDraft(categories.length));
    onError("");
  };

  const openEdit = (category: Category) => {
    setImageFile(null);
    setDraft({
      id: category.id,
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      imageUrl: category.imageUrl,
      isVisible: category.isVisible ?? true,
      sortOrder: String(category.sortOrder ?? 0),
      parentId: category.parentId ?? "",
    });
    onError("");
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    onError("");
    try {
      let imageUrl = draft.imageUrl;
      if (imageFile) {
        const body = new FormData();
        body.append("images", imageFile);
        body.append("kind", "categories");
        const result = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
          method: "POST",
          body,
        });
        imageUrl = result.images[0]?.url ?? null;
        if (!imageUrl) throw new Error("La photo de catégorie n’a pas été téléversée.");
      }
      const payload = {
        name: draft.name.trim(),
        slug: draft.slug.trim(),
        description: draft.description.trim() || null,
        imageUrl,
        isVisible: draft.isVisible,
        sortOrder: Number(draft.sortOrder),
        parentId: draft.parentId || null,
      };
      await apiRequest(draft.id ? `/api/admin/categories/${draft.id}` : "/api/admin/categories", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setDraft(null);
      setImageFile(null);
      onNotice(draft.id ? "Catégorie mise à jour." : "Catégorie créée.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "La catégorie n’a pas pu être enregistrée.");
    } finally {
      setSaving(false);
    }
  };

  const toggleVisibility = async (category: Category) => {
    onError("");
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isVisible: !(category.isVisible ?? true) }),
      });
      onNotice(`Catégorie ${category.isVisible === false ? "activée" : "désactivée"}.`);
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Le statut n’a pas pu être modifié.");
    }
  };

  const remove = async (category: Category) => {
    if (!window.confirm(`Supprimer la catégorie « ${category.name} » ?`)) return;
    onError("");
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, { method: "DELETE" });
      onNotice("Catégorie supprimée.");
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "La catégorie n’a pas pu être supprimée.");
    }
  };

  const updateImage = async (category: Category, file: File) => {
    setSavingImageId(category.id);
    onError("");
    try {
      const body = new FormData();
      body.append("images", file);
      body.append("kind", "categories");
      const result = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
        method: "POST",
        body,
      });
      const imageUrl = result.images[0]?.url;
      if (!imageUrl) throw new Error("La photo de catégorie n’a pas été téléversée.");
      await apiRequest(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ imageUrl }),
      });
      onNotice(`Photo de « ${category.name} » mise à jour.`);
      await onReload();
    } catch (error) {
      onError(error instanceof Error ? error.message : "La photo n’a pas pu être modifiée.");
    } finally {
      setSavingImageId(null);
    }
  };

  return (
    <>
      <section className="admin-panel">
        <div className="admin-panel-heading">
          <div><h2>Catégories</h2><p>Gérez les catégories, leur visibilité et leurs sous-catégories.</p></div>
          <button className="admin-primary" onClick={openNew}><Plus size={16} /> Nouvelle catégorie</button>
        </div>
        <div className="admin-table-wrap"><table className="admin-table">
          <thead><tr><th>Catégorie</th><th>Description</th><th>Image</th><th>Slug</th><th>Produits</th><th>Ordre</th><th>État</th><th>Actions</th></tr></thead>
          <tbody>{categories.map((category) => <tr key={category.id}>
            <td>{category.parentId ? "↳ " : ""}{category.name}</td>
            <td>{category.description || "—"}</td>
            <td><div className="admin-category-image-cell">
              {category.imageUrl ? <img className="admin-category-thumb" src={category.imageUrl} alt={category.name} /> : <span className="admin-no-image">Sans photo</span>}
              <label className="admin-file-button admin-category-file-button">{savingImageId === category.id ? "Envoi…" : "Changer"}
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={savingImageId === category.id} onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) void updateImage(category, file);
                  event.currentTarget.value = "";
                }} />
              </label>
            </div></td>
            <td>{category.slug}</td>
            <td>{category._count?.products ?? 0}</td>
            <td>{category.sortOrder ?? 0}</td>
            <td><span className={`admin-status ${(category.isVisible ?? true) ? "published" : "archived"}`}>{(category.isVisible ?? true) ? "Active" : "Inactive"}</span></td>
            <td><button className="admin-text-button" onClick={() => openEdit(category)}>Modifier</button><button className="admin-text-button" onClick={() => void toggleVisibility(category)}>{category.isVisible === false ? "Activer" : "Désactiver"}</button><button className="admin-icon-danger" aria-label={`Supprimer ${category.name}`} onClick={() => void remove(category)}><Trash2 size={15} /></button></td>
          </tr>)}
          {!categories.length && <tr><td colSpan={8}>Aucune catégorie.</td></tr>}
          </tbody>
        </table></div>
      </section>

      {draft && <div className="admin-modal-backdrop" role="presentation">
        <section className="admin-editor" role="dialog" aria-modal="true" aria-labelledby="category-editor-title">
          <header><div><p className="admin-eyebrow">CATALOGUE</p><h2 id="category-editor-title">{draft.id ? "Modifier la catégorie" : "Nouvelle catégorie"}</h2></div><button type="button" onClick={() => setDraft(null)} aria-label="Fermer"><X size={20} /></button></header>
          <form onSubmit={(event) => void save(event)}>
            <div className="admin-form-grid">
              <label>Nom<input value={draft.name} onChange={(event) => {
                const name = event.target.value;
                setDraft((current) => current && ({ ...current, name, slug: current.slug === slugify(current.name) ? slugify(name) : current.slug }));
              }} minLength={2} maxLength={100} required /></label>
              <label>Slug<input value={draft.slug} onChange={(event) => setDraft((current) => current && ({ ...current, slug: slugify(event.target.value) }))} minLength={1} maxLength={120} pattern="[a-z0-9]+(-[a-z0-9]+)*" required /></label>
              <label className="admin-form-wide">Description<textarea value={draft.description} onChange={(event) => setDraft((current) => current && ({ ...current, description: event.target.value }))} maxLength={1000} rows={3} /></label>
              <label>Sous-catégorie de<select value={draft.parentId} onChange={(event) => setDraft((current) => current && ({ ...current, parentId: event.target.value }))}><option value="">Aucune — catégorie principale</option>{categories.filter((category) => !category.parentId && category.id !== draft.id).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
              <label>Ordre d’affichage<input type="number" min="0" max="10000" value={draft.sortOrder} onChange={(event) => setDraft((current) => current && ({ ...current, sortOrder: event.target.value }))} required /></label>
              <label className="admin-checkbox-label"><input type="checkbox" checked={draft.isVisible} onChange={(event) => setDraft((current) => current && ({ ...current, isVisible: event.target.checked }))} /> Catégorie visible sur le site</label>
              <label className="admin-form-wide">Image de catégorie<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                setImageFile(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }} /></label>
              {(previewUrl || draft.imageUrl) && <img className="admin-category-preview" src={previewUrl || draft.imageUrl || ""} alt="Aperçu de la catégorie" />}
            </div>
            <footer><button type="button" className="admin-secondary" onClick={() => setDraft(null)}>Annuler</button><button className="admin-primary" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer la catégorie"}</button></footer>
          </form>
        </section>
      </div>}
    </>
  );
}
