import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Boxes,
  ClipboardList,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Store,
  Truck,
  Settings,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "./api";
import { formatPrice } from "./data";
import "./admin.css";

type AdminSection = "dashboard" | "products" | "categories" | "inventory" | "suppliers" | "orders" | "customers" | "delivery" | "settings";
type AdminUser = { id: string; email: string; firstName: string; lastName: string; roles: string[] };
type Category = { id: string; name: string; slug: string; imageUrl: string | null; description?: string | null; isVisible?: boolean; sortOrder?: number; parentId?: string | null; _count?: { products: number } };
type Supplier = { id: string; name: string; email: string | null; phone: string | null; status: string; _count?: { products: number } };
type DeliveryZone = { id: string; name: string; city: string; feeTnd: number; isActive: boolean; postalCodes: string[]; _count?: { orders: number } };
type AdminProduct = {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  category: { id: string; name: string };
  priceTnd: number;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: "draft" | "pending" | "published" | "archived";
  isFeatured: boolean;
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
  inventory: { quantity: number; lowStockAt: number } | null;
};
type Dashboard = {
  metrics: {
    totalProducts: number;
    publishedProducts: number;
    pendingProducts: number;
    totalOrders: number;
    revenueTnd: number;
    lowStockProducts: number;
  };
  revenueByDay: { date: string; amountTnd: number }[];
  lowStock: { productId: string; name: string; availableQuantity: number; unit: string }[];
  recentOrders: { id: string; orderNumber: string; status: string; totalTnd: number; customer: string; email: string }[];
};
type DraftImage = { key: string; url?: string; file?: File; preview: string };
type ProductDraft = {
  id?: string;
  name: string;
  description: string;
  categoryId: string;
  priceTnd: string;
  unit: AdminProduct["unit"];
  quantity: string;
  lowStockAt: string;
  minOrderQty: string;
  origin: string;
  source: AdminProduct["source"];
  supplierId: string;
  status: AdminProduct["status"];
  isFeatured: boolean;
  images: DraftImage[];
};

const sections: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "products", label: "Produits", icon: Package },
  { id: "categories", label: "Catégories", icon: FolderTree },
  { id: "inventory", label: "Inventaire", icon: Boxes },
  { id: "suppliers", label: "Fournisseurs", icon: Store },
  { id: "orders", label: "Commandes", icon: ClipboardList },
  { id: "customers", label: "Clients", icon: Users },
  { id: "delivery", label: "Livraison", icon: Truck },
  { id: "settings", label: "Paramètres", icon: Settings },
];
const allowedOrderTransitions: Record<string, string[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "delivered", "cancelled"],
  out_for_delivery: ["delivered", "cancelled"],
  delivered: [],
  cancelled: [],
};

const blankDraft = (categoryId = ""): ProductDraft => ({
  name: "",
  description: "",
  categoryId,
  priceTnd: "",
  unit: "kg",
  quantity: "0",
  lowStockAt: "5",
  minOrderQty: "1",
  origin: "",
  source: "marcha_direct",
  supplierId: "",
  status: "draft",
  isFeatured: false,
  images: [],
});

async function uploadCategoryImage(file: File): Promise<string> {
  const body = new FormData();
  body.append("images", file);
  body.append("kind", "categories");
  const result = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
    method: "POST",
    body,
  });
  const image = result.images[0];
  if (!image) throw new Error("L’image de catégorie n’a pas été téléversée.");
  return image.url;
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "La requête a échoué.";
}

export default function AdminDashboard() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productStatus, setProductStatus] = useState("");
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [inventory, setInventory] = useState<Record<string, unknown>[]>([]);
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [settings, setSettings] = useState({ storeName: "MARCHÉO", currency: "TND", countryCode: "TN", lowStockThreshold: 5 });
  const [zoneDraft, setZoneDraft] = useState({ name: "", city: "Tunis", feeTnd: "0", postalCodes: "" });
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [categoryImageFile, setCategoryImageFile] = useState<File | null>(null);
  const [categoryImagePreview, setCategoryImagePreview] = useState("");
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryImageSavingId, setCategoryImageSavingId] = useState<string | null>(null);

  useEffect(() => {
    if (!categoryImageFile) {
      setCategoryImagePreview("");
      return;
    }
    const preview = URL.createObjectURL(categoryImageFile);
    setCategoryImagePreview(preview);
    return () => URL.revokeObjectURL(preview);
  }, [categoryImageFile]);

  const loadSection = useCallback(async (target: AdminSection) => {
    setSection(target);
    setError("");
    setNotice("");
    setLoading(true);
    try {
      if (target === "dashboard") {
        const result = await apiRequest<Dashboard>("/api/admin/dashboard");
        setDashboard(result);
      } else if (target === "products") {
        const params = new URLSearchParams({ pageSize: "100" });
        if (productSearch.trim()) params.set("search", productSearch.trim());
        if (productStatus) params.set("status", productStatus);
        const [result, categoryResult, supplierResult] = await Promise.all([
          apiRequest<{ products: AdminProduct[] }>(`/api/admin/products?${params}`),
          apiRequest<{ categories: Category[] }>("/api/admin/categories"),
          apiRequest<{ suppliers: Supplier[] }>("/api/admin/suppliers?status=approved"),
        ]);
        setProducts(result.products);
        setCategories(categoryResult.categories);
        setSuppliers(supplierResult.suppliers);
      } else if (target === "categories") {
        const result = await apiRequest<{ categories: Category[] }>("/api/admin/categories");
        setCategories(result.categories);
      } else if (target === "inventory") {
        const result = await apiRequest<{ inventory: Record<string, unknown>[] }>("/api/admin/inventory");
        setInventory(result.inventory);
      } else if (target === "suppliers") {
        const result = await apiRequest<{ suppliers: Supplier[] }>("/api/admin/suppliers");
        setSuppliers(result.suppliers);
      } else if (target === "orders") {
        const result = await apiRequest<{ orders: Record<string, unknown>[] }>("/api/admin/orders");
        setOrders(result.orders);
      } else if (target === "customers") {
        const result = await apiRequest<{ customers: Record<string, unknown>[] }>("/api/admin/customers");
        setCustomers(result.customers);
      } else if (target === "delivery") {
        const result = await apiRequest<{ zones: DeliveryZone[] }>("/api/admin/delivery-zones");
        setDeliveryZones(result.zones);
      } else {
        const result = await apiRequest<{ settings: { key: string; value: Record<string, unknown> }[] }>("/api/admin/settings");
        const store = result.settings.find((setting) => setting.key === "store")?.value;
        const inventorySettings = result.settings.find((setting) => setting.key === "inventory")?.value;
        setSettings({
          storeName: typeof store?.brand === "string" ? store.brand : "MARCHÉO",
          currency: "TND",
          countryCode: "TN",
          lowStockThreshold: typeof inventorySettings?.lowStockThreshold === "number" ? inventorySettings.lowStockThreshold : 5,
        });
      }
    } catch (requestError) {
      setError(messageOf(requestError));
      if (target === "dashboard" && user) setUser(null);
    } finally {
      setLoading(false);
    }
  }, [productSearch, productStatus, user]);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: AdminUser }>("/api/auth/me")
      .then(({ user: current }) => {
        if (!active) return;
        if (!current.roles.includes("admin")) {
          setError("Ce compte n’a pas les droits administrateur.");
          setLoading(false);
          return;
        }
        setUser(current);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (user) void loadSection(section);
  }, [user, section, loadSection]);

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginBusy(true);
    setError("");
    const form = new FormData(event.currentTarget);
    try {
      const { user: current } = await apiRequest<{ user: AdminUser }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
        }),
      });
      if (!current.roles.includes("admin")) {
        await apiRequest("/api/auth/logout", { method: "POST" });
        throw new Error("Ce compte n’a pas les droits administrateur.");
      }
      setUser(current);
      setError("");
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
      setUser(null);
      window.history.replaceState({}, "", "/admin");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const saveProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const newImages = draft.images.filter((image) => image.file);
      let uploaded: { url: string }[] = [];
      if (newImages.length) {
        const body = new FormData();
        newImages.forEach((image) => body.append("images", image.file as File));
        const result = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
          method: "POST",
          body,
        });
        uploaded = result.images;
      }
      let uploadIndex = 0;
      const imageUrls = draft.images.map((image) => image.file ? uploaded[uploadIndex++].url : image.url as string);
      const payload = {
        name: draft.name,
        description: draft.description,
        categoryId: draft.categoryId,
        priceTnd: Number(draft.priceTnd),
        unit: draft.unit,
        quantity: Number(draft.quantity),
        lowStockAt: Number(draft.lowStockAt),
        minOrderQty: Number(draft.minOrderQty),
        origin: draft.origin,
        source: draft.source,
        supplierId: draft.source === "marketplace" ? draft.supplierId : null,
        status: draft.status,
        isFeatured: draft.isFeatured,
        imageUrls,
      };
      await apiRequest(draft.id ? `/api/admin/products/${draft.id}` : "/api/admin/products", {
        method: draft.id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setDraft(null);
      setNotice("Produit enregistré. Le catalogue public reflétera sa publication.");
      await loadSection("products");
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setSaving(false);
    }
  };

  const editProduct = (product: AdminProduct) => setDraft({
    id: product.id,
    name: product.name,
    description: product.description,
    categoryId: product.categoryId,
    priceTnd: String(product.priceTnd),
    unit: product.unit,
    quantity: String(product.inventory?.quantity ?? 0),
    lowStockAt: String(product.inventory?.lowStockAt ?? 5),
    minOrderQty: String(product.minOrderQty),
    origin: product.origin,
    source: product.source,
    supplierId: product.supplierId ?? "",
    status: product.status,
    isFeatured: product.isFeatured,
    images: product.images.map((image) => ({ key: image.id, url: image.url, preview: image.url })),
  });

  const deleteProduct = async (product: AdminProduct) => {
    if (!window.confirm(`Supprimer « ${product.name} » ?`)) return;
    try {
      await apiRequest(`/api/admin/products/${product.id}`, { method: "DELETE" });
      setNotice("Produit supprimé.");
      await loadSection("products");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const addImages = (files: FileList | null) => {
    if (!files || !draft) return;
    const incoming = Array.from(files);
    if (draft.images.length + incoming.length > 8) {
      setError("Maximum 8 images par produit.");
      return;
    }
    const invalid = incoming.find((file) =>
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024,
    );
    if (invalid) {
      setError("Utilisez des images JPG, PNG ou WebP de 8 Mo maximum.");
      return;
    }
    setError("");
    setDraft({ ...draft, images: [...draft.images, ...incoming.map((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
    }))] });
  };

  const moveImage = (index: number, direction: -1 | 1) => {
    if (!draft) return;
    const target = index + direction;
    if (target < 0 || target >= draft.images.length) return;
    const images = [...draft.images];
    [images[index], images[target]] = [images[target], images[index]];
    setDraft({ ...draft, images });
  };

  const removeImage = (index: number) => {
    if (!draft) return;
    const image = draft.images[index];
    if (image.file) URL.revokeObjectURL(image.preview);
    setDraft({ ...draft, images: draft.images.filter((_, position) => position !== index) });
  };

  const createCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCategorySaving(true);
    setError("");
    setNotice("");
    try {
      const imageUrl = categoryImageFile ? await uploadCategoryImage(categoryImageFile) : null;
      await apiRequest("/api/admin/categories", {
        method: "POST",
        body: JSON.stringify({ name: categoryName, imageUrl, isVisible: true, sortOrder: categories.length }),
      });
      setCategoryName("");
      setCategoryImageFile(null);
      setNotice("Catégorie créée.");
      await loadSection("categories");
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setCategorySaving(false);
    }
  };

  const updateCategoryImage = async (category: Category, file: File) => {
    setCategoryImageSavingId(category.id);
    setError("");
    setNotice("");
    try {
      const imageUrl = await uploadCategoryImage(file);
      await apiRequest(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({ imageUrl }),
      });
      setNotice(`Photo de « ${category.name} » mise à jour.`);
      await loadSection("categories");
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setCategoryImageSavingId(null);
    }
  };

  const editCategory = async (category: Category) => {
    const name = window.prompt("Nom de la catégorie :", category.name);
    if (!name || name.trim() === category.name) return;
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: name.trim(),
          description: category.description ?? null,
          imageUrl: category.imageUrl,
          isVisible: category.isVisible ?? true,
          sortOrder: category.sortOrder ?? 0,
          parentId: category.parentId ?? null,
        }),
      });
      setNotice("Catégorie mise à jour.");
      await loadSection("categories");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const deleteCategory = async (category: Category) => {
    if (!window.confirm(`Supprimer la catégorie « ${category.name} » ?`)) return;
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, { method: "DELETE" });
      setNotice("Catégorie supprimée.");
      await loadSection("categories");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateSupplier = async (supplier: Supplier, status: string) => {
    try {
      await apiRequest(`/api/admin/suppliers/${supplier.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice(`Fournisseur ${status === "approved" ? "approuvé" : "refusé"}.`);
      await loadSection("suppliers");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateInventory = async (entry: Record<string, unknown>) => {
    const product = entry.product as { id: string; name: string };
    const quantity = Number(entry.quantity);
    if (!Number.isFinite(quantity) || quantity < 0) {
      setError("La quantité doit être un nombre positif ou nul.");
      return;
    }
    try {
      await apiRequest(`/api/admin/inventory/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity, note: "Admin dashboard inventory update" }),
      });
      setNotice(`Stock de ${product.name} mis à jour.`);
      await loadSection("inventory");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateOrder = async (orderId: string, status: string) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setNotice("Statut de commande mis à jour.");
      await loadSection("orders");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateCustomer = async (customerId: string, isActive: boolean) => {
    try {
      await apiRequest(`/api/admin/customers/${customerId}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      setNotice("Compte client mis à jour.");
      await loadSection("customers");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const saveDeliveryZone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await apiRequest("/api/admin/delivery-zones", {
        method: "POST",
        body: JSON.stringify({
          name: zoneDraft.name,
          city: zoneDraft.city,
          feeTnd: Number(zoneDraft.feeTnd),
          isActive: false,
          postalCodes: zoneDraft.postalCodes.split(",").map((code) => code.trim()).filter(Boolean),
        }),
      });
      setZoneDraft({ name: "", city: "Tunis", feeTnd: "0", postalCodes: "" });
      setNotice("Zone de livraison créée. Elle reste inactive jusqu’à son activation.");
      await loadSection("delivery");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateZone = async (zone: DeliveryZone) => {
    try {
      await apiRequest(`/api/admin/delivery-zones/${zone.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !zone.isActive }),
      });
      setNotice(`Zone ${zone.isActive ? "désactivée" : "activée"}.`);
      await loadSection("delivery");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    try {
      await apiRequest("/api/admin/settings", { method: "PUT", body: JSON.stringify(settings) });
      setNotice("Paramètres enregistrés.");
      await loadSection("settings");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  if (!user) {
    return (
      <main className="admin-login-shell">
        <form className="admin-login-card" onSubmit={login}>
          <a className="admin-wordmark" href="/">MARCHÉO<span>ADMIN</span></a>
          <p className="admin-eyebrow">ESPACE SÉCURISÉ</p>
          <h1>Administration</h1>
          <p>Connectez-vous avec un compte administrateur configuré sur le serveur.</p>
          <label>E-mail<input type="email" name="email" autoComplete="username" required /></label>
          <label>Mot de passe<input type="password" name="password" autoComplete="current-password" required /></label>
          {error && <p className="admin-alert" role="alert">{error}</p>}
          <button className="admin-primary" type="submit" disabled={loginBusy}>{loginBusy ? "Connexion…" : "Se connecter"}</button>
          {loading && <p className="admin-muted">Vérification de la session…</p>}
          <a className="admin-back-link" href="/">← Retour au site</a>
        </form>
      </main>
    );
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <a className="admin-wordmark" href="/">MARCHÉO<span>ADMIN</span></a>
        <p className="admin-sidebar-caption">GESTION DE LA PLATEFORME</p>
        <nav aria-label="Administration">
          {sections.map(({ id, label, icon: Icon }) => (
            <button key={id} className={section === id ? "admin-nav-item active" : "admin-nav-item"} onClick={() => setSection(id)}>
              <Icon size={17} />{label}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <span><ShieldCheck size={15} /> {user.firstName} {user.lastName}</span>
          <button onClick={logout}><LogOut size={15} /> Déconnexion</button>
          <a href="/"><ArrowLeft size={15} /> Retour au site</a>
        </div>
      </aside>
      <main className="admin-main">
        <header className="admin-topbar"><div><p className="admin-eyebrow">MARCHÉO / ADMIN</p><h1>{sections.find((item) => item.id === section)?.label}</h1></div><span className="admin-user-chip">{user.email}</span></header>
        {error && <p className="admin-alert" role="alert">{error}</p>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {loading ? <div className="admin-loading">Chargement des données…</div> : (
          <>
            {section === "dashboard" && dashboard && <DashboardView data={dashboard} />}
            {section === "products" && <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Catalogue produits</h2><p>Les fiches publiques doivent être publiées et conformes aux règles fournisseurs.</p></div><button className="admin-primary" onClick={() => setDraft(blankDraft(categories[0]?.id))}><Plus size={16} /> Nouveau produit</button></div>
              <div className="admin-toolbar"><label><Search size={16} /><input placeholder="Rechercher un produit" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void loadSection("products"); }} /></label><select value={productStatus} onChange={(event) => { setProductStatus(event.target.value); window.setTimeout(() => void loadSection("products"), 0); }}><option value="">Tous les statuts</option><option value="draft">Brouillon</option><option value="pending">En attente</option><option value="published">Publié</option><option value="archived">Archivé</option></select></div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Produit</th><th>Catégorie</th><th>Prix</th><th>Stock</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
                {products.map((product) => <tr key={product.id}><td><div className="admin-product-cell">{product.images[0] && <img src={product.images[0].url} alt="" />}<strong>{product.name}</strong></div></td><td>{product.category.name}</td><td>{formatPrice(product.priceTnd)} / {product.unit}</td><td>{product.inventory?.quantity ?? 0} {product.unit}</td><td><span className={`admin-status ${product.status}`}>{product.status}</span></td><td><button className="admin-text-button" onClick={() => editProduct(product)}>Modifier</button><button className="admin-icon-danger" aria-label={`Supprimer ${product.name}`} onClick={() => void deleteProduct(product)}><Trash2 size={15} /></button></td></tr>)}
                {!products.length && <tr><td colSpan={6}>Aucun produit trouvé.</td></tr>}
              </tbody></table></div>
            </section>}
            {section === "categories" && <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Catégories</h2><p>Les catégories visibles alimentent la navigation publique.</p></div></div>
              <form className="admin-category-form" onSubmit={createCategory}>
                <input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Nom de catégorie" minLength={2} required />
                <label className="admin-file-button">Photo de catégorie<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                  setCategoryImageFile(event.target.files?.[0] ?? null);
                  event.currentTarget.value = "";
                }} /></label>
                {categoryImagePreview && <img className="admin-category-preview" src={categoryImagePreview} alt="Aperçu de la photo de catégorie" />}
                <button className="admin-primary" disabled={categorySaving}>{categorySaving ? "Enregistrement…" : <><Plus size={16} /> Ajouter</>}</button>
              </form>
              <div className="admin-table-wrap"><table className="admin-table">
                <thead><tr><th>Catégorie</th><th>Photo</th><th>Identifiant</th><th>Produits</th><th>Actions</th></tr></thead>
                <tbody>{categories.map((category) => <tr key={category.id}>
                  <td>{category.name}</td>
                  <td><div className="admin-category-image-cell">
                    {category.imageUrl ? <img className="admin-category-thumb" src={category.imageUrl} alt={category.name} /> : <span className="admin-no-image">Sans photo</span>}
                    <label className="admin-file-button admin-category-file-button">
                      {categoryImageSavingId === category.id ? "Envoi…" : "Changer"}
                      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={categoryImageSavingId === category.id} onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void updateCategoryImage(category, file);
                        event.currentTarget.value = "";
                      }} />
                    </label>
                  </div></td>
                  <td>{category.slug}</td>
                  <td>{category._count?.products ?? 0}</td>
                  <td><button className="admin-text-button" onClick={() => void editCategory(category)}>Modifier</button><button className="admin-text-button danger" onClick={() => void deleteCategory(category)}>Supprimer</button></td>
                </tr>)}
                {!categories.length && <tr><td colSpan={5}>Aucune catégorie.</td></tr>}
                </tbody>
              </table></div>
            </section>}
            {section === "inventory" && <section className="admin-panel"><h2>Inventaire</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Produit</th><th>Quantité</th><th>Réservé</th><th>Disponible</th><th>Seuil bas</th><th>Action</th></tr></thead><tbody>{inventory.map((entry) => { const product = entry.product as { id: string; name: string; unit: string }; return <tr key={product.id}><td>{product.name}</td><td><input className="admin-stock-input" type="number" min={Number(entry.reservedQty)} step="0.001" defaultValue={String(entry.quantity)} aria-label={`Quantité ${product.name}`} onBlur={(event) => { if (Number(event.target.value) !== Number(entry.quantity)) void updateInventory({ ...entry, quantity: event.target.value }); }} /> {product.unit}</td><td>{String(entry.reservedQty)}</td><td>{String(entry.availableQuantity)} {product.unit}</td><td>{String(entry.lowStockAt)}</td><td><span className={entry.isLowStock ? "admin-status rejected" : "admin-status published"}>{entry.isLowStock ? "Stock faible" : "OK"}</span></td></tr>; })}{!inventory.length && <tr><td colSpan={6}>Aucun stock enregistré.</td></tr>}</tbody></table></div></section>}
            {section === "suppliers" && <section className="admin-panel"><h2>Fournisseurs</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Entreprise</th><th>Contact</th><th>Statut</th><th>Produits</th><th>Validation</th></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td>{supplier.name}</td><td>{supplier.email ?? supplier.phone ?? "—"}</td><td><span className={`admin-status ${supplier.status}`}>{supplier.status}</span></td><td>{supplier._count?.products ?? 0}</td><td>{supplier.status === "pending" && <><button className="admin-text-button" onClick={() => void updateSupplier(supplier, "approved")}>Approuver</button><button className="admin-text-button danger" onClick={() => void updateSupplier(supplier, "rejected")}>Refuser</button></>}</td></tr>)}</tbody></table></div></section>}
            {section === "orders" && <section className="admin-panel"><h2>Commandes</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Numéro</th><th>Client</th><th>Date</th><th>Total</th><th>Statut</th><th>Étape suivante</th></tr></thead><tbody>{orders.map((entry) => { const status = String(entry.status); const next = allowedOrderTransitions[status] ?? []; return <tr key={String(entry.id)}><td>{String(entry.orderNumber)}</td><td>{String((entry.user as { email?: string })?.email ?? "—")}</td><td>{new Date(String(entry.createdAt)).toLocaleDateString("fr-TN")}</td><td>{formatPrice(Number(entry.totalTnd))}</td><td>{status}</td><td>{next.map((nextStatus) => <button key={nextStatus} className={`admin-text-button ${nextStatus === "cancelled" ? "danger" : ""}`} onClick={() => void updateOrder(String(entry.id), nextStatus)}>{nextStatus}</button>)}</td></tr>; })}</tbody></table></div></section>}
            {section === "customers" && <section className="admin-panel"><h2>Clients</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Nom</th><th>E-mail</th><th>Téléphone</th><th>Commandes</th><th>Accès</th></tr></thead><tbody>{customers.map((entry) => <tr key={String(entry.id)}><td>{String(entry.firstName)} {String(entry.lastName)}</td><td>{String(entry.email)}</td><td>{String(entry.phone ?? "—")}</td><td>{String((entry._count as { orders: number })?.orders ?? 0)}</td><td><button className="admin-text-button" onClick={() => void updateCustomer(String(entry.id), !Boolean(entry.isActive))}>{entry.isActive ? "Désactiver" : "Réactiver"}</button></td></tr>)}</tbody></table></div></section>}
            {section === "delivery" && <section className="admin-panel"><h2>Zones de livraison</h2><p>Les nouvelles zones restent inactives jusqu’à activation explicite.</p><form className="admin-zone-form" onSubmit={saveDeliveryZone}><label>Nom<input value={zoneDraft.name} onChange={(event) => setZoneDraft({ ...zoneDraft, name: event.target.value })} minLength={2} required /></label><label>Ville<input value={zoneDraft.city} onChange={(event) => setZoneDraft({ ...zoneDraft, city: event.target.value })} required /></label><label>Frais (TND)<input type="number" min="0" step="0.001" value={zoneDraft.feeTnd} onChange={(event) => setZoneDraft({ ...zoneDraft, feeTnd: event.target.value })} required /></label><label>Codes postaux (virgules)<input value={zoneDraft.postalCodes} onChange={(event) => setZoneDraft({ ...zoneDraft, postalCodes: event.target.value })} placeholder="1000, 2000" /></label><button className="admin-primary"><Plus size={16} /> Ajouter la zone</button></form><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Zone</th><th>Ville</th><th>Frais</th><th>Codes postaux</th><th>Commandes</th><th>État</th></tr></thead><tbody>{deliveryZones.map((zone) => <tr key={zone.id}><td>{zone.name}</td><td>{zone.city}</td><td>{formatPrice(zone.feeTnd)}</td><td>{zone.postalCodes.join(", ") || "—"}</td><td>{zone._count?.orders ?? 0}</td><td><button className="admin-text-button" onClick={() => void updateZone(zone)}>{zone.isActive ? "Désactiver" : "Activer"}</button></td></tr>)}</tbody></table></div></section>}
            {section === "settings" && <section className="admin-panel"><h2>Paramètres du magasin</h2><form className="admin-settings-form" onSubmit={saveSettings}><label>Nom affiché<input value={settings.storeName} onChange={(event) => setSettings({ ...settings, storeName: event.target.value })} minLength={2} required /></label><label>Devise<input value="TND" readOnly /></label><label>Pays<input value="TN" readOnly /></label><label>Seuil de stock faible<input type="number" min="0" value={settings.lowStockThreshold} onChange={(event) => setSettings({ ...settings, lowStockThreshold: Number(event.target.value) })} required /></label><button className="admin-primary">Enregistrer les paramètres</button></form></section>}
          </>
        )}
      </main>
      {draft && <ProductEditor draft={draft} setDraft={setDraft} categories={categories} suppliers={suppliers} saving={saving} onClose={() => setDraft(null)} onSave={saveProduct} onImages={addImages} onMoveImage={moveImage} onRemoveImage={removeImage} />}
    </div>
  );
}

function DashboardView({ data }: { data: Dashboard }) {
  const metrics = [
    ["Produits", data.metrics.totalProducts],
    ["Produits publiés", data.metrics.publishedProducts],
    ["En attente", data.metrics.pendingProducts],
    ["Commandes", data.metrics.totalOrders],
    ["Revenus encaissés", formatPrice(data.metrics.revenueTnd)],
    ["Stocks faibles", data.metrics.lowStockProducts],
  ];
  const maxRevenue = Math.max(...data.revenueByDay.map((item) => item.amountTnd), 1);
  return (
    <>
      <div className="admin-metric-grid">{metrics.map(([label, value]) => <article className="admin-metric" key={String(label)}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <div className="admin-dashboard-grid">
        <section className="admin-panel"><h2>Revenus payés · 7 jours</h2><div className="admin-bars">{data.revenueByDay.map((day) => <div className="admin-bar-column" key={day.date}><span>{formatPrice(day.amountTnd)}</span><i style={{ height: `${Math.max(4, day.amountTnd / maxRevenue * 100)}%` }} /><small>{new Date(day.date).toLocaleDateString("fr-TN", { weekday: "short" })}</small></div>)}</div></section>
        <section className="admin-panel"><h2>Stocks faibles</h2>{data.lowStock.map((item) => <p className="admin-list-row" key={item.productId}>{item.name}<strong>{item.availableQuantity} {item.unit}</strong></p>)}{!data.lowStock.length && <p>Aucun stock faible enregistré.</p>}</section>
      </div>
      <section className="admin-panel"><h2>Commandes récentes</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Commande</th><th>Client</th><th>Statut</th><th>Total</th></tr></thead><tbody>{data.recentOrders.map((order) => <tr key={order.id}><td>{order.orderNumber}</td><td>{order.customer} · {order.email}</td><td>{order.status}</td><td>{formatPrice(order.totalTnd)}</td></tr>)}</tbody></table></div></section>
    </>
  );
}

function ProductEditor({
  draft,
  setDraft,
  categories,
  suppliers,
  saving,
  onClose,
  onSave,
  onImages,
  onMoveImage,
  onRemoveImage,
}: {
  draft: ProductDraft;
  setDraft: (draft: ProductDraft) => void;
  categories: Category[];
  suppliers: Supplier[];
  saving: boolean;
  onClose: () => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onImages: (files: FileList | null) => void;
  onMoveImage: (index: number, direction: -1 | 1) => void;
  onRemoveImage: (index: number) => void;
}) {
  const update = <K extends keyof ProductDraft>(field: K, value: ProductDraft[K]) => setDraft({ ...draft, [field]: value });
  return (
    <div className="admin-modal-backdrop" role="presentation">
      <section className="admin-editor" role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
        <header><div><p className="admin-eyebrow">CATALOGUE</p><h2 id="product-editor-title">{draft.id ? "Modifier le produit" : "Nouveau produit"}</h2></div><button onClick={onClose} aria-label="Fermer"><X size={20} /></button></header>
        <form onSubmit={onSave}>
          <div className="admin-form-grid">
            <label>Nom du produit<input value={draft.name} onChange={(event) => update("name", event.target.value)} minLength={2} required /></label>
            <label>Catégorie<select value={draft.categoryId} onChange={(event) => update("categoryId", event.target.value)} required><option value="">Sélectionner</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="admin-form-wide">Description<textarea value={draft.description} onChange={(event) => update("description", event.target.value)} minLength={5} rows={4} required /></label>
            <label>Prix (TND)<input type="number" step="0.001" min="0.001" value={draft.priceTnd} onChange={(event) => update("priceTnd", event.target.value)} required /></label>
            <label>Unité<select value={draft.unit} onChange={(event) => update("unit", event.target.value as ProductDraft["unit"])}>{["kg", "g", "piece", "litre", "pack"].map((unit) => <option key={unit}>{unit}</option>)}</select></label>
            <label>Quantité en stock<input type="number" min="0" step="0.001" value={draft.quantity} onChange={(event) => update("quantity", event.target.value)} required /></label>
            <label>Seuil stock faible<input type="number" min="0" step="0.001" value={draft.lowStockAt} onChange={(event) => update("lowStockAt", event.target.value)} required /></label>
            <label>Quantité minimale<input type="number" min="0.001" step="0.001" value={draft.minOrderQty} onChange={(event) => update("minOrderQty", event.target.value)} required /></label>
            <label>Origine<input value={draft.origin} onChange={(event) => update("origin", event.target.value)} minLength={2} required /></label>
            <label>Source<select value={draft.source} onChange={(event) => update("source", event.target.value as ProductDraft["source"])}><option value="marcha_direct">MARCHÉO Direct</option><option value="marketplace">Marketplace</option></select></label>
            {draft.source === "marketplace" && <label>Fournisseur approuvé<select value={draft.supplierId} onChange={(event) => update("supplierId", event.target.value)} required><option value="">Sélectionner</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>}
            <label>Publication<select value={draft.status} onChange={(event) => update("status", event.target.value as ProductDraft["status"])}>{["draft", "pending", "published", "archived"].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
            <label className="admin-checkbox-label"><input type="checkbox" checked={draft.isFeatured} onChange={(event) => update("isFeatured", event.target.checked)} /> Produit à la une</label>
          </div>
          <div className="admin-image-upload"><label>Photos produit (JPG, PNG ou WebP · 8 Mo max · 8 images)<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { onImages(event.target.files); event.currentTarget.value = ""; }} /></label><div className="admin-image-list">{draft.images.map((image, index) => <div className="admin-image-item" key={image.key}><img src={image.preview} alt={`Aperçu ${index + 1}`} /><span>{index + 1}</span><button type="button" onClick={() => onMoveImage(index, -1)} aria-label="Déplacer vers le début" disabled={index === 0}>↑</button><button type="button" onClick={() => onMoveImage(index, 1)} aria-label="Déplacer vers la fin" disabled={index === draft.images.length - 1}>↓</button><button type="button" onClick={() => onRemoveImage(index)} aria-label="Supprimer l’image"><Trash2 size={14} /></button></div>)}</div></div>
          <footer><button type="button" className="admin-secondary" onClick={onClose}>Annuler</button><button className="admin-primary" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer le produit"}</button></footer>
        </form>
      </section>
    </div>
  );
}
