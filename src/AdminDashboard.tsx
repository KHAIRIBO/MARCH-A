import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  Boxes,
  ClipboardList,
  FolderTree,
  History,
  LayoutDashboard,
  LogOut,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Store,
  Truck,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  UserCog,
  Users,
  Wallet,
  Landmark,
  X,
} from "lucide-react";
import { apiRequest } from "./api";
import { formatPrice } from "./data";
import AdminCategoriesPanel from "./AdminCategoriesPanel";
import AdminPromotionsPanel from "./AdminPromotionsPanel";
import { AdminActivityPanel, AdminEmployeesPanel, AdminFinancePanel, AdminWalletPanel } from "./AdminStaffPanels";
import "./admin.css";

type AdminSection = "dashboard" | "products" | "categories" | "promotions" | "inventory" | "suppliers" | "orders" | "customers" | "employees" | "activity" | "wallet" | "finance" | "delivery" | "settings";
type AdminUser = { id: string; email: string; firstName: string; lastName: string; roles: string[] };
type Category = { id: string; name: string; slug: string; imageUrl: string | null; description?: string | null; isVisible?: boolean; sortOrder?: number; parentId?: string | null; _count?: { products: number } };
type Supplier = { id: string; name: string; email: string | null; phone: string | null; status: string; _count?: { products: number } };
type DeliveryZone = { id: string; name: string; city: string; feeTnd: number; isActive: boolean; postalCodes: string[]; _count?: { orders: number } };
type AdminProduct = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  description: string;
  categoryId: string;
  category: { id: string; name: string };
  priceTnd: number;
  purchasePriceTnd: number | null;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplierId: string | null;
  status: "draft" | "pending" | "published" | "archived";
  createdAt: string;
  updatedAt: string;
  imageStatus: "missing" | "unverified" | "verified" | "needs_review";
  priceStatus: "unverified" | "verified" | "needs_review";
  categoryStatus: "unverified" | "verified" | "needs_review";
  priceSourceName: string | null;
  priceSourceUrl: string | null;
  pricePackageSize: string | null;
  imageSourceName: string | null;
  imageSourceUrl: string | null;
  imageUsageRights: string | null;
  publicationReady: boolean;
  isFeatured: boolean;
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
  inventory: { quantity: number; reservedQty: number; availableQuantity: number; lowStockAt: number } | null;
  stockVerified: boolean;
};
type ProductCompletion = {
  totalProducts: number;
  publishedProducts: number;
  draftProducts: number;
  pendingProducts: number;
  archivedProducts: number;
  productsWithoutImages: number;
  productsWithUnverifiedPrices: number;
  productsWithUnverifiedCategories: number;
  productsWithoutVerifiedStock: number;
  productsReadyToPublish: number;
  productsWithZeroStock: number;
  productsUnavailableForPurchase: number;
};
type Dashboard = {
  metrics: {
    totalProducts: number;
    publishedProducts: number;
    pendingProducts: number;
    totalOrders: number;
    revenueTnd: number;
    creditSalesTnd?: number;
    lowStockProducts: number;
  };
  revenueByDay: { date: string; amountTnd: number }[];
  lowStock: { productId: string; name: string; availableQuantity: number; unit: string }[];
  recentOrders: { id: string; orderNumber: string; status: string; totalTnd: number; customer: string; email: string }[];
};
type DraftImage = { key: string; url?: string; file?: File; preview: string };
type StockImageResult = { id: number; thumbnailUrl: string; previewUrl: string; importUrl: string; photographer: string; pageUrl: string };
type ProductDraft = {
  id?: string;
  name: string;
  description: string;
  sku: string;
  categoryId: string;
  priceTnd: string;
  purchasePriceTnd: string;
  unit: AdminProduct["unit"];
  quantity: string;
  lowStockAt: string;
  minOrderQty: string;
  origin: string;
  source: AdminProduct["source"];
  supplierId: string;
  status: AdminProduct["status"];
  imageStatus: AdminProduct["imageStatus"];
  priceStatus: AdminProduct["priceStatus"];
  categoryStatus: AdminProduct["categoryStatus"];
  priceSourceName: string;
  priceSourceUrl: string;
  pricePackageSize: string;
  imageSourceName: string;
  imageSourceUrl: string;
  imageUsageRights: string;
  isFeatured: boolean;
  images: DraftImage[];
};

const sections: { id: AdminSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Vue d’ensemble", icon: LayoutDashboard },
  { id: "products", label: "Produits", icon: Package },
  { id: "categories", label: "Catégories", icon: FolderTree },
  { id: "promotions", label: "Promotions", icon: Sparkles },
  { id: "inventory", label: "Inventaire", icon: Boxes },
  { id: "suppliers", label: "Fournisseurs", icon: Store },
  { id: "orders", label: "Commandes", icon: ClipboardList },
  { id: "customers", label: "Clients", icon: Users },
  { id: "employees", label: "Employés", icon: UserCog },
  { id: "activity", label: "Journal", icon: History },
  { id: "wallet", label: "Crédit", icon: Wallet },
  { id: "finance", label: "Finances", icon: Landmark },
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
  sku: "",
  categoryId,
  priceTnd: "",
  purchasePriceTnd: "",
  unit: "kg",
  quantity: "0",
  lowStockAt: "5",
  minOrderQty: "1",
  origin: "",
  source: "marcha_direct",
  supplierId: "",
  status: "draft",
  imageStatus: "missing",
  priceStatus: "unverified",
  categoryStatus: "unverified",
  priceSourceName: "",
  priceSourceUrl: "",
  pricePackageSize: "",
  imageSourceName: "",
  imageSourceUrl: "",
  imageUsageRights: "",
  isFeatured: false,
  images: [],
});

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "La requête a échoué.";
}

function productStatusLabel(product: AdminProduct) {
  if (product.status === "archived") return "Archivé";
  if (product.status === "pending") return "En attente";
  if (product.status === "published" && (product.inventory?.availableQuantity ?? 0) <= 0) return "Rupture de stock";
  if (product.status === "published") return "Publié";
  return "Brouillon";
}

function productReadinessLabels(product: AdminProduct) {
  const labels: string[] = [];
  if (product.images.length === 0 || product.imageStatus === "missing") labels.push("Image manquante");
  else if (product.imageStatus !== "verified") labels.push("Image à vérifier");
  if (product.priceStatus !== "verified") labels.push("Prix à vérifier");
  if (product.categoryStatus !== "verified") labels.push("Catégorie à vérifier");
  if ((product.inventory?.availableQuantity ?? 0) <= 0) labels.push("Indisponible");
  if (product.publicationReady) labels.push("Prêt à publier");
  return labels;
}

export default function AdminDashboard() {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [section, setSection] = useState<AdminSection>("dashboard");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [activityActorId, setActivityActorId] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productStatus, setProductStatus] = useState("");
  const [productCategoryId, setProductCategoryId] = useState("");
  const [productVerification, setProductVerification] = useState("");
  const [productPage, setProductPage] = useState(1);
  const [productPages, setProductPages] = useState(1);
  const [productSort, setProductSort] = useState("updatedAt-desc");
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [productCompletion, setProductCompletion] = useState<ProductCompletion | null>(null);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [bulkStatus, setBulkStatus] = useState<AdminProduct["status"]>("draft");
  const [bulkCategoryId, setBulkCategoryId] = useState("");
  const [bulkPriceTnd, setBulkPriceTnd] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [inventory, setInventory] = useState<Record<string, unknown>[]>([]);
  const [orders, setOrders] = useState<Record<string, unknown>[]>([]);
  const [staff, setStaff] = useState<{ id: string; firstName: string; lastName: string; isActive: boolean }[]>([]);
  const [customers, setCustomers] = useState<Record<string, unknown>[]>([]);
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([]);
  const [settings, setSettings] = useState({ storeName: "MARCHA", currency: "TND", countryCode: "TN", lowStockThreshold: 5, launchEnabled: true, comingSoonMessage: "" });
  const [zoneDraft, setZoneDraft] = useState({ name: "", city: "Tunis", feeTnd: "0", postalCodes: "", isActive: true });
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [productCsv, setProductCsv] = useState<File | null>(null);
  const [stockCsv, setStockCsv] = useState<File | null>(null);
  const [importingStockCsv, setImportingStockCsv] = useState(false);
  const [importingCsv, setImportingCsv] = useState(false);
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [confirmImageRights, setConfirmImageRights] = useState(false);
  const [importingImages, setImportingImages] = useState(false);
  const [imageImportProgress, setImageImportProgress] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [fetchingImageUrl, setFetchingImageUrl] = useState(false);
  const [imageSearchOpen, setImageSearchOpen] = useState(false);
  const [imageSearchQuery, setImageSearchQuery] = useState("");
  const [imageSearchResults, setImageSearchResults] = useState<StockImageResult[]>([]);
  const [imageSearchBusy, setImageSearchBusy] = useState(false);
  const [imageImportingId, setImageImportingId] = useState<number | null>(null);
  const [similarProducts, setSimilarProducts] = useState<AdminProduct[]>([]);
  const [verifyingDraftPrice, setVerifyingDraftPrice] = useState(false);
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
        const [sortBy, sortDirection] = productSort.split("-");
        const params = new URLSearchParams({
          page: String(productPage),
          pageSize: "20",
          sortBy,
          sortDirection,
        });
        if (productSearch.trim()) params.set("search", productSearch.trim());
        if (productStatus) params.set("status", productStatus);
        if (productCategoryId) params.set("categoryId", productCategoryId);
        if (productVerification) params.set("verification", productVerification);
        const [result, categoryResult, supplierResult, completion] = await Promise.all([
          apiRequest<{ products: AdminProduct[]; pagination: { pages: number } }>(`/api/admin/products?${params}`),
          apiRequest<{ categories: Category[] }>("/api/admin/categories"),
          apiRequest<{ suppliers: Supplier[] }>("/api/admin/suppliers?status=approved"),
          apiRequest<ProductCompletion>("/api/admin/products/completion"),
        ]);
        setProducts(result.products);
        setProductPages(result.pagination.pages);
        setProductCompletion(completion);
        setSelectedProductIds([]);
        setStockDrafts({});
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
      } else if (target === "promotions" || target === "employees" || target === "activity" || target === "wallet" || target === "finance") {
        return;
      } else {
        const result = await apiRequest<{ settings: { key: string; value: Record<string, unknown> }[] }>("/api/admin/settings");
        const store = result.settings.find((setting) => setting.key === "store")?.value;
        const inventorySettings = result.settings.find((setting) => setting.key === "inventory")?.value;
        const launchSettings = result.settings.find((setting) => setting.key === "launch")?.value;
        setSettings({
          storeName: typeof store?.brand === "string" ? store.brand : "MARCHA",
          currency: "TND",
          countryCode: "TN",
          lowStockThreshold: typeof inventorySettings?.lowStockThreshold === "number" ? inventorySettings.lowStockThreshold : 5,
          launchEnabled: typeof launchSettings?.enabled === "boolean" ? launchSettings.enabled : true,
          comingSoonMessage: typeof launchSettings?.message === "string" ? launchSettings.message : "",
        });
      }
    } catch (requestError) {
      setError(messageOf(requestError));
      if (target === "dashboard" && user) setUser(null);
    } finally {
      setLoading(false);
    }
  }, [productPage, productSearch, productSort, productStatus, productCategoryId, productVerification, user]);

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

  useEffect(() => {
    if (!draft || draft.name.trim().length < 3) {
      setSimilarProducts([]);
      return;
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      apiRequest<{ products: AdminProduct[] }>(`/api/admin/products?search=${encodeURIComponent(draft.name.trim())}&pageSize=5`, { signal: controller.signal })
        .then((result) => setSimilarProducts(result.products.filter((product) => product.id !== draft.id)))
        .catch(() => undefined);
    }, 250);
    return () => { controller.abort(); clearTimeout(timeout); };
  }, [draft?.name, draft?.id]);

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
      for (const image of newImages) {
        const body = new FormData();
        body.append("images", image.file as File);
        const result = await apiRequest<{ images: { url: string }[] }>("/api/admin/uploads", {
          method: "POST",
          body,
        });
        uploaded.push(...result.images);
      }
      let uploadIndex = 0;
      const imageUrls = draft.images.map((image) => image.file ? uploaded[uploadIndex++].url : image.url as string);
      const payload = {
        name: draft.name,
        sku: draft.sku.trim() || null,
        description: draft.description,
        categoryId: draft.categoryId,
        priceTnd: Number(draft.priceTnd),
        purchasePriceTnd: draft.purchasePriceTnd.trim() ? Number(draft.purchasePriceTnd) : null,
        unit: draft.unit,
        quantity: Number(draft.quantity),
        lowStockAt: Number(draft.lowStockAt),
        minOrderQty: Number(draft.minOrderQty),
        origin: draft.origin,
        source: draft.source,
        supplierId: draft.source === "marketplace" ? draft.supplierId : null,
        status: draft.status,
        imageStatus: draft.images.length ? draft.imageStatus : "missing",
        priceStatus: draft.priceStatus,
        categoryStatus: draft.categoryStatus,
        priceSourceName: draft.priceSourceName.trim() || null,
        priceSourceUrl: draft.priceSourceUrl.trim() || null,
        pricePackageSize: draft.pricePackageSize.trim() || null,
        imageSourceName: draft.imageSourceName.trim() || null,
        imageSourceUrl: draft.imageSourceUrl.trim() || null,
        imageUsageRights: draft.imageUsageRights.trim() || null,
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

  const importProductCsv = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!productCsv) {
      setError("Sélectionnez un fichier CSV.");
      return;
    }
    const form = event.currentTarget;
    const body = new FormData();
    body.append("file", productCsv);
    setImportingCsv(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{
        created: number;
        skippedExisting: number;
        rowsWithoutStock: number;
      }>("/api/admin/products/import-csv", { method: "POST", body });
      form.reset();
      setProductCsv(null);
      await loadSection("products");
      setNotice(
        `${result.created} produit(s) importé(s) en brouillon; ${result.skippedExisting} déjà présent(s). ` +
        `${result.rowsWithoutStock} ligne(s) sans quantité dans le CSV. Ajoutez les images, vérifiez le stock et confirmez l’origine avant publication.`,
      );
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setImportingCsv(false);
    }
  };

  const importStockCsv = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stockCsv) {
      setError("Sélectionnez un fichier CSV.");
      return;
    }
    const form = event.currentTarget;
    const body = new FormData();
    body.append("file", stockCsv);
    setImportingStockCsv(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{
        updated: number;
        failed: number;
        notFound: string[];
        ambiguous: string[];
        invalid: string[];
      }>("/api/admin/products/import-stock-csv", { method: "POST", body });
      form.reset();
      setStockCsv(null);
      await loadSection("products");
      const issues = [...result.notFound, ...result.ambiguous, ...result.invalid];
      setNotice(`${result.updated} stock(s) mis à jour et vérifié(s).${result.failed ? ` ${result.failed} échec(s).` : ""}`);
      if (issues.length) setError(`${issues.length} ligne(s) ignorée(s) : ${issues.slice(0, 4).join(" · ")}`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setImportingStockCsv(false);
    }
  };

  const applyBulkProductChanges = async (changes: {
    status?: AdminProduct["status"];
    categoryId?: string;
    priceTnd?: number;
  }) => {
    if (selectedProductIds.length === 0) {
      setError("Sélectionnez au moins un produit.");
      return;
    }
    setBulkBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ updated: number }>("/api/admin/products/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedProductIds, ...changes }),
      });
      await loadSection("products");
      setNotice(`${result.updated} produit(s) mis à jour.`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBulkBusy(false);
    }
  };

  const verifySelectedPrices = async () => {
    if (!selectedProductIds.length) return;
    setBulkBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ verified: number; needsReview: number; errors: string[] }>(
        "/api/admin/products/verify-prices",
        { method: "POST", body: JSON.stringify({ ids: selectedProductIds }) },
      );
      await loadSection("products");
      setNotice(`${result.verified} prix vérifié(s) par SKU; ${result.needsReview} à contrôler.${result.errors.length ? ` ${result.errors.slice(0, 2).join(" ")}` : ""}`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBulkBusy(false);
    }
  };

  // Shop labels: name, price and a QR code that opens the product page. The till reads
  // the QR and always takes the price from the server, so an old label cannot change it.
  const printProductLabels = async (only?: AdminProduct[]) => {
    const chosen = only ?? (selectedProductIds.length ? products.filter((product) => selectedProductIds.includes(product.id)) : products);
    if (!chosen.length) return;
    const popup = window.open("", "_blank", "width=900,height=700");
    if (!popup) { setError("Autorisez les fenêtres pop-up pour imprimer les étiquettes."); return; }
    const { default: QRCode } = await import("qrcode");
    const unitLabels: Record<string, string> = { kg: "le kg", g: "les 100 g", piece: "la pièce", litre: "le litre", pack: "le pack" };
    const escape = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] as string));
    const labels = await Promise.all(chosen.map(async (product) => {
      const qr = await QRCode.toDataURL(`${window.location.origin}/produits/${encodeURIComponent(product.id)}`, { width: 260, margin: 1, errorCorrectionLevel: "M" });
      return `<div class="l"><img src="${qr}" alt=""><div class="i"><b>${escape(product.name)}</b><span class="p">${product.priceTnd.toFixed(3).replace(".", ",")} DT</span><small>${escape(unitLabels[product.unit] ?? product.unit)}${product.sku ? ` · ${escape(product.sku)}` : ""}</small><small class="m">MARCHA · scannez pour payer</small></div></div>`;
    }));
    popup.document.write(`<!doctype html><html><head><title>Étiquettes MARCHA</title><style>
      @page{margin:8mm}body{font-family:system-ui,sans-serif;margin:0;display:grid;grid-template-columns:repeat(3,1fr);gap:6mm}
      .l{display:flex;gap:8px;align-items:center;border:1px dashed #888;border-radius:6px;padding:8px;break-inside:avoid}
      img{width:86px;height:86px}.i{display:grid;gap:2px;min-width:0}b{font-size:13px;line-height:1.2}
      .p{font-size:20px;font-weight:800;color:#064b2d}small{font-size:10px;color:#555}.m{color:#087f42;font-weight:700}
    </style></head><body>${labels.join("")}</body></html>`);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 300);
  };

  const verifySelectedImages = async () => {
    if (!selectedProductIds.length) return;
    setBulkBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ reachable: number; needsReview: number; errors: string[] }>(
        "/api/admin/products/verify-images",
        { method: "POST", body: JSON.stringify({ ids: selectedProductIds }) },
      );
      await loadSection("products");
      setNotice(`${result.reachable} image(s) accessible(s); ${result.needsReview} fiche(s) restent à valider visuellement et côté droits.${result.errors.length ? ` ${result.errors.slice(0, 2).join(" ")}` : ""}`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBulkBusy(false);
    }
  };

  const publishReadyProducts = async () => {
    setBulkBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ published: number; notReady: number }>(
        "/api/admin/products/publish-ready",
        { method: "POST" },
      );
      await loadSection("products");
      setNotice(`${result.published} produit(s) publiés; ${result.notReady} nécessitent encore une vérification.`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBulkBusy(false);
    }
  };

  const saveSelectedStock = async () => {
    if (selectedProductIds.length === 0) {
      setError("Sélectionnez au moins un produit.");
      return;
    }
    const productsById = new Map(products.map((product) => [product.id, product]));
    const updates = selectedProductIds.map((id) => {
      const value = stockDrafts[id] ?? String(productsById.get(id)?.inventory?.quantity ?? "");
      return { id, value, quantity: Number(value) };
    });
    if (updates.some((update) => update.value.trim() === "" || !Number.isFinite(update.quantity) || update.quantity < 0)) {
      setError("Saisissez une quantité réelle et valide pour chaque produit sélectionné.");
      return;
    }
    setBulkBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiRequest<{ updated: string[]; failed: { id: string; message: string }[] }>(
        "/api/admin/products/bulk-stock",
        { method: "PATCH", body: JSON.stringify({ updates: updates.map(({ id, quantity }) => ({ id, quantity })) }) },
      );
      await loadSection("products");
      setNotice(`${result.updated.length} stock(s) enregistré(s) et journalisé(s).`);
      if (result.failed.length) {
        setError(`${result.failed.length} stock(s) ont échoué : ${result.failed.slice(0, 3).map((item) => item.message).join(" ")}`);
      }
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setBulkBusy(false);
    }
  };

  const importProductImages = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (imageFiles.length === 0) {
      setError("Sélectionnez les photos à importer.");
      return;
    }
    if (!confirmImageRights) {
      setError("Confirmez que MARCHA est autorisé à utiliser ces photos.");
      return;
    }
    const form = event.currentTarget;
    setImportingImages(true);
    setError("");
    setNotice("");
    setImageImportProgress("");
    let uploaded = 0;
    const failures: string[] = [];
    try {
      for (let index = 0; index < imageFiles.length; index += 1) {
        const file = imageFiles[index];
        const body = new FormData();
        body.append("image", file);
            body.append("rightsConfirmed", "true");
        setImageImportProgress(`${index + 1} / ${imageFiles.length} · ${file.name}`);
        try {
          await apiRequest("/api/admin/products/images/by-sku", { method: "POST", body });
          uploaded += 1;
        } catch (requestError) {
          failures.push(`${file.name}: ${messageOf(requestError)}`);
        }
      }
      form.reset();
      setImageFiles([]);
      setConfirmImageRights(false);
      await loadSection("products");
      setNotice(`${uploaded} photo(s) téléversée(s) et associée(s) à leur produit.`);
      if (failures.length) setError(`${failures.length} photo(s) non importée(s) : ${failures.slice(0, 3).join(" · ")}`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setImportingImages(false);
      setImageImportProgress("");
    }
  };

  const toggleProductSelection = (id: string, selected: boolean) => {
    setSelectedProductIds((current) => selected
      ? current.includes(id) ? current : [...current, id]
      : current.filter((productId) => productId !== id));
  };

  const toggleVisibleProducts = (selected: boolean) => {
    const visibleIds = products.map((product) => product.id);
    setSelectedProductIds((current) => selected
      ? [...new Set([...current, ...visibleIds])]
      : current.filter((id) => !visibleIds.includes(id)));
  };

  const editProduct = (product: AdminProduct) => setDraft({
    id: product.id,
    name: product.name,
    sku: product.sku ?? "",
    description: product.description,
    categoryId: product.categoryId,
    priceTnd: String(product.priceTnd),
    purchasePriceTnd: product.purchasePriceTnd != null ? String(product.purchasePriceTnd) : "",
    unit: product.unit,
    quantity: String(product.inventory?.quantity ?? 0),
    lowStockAt: String(product.inventory?.lowStockAt ?? 5),
    minOrderQty: String(product.minOrderQty),
    origin: product.origin,
    source: product.source,
    supplierId: product.supplierId ?? "",
    status: product.status,
    imageStatus: product.imageStatus,
    priceStatus: product.priceStatus,
    categoryStatus: product.categoryStatus,
    priceSourceName: product.priceSourceName ?? "",
    priceSourceUrl: product.priceSourceUrl ?? "",
    pricePackageSize: product.pricePackageSize ?? "",
    imageSourceName: product.imageSourceName ?? "",
    imageSourceUrl: product.imageSourceUrl ?? "",
    imageUsageRights: product.imageUsageRights ?? "",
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

  const productToPayload = (product: AdminProduct, overrides: { priceTnd?: number; status?: AdminProduct["status"]; quantity?: number } = {}) => ({
    name: product.name,
    sku: product.sku,
    description: product.description,
    categoryId: product.categoryId,
    priceTnd: overrides.priceTnd ?? product.priceTnd,
    purchasePriceTnd: product.purchasePriceTnd,
    unit: product.unit,
    quantity: overrides.quantity ?? (product.inventory?.quantity ?? 0),
    lowStockAt: product.inventory?.lowStockAt ?? 5,
    minOrderQty: product.minOrderQty,
    origin: product.origin,
    source: product.source,
    supplierId: product.source === "marketplace" ? product.supplierId : null,
    status: overrides.status ?? product.status,
    imageStatus: product.images.length ? product.imageStatus : "missing",
    priceStatus: product.priceStatus,
    categoryStatus: product.categoryStatus,
    priceSourceName: product.priceSourceName,
    priceSourceUrl: product.priceSourceUrl,
    pricePackageSize: product.pricePackageSize,
    imageSourceName: product.imageSourceName,
    imageSourceUrl: product.imageSourceUrl,
    imageUsageRights: product.imageUsageRights,
    isFeatured: product.isFeatured,
    imageUrls: product.images.map((image) => image.url),
  });

  const quickUpdateProduct = async (
    product: AdminProduct,
    overrides: { priceTnd?: number; status?: AdminProduct["status"]; quantity?: number },
    successMessage: string,
  ) => {
    try {
      await apiRequest(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify(productToPayload(product, overrides)),
      });
      setNotice(successMessage);
      await loadSection("products");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const togglePublishProduct = (product: AdminProduct) => {
    const nextStatus = product.status === "published" ? "draft" : "published";
    void quickUpdateProduct(
      product,
      { status: nextStatus },
      nextStatus === "published" ? "Produit publié." : "Produit dépublié (remis en brouillon).",
    );
  };

  const archiveProduct = (product: AdminProduct) => {
    if (!window.confirm(`Archiver « ${product.name} » ? Il ne sera plus visible mais reste conservé.`)) return;
    void quickUpdateProduct(product, { status: "archived" }, "Produit archivé.");
  };

  const quickChangePrice = (product: AdminProduct) => {
    const input = window.prompt(`Nouveau prix (TND) pour « ${product.name} »`, String(product.priceTnd));
    if (input === null) return;
    const priceTnd = Number(input);
    if (!Number.isFinite(priceTnd) || priceTnd <= 0) {
      setError("Le prix doit être un nombre supérieur à zéro.");
      return;
    }
    void quickUpdateProduct(product, { priceTnd }, "Prix mis à jour. Il repasse en attente de vérification.");
  };

  const saveQuickStock = (product: AdminProduct) => {
    const value = stockDrafts[product.id];
    if (value === undefined) return;
    const quantity = Number(value);
    if (!Number.isFinite(quantity) || quantity < 0) {
      setError("Le stock doit être un nombre positif ou nul.");
      return;
    }
    void quickUpdateProduct(product, { quantity }, "Stock physique enregistré et vérifié.");
  };

  const duplicateProduct = (product: AdminProduct) => {
    setDraft({
      name: `${product.name} (copie)`,
      sku: product.sku ? `${product.sku}-copie` : "",
      description: product.description,
      categoryId: product.categoryId,
      priceTnd: String(product.priceTnd),
      purchasePriceTnd: product.purchasePriceTnd != null ? String(product.purchasePriceTnd) : "",
      unit: product.unit,
      quantity: "0",
      lowStockAt: String(product.inventory?.lowStockAt ?? 5),
      minOrderQty: String(product.minOrderQty),
      origin: product.origin,
      source: product.source,
      supplierId: product.supplierId ?? "",
      status: "draft",
      imageStatus: product.images.length ? "unverified" : "missing",
      priceStatus: "unverified",
      categoryStatus: "unverified",
      priceSourceName: product.priceSourceName ?? "",
      priceSourceUrl: product.priceSourceUrl ?? "",
      pricePackageSize: product.pricePackageSize ?? "",
      imageSourceName: "",
      imageSourceUrl: "",
      imageUsageRights: "",
      isFeatured: false,
      images: product.images.map((image) => ({ key: crypto.randomUUID(), url: image.url, preview: image.url })),
    });
    setNotice("Produit dupliqué en brouillon — vérifiez le prix, la photo et la catégorie avant de publier.");
  };

  const viewProduct = (product: AdminProduct) => {
    window.open(`/produits/${product.slug}`, "_blank", "noopener,noreferrer");
  };

  const addImages = (files: FileList | null) => {
    if (!files || !draft) return;
    const incoming = Array.from(files);
    if (draft.images.length + incoming.length > 8) {
      setError("Maximum 8 images par produit.");
      return;
    }
    const invalid = incoming.find((file) =>
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 3 * 1024 * 1024,
    );
    if (invalid) {
      setError("Utilisez des images JPG, PNG ou WebP de 3 Mo maximum (limite Vercel).");
      return;
    }
    setError("");
    setDraft({ ...draft, imageStatus: "unverified", imageSourceName: "", imageSourceUrl: "", imageUsageRights: "", images: [...draft.images, ...incoming.map((file) => ({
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
    const images = draft.images.filter((_, position) => position !== index);
    setDraft({
      ...draft,
      images,
      imageStatus: images.length ? "unverified" : "missing",
      imageSourceName: "",
      imageSourceUrl: "",
      imageUsageRights: "",
    });
  };

  const verifyDraftPrice = async () => {
    if (!draft?.id || !draft.sku.trim()) return;
    setVerifyingDraftPrice(true);
    setError("");
    try {
      const result = await apiRequest<{ verified: number; needsReview: number; errors: string[] }>(
        "/api/admin/products/verify-prices",
        { method: "POST", body: JSON.stringify({ ids: [draft.id] }) },
      );
      const refreshed = await apiRequest<{ products: AdminProduct[] }>(`/api/admin/products?search=${encodeURIComponent(draft.sku.trim())}&pageSize=5`);
      const match = refreshed.products.find((product) => product.id === draft.id);
      if (match) editProduct(match);
      setNotice(result.verified
        ? "Prix vérifié auprès de Carrefour Tunisie et mis à jour."
        : `Correspondance non confirmée : ${result.errors[0] ?? "vérifiez le SKU."}`);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setVerifyingDraftPrice(false);
    }
  };

  const applySimilarProduct = (product: AdminProduct) => {
    if (!draft) return;
    setDraft({ ...draft, categoryId: product.categoryId, unit: product.unit });
    setNotice(`Catégorie et unité reprises de « ${product.name} ». Vérifiez le prix avant d’enregistrer.`);
  };

  const addStoredImage = (url: string, source?: { name: string; url: string; rights: string }) => {
    if (!draft) return;
    if (draft.images.length >= 8) {
      setError("Maximum 8 images par produit.");
      return;
    }
    setError("");
    setDraft({
      ...draft,
      imageStatus: "unverified",
      imageSourceName: source?.name ?? draft.imageSourceName,
      imageSourceUrl: source?.url ?? draft.imageSourceUrl,
      imageUsageRights: source?.rights ?? draft.imageUsageRights,
      images: [...draft.images, { key: crypto.randomUUID(), url, preview: url }],
    });
  };

  const fetchImageFromUrl = async (url: string) => {
    if (!url.trim()) return;
    setFetchingImageUrl(true);
    setError("");
    try {
      const result = await apiRequest<{ image: { url: string } }>("/api/admin/images/fetch-url", {
        method: "POST",
        body: JSON.stringify({ url: url.trim() }),
      });
      addStoredImage(result.image.url);
      setImageUrlInput("");
      setNotice("Photo récupérée depuis l’URL. Complétez la source et les droits avant de la marquer vérifiée.");
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setFetchingImageUrl(false);
    }
  };

  const searchStockImages = async (query: string) => {
    if (!query.trim()) return;
    setImageSearchBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ results: StockImageResult[] }>(`/api/admin/images/search?q=${encodeURIComponent(query.trim())}`);
      setImageSearchResults(result.results);
    } catch (requestError) {
      setError(messageOf(requestError));
      setImageSearchResults([]);
    } finally {
      setImageSearchBusy(false);
    }
  };

  const importStockImage = async (result: StockImageResult) => {
    setImageImportingId(result.id);
    setError("");
    try {
      const imported = await apiRequest<{ image: { url: string }; imageSourceName: string; imageSourceUrl: string; imageUsageRights: string }>(
        "/api/admin/images/import",
        {
          method: "POST",
          body: JSON.stringify({ importUrl: result.importUrl, pageUrl: result.pageUrl, photographer: result.photographer }),
        },
      );
      addStoredImage(imported.image.url, { name: imported.imageSourceName, url: imported.imageSourceUrl, rights: imported.imageUsageRights });
      setNotice("Photo libre de droits ajoutée. Vérifiez qu’elle correspond bien au produit avant de publier.");
      setImageSearchOpen(false);
    } catch (requestError) {
      setError(messageOf(requestError));
    } finally {
      setImageImportingId(null);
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

  useEffect(() => {
    if (section !== "orders") return;
    apiRequest<{ employees: { id: string; firstName: string; lastName: string; isActive: boolean }[] }>("/api/admin/employees")
      .then((result) => setStaff(result.employees))
      .catch(() => setStaff([]));
  }, [section]);

  const assignOrder = async (orderId: string, employeeId: string) => {
    try {
      await apiRequest(`/api/admin/orders/${orderId}/assign`, {
        method: "PATCH",
        body: JSON.stringify({ employeeId: employeeId || null }),
      });
      setNotice(employeeId ? "Commande assignée : l’employé a reçu une notification." : "Commande désassignée.");
      await loadSection("orders");
    } catch (requestError) {
      setError(messageOf(requestError));
    }
  };

  const updateEmployee = async (customerId: string, isEmployee: boolean) => {
    try {
      await apiRequest(`/api/admin/customers/${customerId}/employee`, {
        method: "PATCH",
        body: JSON.stringify({ isEmployee }),
      });
      setNotice(isEmployee ? "Accès employé accordé." : "Accès employé retiré.");
      await loadSection("customers");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Le rôle n’a pas pu être modifié.");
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

  const updateTransferLimit = async (customerId: string, transferDailyLimitTnd: string) => {
    try {
      await apiRequest(`/api/admin/customers/${customerId}`, {
        method: "PATCH",
        body: JSON.stringify({ transferDailyLimitTnd }),
      });
      setNotice("Plafond d’envoi mis à jour.");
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
          isActive: zoneDraft.isActive,
          postalCodes: zoneDraft.postalCodes.split(",").map((code) => code.trim()).filter(Boolean),
        }),
      });
      setNotice(zoneDraft.isActive
        ? "Zone de livraison créée et active : les clients peuvent la choisir au paiement."
        : "Zone de livraison créée, inactive : cliquez sur « Activer » pour la proposer aux clients.");
      setZoneDraft({ name: "", city: "Tunis", feeTnd: "0", postalCodes: "", isActive: true });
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
          <a className="admin-wordmark" href="/">MARCHA<span>ADMIN</span></a>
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
        <a className="admin-wordmark" href="/">MARCHA<span>ADMIN</span></a>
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
        <header className="admin-topbar"><div><p className="admin-eyebrow">MARCHA / ADMIN</p><h1>{sections.find((item) => item.id === section)?.label}</h1></div><span className="admin-user-chip">{user.email}</span></header>
        {error && <p className="admin-alert" role="alert">{error}</p>}
        {notice && <p className="admin-notice" role="status">{notice}</p>}
        {loading ? <div className="admin-loading">Chargement des données…</div> : (
          <>
            {section === "dashboard" && dashboard && <DashboardView data={dashboard} />}
            {section === "products" && <section className="admin-panel">
              <div className="admin-panel-heading"><div><h2>Catalogue produits</h2><p>Publier exige une photo, un prix et une catégorie vérifiés. Un stock nul reste publié comme indisponible.</p></div><button className="admin-primary" onClick={() => setDraft(blankDraft(categories[0]?.id))}><Plus size={16} /> Nouveau produit</button></div>
              {productCompletion && <div className="admin-completion-grid">
                {[
                  ["Total", productCompletion.totalProducts],
                  ["Publiés", productCompletion.publishedProducts],
                  ["Brouillons", productCompletion.draftProducts],
                  ["Images à vérifier", productCompletion.productsWithoutImages],
                  ["Prix à vérifier", productCompletion.productsWithUnverifiedPrices],
                  ["Catégories à vérifier", productCompletion.productsWithUnverifiedCategories],
                  ["Stock nul", productCompletion.productsWithZeroStock],
                  ["Prêts à publier", productCompletion.productsReadyToPublish],
                ].map(([label, value]) => <article key={String(label)}><span>{label}</span><strong>{value}</strong></article>)}
              </div>}
              <form className="admin-csv-import admin-image-import" onSubmit={importProductImages}>
                <div><strong>Importer les photos par EAN / SKU</strong><p>Chaque fichier doit porter le code-barres exact comme nom, par exemple 6191466400023.jpg. Images JPEG, PNG ou WebP, 3 Mo maximum chacune; elles sont converties et vérifiées dans Supabase Storage.</p></div>
                <label>Photos autorisées<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setImageFiles(Array.from(event.currentTarget.files ?? []))} /></label>
                <label className="admin-rights-confirm"><input type="checkbox" checked={confirmImageRights} onChange={(event) => setConfirmImageRights(event.currentTarget.checked)} />Je confirme que MARCHA est autorisé à utiliser ces images.</label>
                <button className="admin-secondary" type="submit" disabled={!imageFiles.length || !confirmImageRights || importingImages}><Upload size={15} />{importingImages ? "Importation…" : "Importer les photos"}</button>
                {imageImportProgress && <small className="admin-import-progress">{imageImportProgress}</small>}
              </form>
              <form className="admin-csv-import" onSubmit={importProductCsv}>
                <div><strong>Importer un catalogue CSV</strong><p>Colonnes requises : product_name, category, price_tnd, unit, stock_quantity. Les nouveaux prix et catégories restent à vérifier; un stock vide demeure à 0 sans inventer de quantité.</p></div>
                <label>Fichier CSV<input type="file" accept=".csv,text/csv" onChange={(event) => setProductCsv(event.currentTarget.files?.[0] ?? null)} /></label>
                <button className="admin-secondary" type="submit" disabled={!productCsv || importingCsv}><Upload size={15} />{importingCsv ? "Importation…" : "Importer le CSV"}</button>
              </form>
              <form className="admin-csv-import" onSubmit={importStockCsv}>
                <div><strong>Importer des stocks par CSV</strong><p>Colonnes requises : product_name, sku, stock_quantity. Le SKU est utilisé en priorité pour trouver le produit; sans SKU, le nom doit être unique. Chaque quantité remplace le stock physique et est aussitôt vérifiée.</p></div>
                <label>Fichier CSV<input type="file" accept=".csv,text/csv" onChange={(event) => setStockCsv(event.currentTarget.files?.[0] ?? null)} /></label>
                <button className="admin-secondary" type="submit" disabled={!stockCsv || importingStockCsv}><Upload size={15} />{importingStockCsv ? "Importation…" : "Importer les stocks"}</button>
              </form>
              <div className="admin-bulk-toolbar">
                <strong>{selectedProductIds.length} sélectionné(s)</strong>
                <label>Statut<select value={bulkStatus} onChange={(event) => setBulkStatus(event.target.value as AdminProduct["status"])}><option value="draft">Brouillon</option><option value="pending">En attente</option><option value="published">Publier les produits prêts</option><option value="archived">Archiver</option></select></label>
                <button className="admin-secondary" type="button" disabled={!selectedProductIds.length || bulkBusy} onClick={() => void applyBulkProductChanges({ status: bulkStatus })}>Appliquer le statut</button>
                <label>Catégorie<select value={bulkCategoryId} onChange={(event) => setBulkCategoryId(event.target.value)}><option value="">Choisir</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                <button className="admin-secondary" type="button" disabled={!selectedProductIds.length || !bulkCategoryId || bulkBusy} onClick={() => void applyBulkProductChanges({ categoryId: bulkCategoryId })}>Changer la catégorie</button>
                <label>Prix commun (TND)<input type="number" min="0.001" step="0.001" value={bulkPriceTnd} onChange={(event) => setBulkPriceTnd(event.target.value)} /></label>
                <button className="admin-secondary" type="button" disabled={!selectedProductIds.length || !bulkPriceTnd || bulkBusy} onClick={() => void applyBulkProductChanges({ priceTnd: Number(bulkPriceTnd) })}>Appliquer le prix</button>
                <button className="admin-secondary" type="button" disabled={!selectedProductIds.length || bulkBusy} onClick={() => void verifySelectedPrices()}>Revérifier les prix sélectionnés</button>
                <button className="admin-secondary" type="button" disabled={!selectedProductIds.length || bulkBusy} onClick={() => void verifySelectedImages()}>Tester les liens photo</button>
                <button className="admin-secondary" type="button" disabled={!products.length} onClick={() => void printProductLabels()} title="Sans sélection : tous les produits affichés">Étiquettes QR prix ({selectedProductIds.length || products.length})</button>
                <button className="admin-primary" type="button" disabled={!selectedProductIds.length || bulkBusy} onClick={() => void saveSelectedStock()}>Enregistrer les stocks sélectionnés</button>
                <button className="admin-primary" type="button" disabled={bulkBusy || !productCompletion?.productsReadyToPublish} onClick={() => void publishReadyProducts()}>Publier tous les produits prêts</button>
              </div>
              <div className="admin-toolbar">
                <label><Search size={16} /><input placeholder="Rechercher par nom ou code-barres" value={productSearch} onChange={(event) => { setProductSearch(event.target.value); setProductPage(1); }} onKeyDown={(event) => { if (event.key === "Enter") void loadSection("products"); }} /></label>
                <select value={productStatus} onChange={(event) => { setProductStatus(event.target.value); setProductPage(1); }}><option value="">Tous les statuts</option><option value="draft">Brouillon</option><option value="pending">En attente</option><option value="published">Publié</option><option value="archived">Archivé</option></select>
                <select value={productCategoryId} onChange={(event) => { setProductCategoryId(event.target.value); setProductPage(1); }} aria-label="Filtrer par catégorie"><option value="">Toutes les catégories</option>{categories.map((category) => <option value={category.id} key={category.id}>{category.name}</option>)}</select>
                <select value={productVerification} onChange={(event) => { setProductVerification(event.target.value); setProductPage(1); }} aria-label="Filtrer par vérification"><option value="">Toutes les vérifications</option><option value="needs_review">À vérifier</option><option value="verified">Vérifié</option></select>
                <select value={productSort} onChange={(event) => setProductSort(event.target.value)} aria-label="Trier les produits"><option value="updatedAt-desc">Plus récents</option><option value="name-asc">Nom A–Z</option><option value="price-asc">Prix croissant</option><option value="price-desc">Prix décroissant</option></select>
              </div>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th><input type="checkbox" checked={products.length > 0 && products.every((product) => selectedProductIds.includes(product.id))} onChange={(event) => toggleVisibleProducts(event.currentTarget.checked)} aria-label="Sélectionner les produits visibles" /></th><th>Produit</th><th>Référence</th><th>Catégorie</th><th>Prix / source</th><th>Stock physique</th><th>Statut</th><th>Contrôles</th><th>À la une</th><th>Créé le</th><th>Modifié le</th><th>Actions</th></tr></thead><tbody>
                {products.map((product) => <tr key={product.id}>
                  <td><input type="checkbox" checked={selectedProductIds.includes(product.id)} onChange={(event) => toggleProductSelection(product.id, event.currentTarget.checked)} aria-label={`Sélectionner ${product.name}`} /></td>
                  <td><div className="admin-product-cell">{product.images[0] && <img src={product.images[0].url} alt="" />}<div><strong>{product.name}</strong>{!product.images.length && product.priceSourceUrl && <a className="admin-text-button" href={product.priceSourceUrl} target="_blank" rel="noopener noreferrer">Voir la fiche source</a>}</div></div></td>
                  <td>{product.sku || "—"}</td>
                  <td>{product.category.name}</td>
                  <td>{formatPrice(product.priceTnd)} / {product.unit}<small className="admin-source-note">{product.priceStatus === "verified" ? product.priceSourceName : "Prix à vérifier"}</small><button type="button" className="admin-text-button" onClick={() => quickChangePrice(product)}>Changer le prix</button></td>
                  <td><input className="admin-stock-input" type="number" min={Number(product.inventory?.reservedQty ?? 0)} step="0.001" value={stockDrafts[product.id] ?? String(product.inventory?.quantity ?? 0)} onChange={(event) => setStockDrafts((current) => ({ ...current, [product.id]: event.target.value }))} aria-label={`Stock physique ${product.name}`} /> {product.unit}<button type="button" className="admin-text-button" onClick={() => saveQuickStock(product)}>Enregistrer</button></td>
                  <td><span className={`admin-status ${product.status === "published" && (product.inventory?.availableQuantity ?? 0) <= 0 ? "out_of_stock" : product.status}`}>{productStatusLabel(product)}</span></td>
                  <td><div className="admin-product-checks">{productReadinessLabels(product).map((label) => <span className={label === "Prêt à publier" ? "ready" : "needs-review"} key={label}>{label}</span>)}</div></td>
                  <td>{product.isFeatured ? "Oui" : "Non"}</td>
                  <td>{new Date(product.createdAt).toLocaleDateString("fr-TN")}</td>
                  <td>{new Date(product.updatedAt).toLocaleDateString("fr-TN")}</td>
                  <td className="admin-product-actions">
                    <button className="admin-text-button" onClick={() => editProduct(product)}>Modifier</button>
                    <button className="admin-text-button" onClick={() => void printProductLabels([product])} title="Imprimer l’étiquette QR de ce produit pour la caisse">QR</button>
                    <button className="admin-text-button" onClick={() => viewProduct(product)}>Voir</button>
                    <button className="admin-text-button" onClick={() => duplicateProduct(product)}>Dupliquer</button>
                    <button className="admin-text-button" disabled={product.status === "archived"} onClick={() => togglePublishProduct(product)}>{product.status === "published" ? "Dépublier" : "Publier"}</button>
                    {product.status !== "archived" && <button className="admin-text-button danger" onClick={() => archiveProduct(product)}>Archiver</button>}
                    <button className="admin-icon-danger" aria-label={`Archiver ou supprimer ${product.name}`} onClick={() => void deleteProduct(product)}><Trash2 size={15} /></button>
                  </td>
                </tr>)}
                {!products.length && <tr><td colSpan={12}>Aucun produit trouvé.</td></tr>}
              </tbody></table></div>
              <div className="admin-pagination"><span>Page {productPage} sur {Math.max(productPages, 1)}</span><button className="admin-secondary" disabled={productPage <= 1} onClick={() => setProductPage((current) => Math.max(current - 1, 1))}>Précédente</button><button className="admin-secondary" disabled={productPage >= productPages} onClick={() => setProductPage((current) => Math.min(current + 1, productPages))}>Suivante</button></div>
            </section>}
            {section === "categories" && <AdminCategoriesPanel categories={categories} onReload={() => loadSection("categories")} onError={setError} onNotice={setNotice} />}
            {section === "promotions" && <AdminPromotionsPanel onError={setError} onNotice={setNotice} />}
            {section === "employees" && <AdminEmployeesPanel onError={setError} onNotice={setNotice} onShowActivity={(employeeId) => { setActivityActorId(employeeId); void loadSection("activity"); }} />}
            {section === "activity" && <AdminActivityPanel onError={setError} onNotice={setNotice} initialActorId={activityActorId} />}
            {section === "wallet" && <AdminWalletPanel onError={setError} onNotice={setNotice} />}
            {section === "finance" && <AdminFinancePanel onError={setError} onNotice={setNotice} />}
            {section === "inventory" && <section className="admin-panel"><h2>Inventaire</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Produit</th><th>Quantité</th><th>Réservé</th><th>Disponible</th><th>Seuil bas</th><th>Action</th></tr></thead><tbody>{inventory.map((entry) => { const product = entry.product as { id: string; name: string; unit: string }; return <tr key={product.id}><td>{product.name}</td><td><input className="admin-stock-input" type="number" min={Number(entry.reservedQty)} step="0.001" defaultValue={String(entry.quantity)} aria-label={`Quantité ${product.name}`} onBlur={(event) => { if (Number(event.target.value) !== Number(entry.quantity)) void updateInventory({ ...entry, quantity: event.target.value }); }} /> {product.unit}</td><td>{String(entry.reservedQty)}</td><td>{String(entry.availableQuantity)} {product.unit}</td><td>{String(entry.lowStockAt)}</td><td><span className={entry.isLowStock ? "admin-status rejected" : "admin-status published"}>{entry.isLowStock ? "Stock faible" : "OK"}</span></td></tr>; })}{!inventory.length && <tr><td colSpan={6}>Aucun stock enregistré.</td></tr>}</tbody></table></div></section>}
            {section === "suppliers" && <section className="admin-panel"><h2>Fournisseurs</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Entreprise</th><th>Contact</th><th>Statut</th><th>Produits</th><th>Validation</th></tr></thead><tbody>{suppliers.map((supplier) => <tr key={supplier.id}><td>{supplier.name}</td><td>{supplier.email ?? supplier.phone ?? "—"}</td><td><span className={`admin-status ${supplier.status}`}>{supplier.status}</span></td><td>{supplier._count?.products ?? 0}</td><td>{supplier.status === "pending" && <><button className="admin-text-button" onClick={() => void updateSupplier(supplier, "approved")}>Approuver</button><button className="admin-text-button danger" onClick={() => void updateSupplier(supplier, "rejected")}>Refuser</button></>}</td></tr>)}</tbody></table></div></section>}
            {section === "orders" && <section className="admin-panel"><h2>Commandes</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Numéro</th><th>Client</th><th>Date</th><th>Total</th><th>Statut</th><th>Employé</th><th>Étape suivante</th></tr></thead><tbody>{orders.map((entry) => { const status = String(entry.status); const next = allowedOrderTransitions[status] ?? []; return <tr key={String(entry.id)}><td>{String(entry.orderNumber)}</td><td>{String((entry.user as { email?: string })?.email ?? "—")}</td><td>{new Date(String(entry.createdAt)).toLocaleDateString("fr-TN")}</td><td>{formatPrice(Number(entry.totalTnd))}</td><td>{status}{entry.deliveryFailedAt && status !== "delivered" ? <small className="admin-delivery-failed">Non livrée : {String(entry.deliveryFailureReason ?? "")}</small> : null}{entry.deliveredAt ? <small className="admin-delivery-ok">Livrée le {new Date(String(entry.deliveredAt)).toLocaleString("fr-TN", { dateStyle: "short", timeStyle: "short" })}</small> : null}</td><td><select className="admin-inline-select" aria-label={`Employé pour ${String(entry.orderNumber)}`} value={String(entry.assignedEmployeeId ?? "")} onChange={(event) => void assignOrder(String(entry.id), event.target.value)}><option value="">Non assignée</option>{staff.filter((member) => member.isActive || member.id === entry.assignedEmployeeId).map((member) => <option key={member.id} value={member.id}>{member.firstName} {member.lastName}</option>)}</select></td><td>{next.map((nextStatus) => <button key={nextStatus} className={`admin-text-button ${nextStatus === "cancelled" ? "danger" : ""}`} onClick={() => void updateOrder(String(entry.id), nextStatus)}>{nextStatus}</button>)}</td></tr>; })}</tbody></table></div></section>}
            {section === "customers" && <section className="admin-panel"><h2>Clients</h2><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Nom</th><th>E-mail</th><th>Téléphone</th><th>N° de compte</th><th>Commandes</th><th>Crédit</th><th>Plafond d’envoi / jour</th><th>Employé</th><th>Accès</th></tr></thead><tbody>{customers.map((entry) => <tr key={String(entry.id)}><td>{String(entry.firstName)} {String(entry.lastName)}</td><td>{String(entry.email)}</td><td>{String(entry.phone ?? "—")}</td><td className="admin-account-number">{entry.accountNumber ? formatAccountNumber(String(entry.accountNumber)) : "—"}</td><td>{String((entry._count as { orders: number })?.orders ?? 0)}</td><td>{formatPrice(Number(entry.walletBalanceTnd ?? 0))}</td><td>{entry.transferDailyLimitTnd === null || entry.transferDailyLimitTnd === undefined ? "—" : <TransferLimitCell value={Number(entry.transferDailyLimitTnd)} onSave={(value) => updateTransferLimit(String(entry.id), value)} />}</td><td><button className="admin-text-button" onClick={() => void updateEmployee(String(entry.id), !Boolean(entry.isEmployee))}>{entry.isEmployee ? "Retirer l’accès employé" : "Nommer employé"}</button></td><td><button className="admin-text-button" onClick={() => void updateCustomer(String(entry.id), !Boolean(entry.isActive))}>{entry.isActive ? "Désactiver" : "Réactiver"}</button></td></tr>)}</tbody></table></div></section>}
            {section === "delivery" && <section className="admin-panel"><h2>Zones de livraison</h2><p>Seules les zones <strong>actives</strong> sont proposées aux clients au moment de commander.</p>{deliveryZones.length > 0 && !deliveryZones.some((zone) => zone.isActive) && <p className="admin-notice-warning" role="status">Aucune zone n’est active : les clients ne peuvent pas commander. Cliquez sur « Activer » sur au moins une zone.</p>}<form className="admin-zone-form" onSubmit={saveDeliveryZone}><label>Nom<input value={zoneDraft.name} onChange={(event) => setZoneDraft({ ...zoneDraft, name: event.target.value })} minLength={2} required /></label><label>Ville<input value={zoneDraft.city} onChange={(event) => setZoneDraft({ ...zoneDraft, city: event.target.value })} required /></label><label>Frais (TND)<input type="number" min="0" step="0.001" value={zoneDraft.feeTnd} onChange={(event) => setZoneDraft({ ...zoneDraft, feeTnd: event.target.value })} required /></label><label>Codes postaux (virgules)<input value={zoneDraft.postalCodes} onChange={(event) => setZoneDraft({ ...zoneDraft, postalCodes: event.target.value })} placeholder="1000, 2000" /></label><label className="admin-checkbox-label"><input type="checkbox" checked={zoneDraft.isActive} onChange={(event) => setZoneDraft({ ...zoneDraft, isActive: event.target.checked })} /> Active tout de suite</label><button className="admin-primary"><Plus size={16} /> Ajouter la zone</button></form><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>Zone</th><th>Ville</th><th>Frais</th><th>Codes postaux</th><th>Commandes</th><th>État</th></tr></thead><tbody>{deliveryZones.map((zone) => <tr key={zone.id}><td>{zone.name}</td><td>{zone.city}</td><td>{formatPrice(zone.feeTnd)}</td><td>{zone.postalCodes.join(", ") || "—"}</td><td>{zone._count?.orders ?? 0}</td><td className="admin-row-actions"><span className={`admin-zone-state ${zone.isActive ? "is-active" : ""}`}>{zone.isActive ? "Active" : "Inactive"}</span><button className={`admin-text-button ${zone.isActive ? "danger" : ""}`} onClick={() => void updateZone(zone)}>{zone.isActive ? "Désactiver" : "Activer"}</button></td></tr>)}</tbody></table></div></section>}
            {section === "settings" && <section className="admin-panel"><h2>Paramètres du magasin</h2><form className="admin-settings-form" onSubmit={saveSettings}><label>Nom affiché<input value={settings.storeName} onChange={(event) => setSettings({ ...settings, storeName: event.target.value })} minLength={2} required /></label><label>Devise<input value="TND" readOnly /></label><label>Pays<input value="TN" readOnly /></label><label>Seuil de stock faible<input type="number" min="0" value={settings.lowStockThreshold} onChange={(event) => setSettings({ ...settings, lowStockThreshold: Number(event.target.value) })} required /></label><button className="admin-primary">Enregistrer les paramètres</button></form>
              <div className="admin-launch-panel">
                <h3>Lancement du site</h3>
                <p>Quand le site n'est pas encore lancé, les visiteurs voient un écran "Bientôt disponible" à la place de la boutique. Cette page d'administration reste accessible dans tous les cas.</p>
                <form onSubmit={saveSettings}>
                  <label className="admin-launch-toggle"><input type="checkbox" checked={settings.launchEnabled} onChange={(event) => setSettings({ ...settings, launchEnabled: event.target.checked })} /><span>{settings.launchEnabled ? "Site en ligne pour le public" : "Site en mode « Bientôt disponible »"}</span></label>
                  {!settings.launchEnabled && <label>Message affiché aux visiteurs<textarea className="admin-launch-message" value={settings.comingSoonMessage} onChange={(event) => setSettings({ ...settings, comingSoonMessage: event.target.value })} maxLength={300} rows={3} placeholder="Nous mettons les dernières touches. Revenez très vite !" /></label>}
                  <button className="admin-primary" type="submit">Enregistrer l'état du site</button>
                </form>
              </div>
            </section>}
          </>
        )}
      </main>
      {draft && <ProductEditor
        draft={draft}
        setDraft={setDraft}
        categories={categories}
        suppliers={suppliers}
        saving={saving}
        onClose={() => { setDraft(null); setImageSearchOpen(false); setImageSearchResults([]); }}
        onSave={saveProduct}
        onImages={addImages}
        onMoveImage={moveImage}
        onRemoveImage={removeImage}
        imageUrlInput={imageUrlInput}
        setImageUrlInput={setImageUrlInput}
        fetchingImageUrl={fetchingImageUrl}
        onFetchImageUrl={fetchImageFromUrl}
        imageSearchOpen={imageSearchOpen}
        setImageSearchOpen={setImageSearchOpen}
        imageSearchQuery={imageSearchQuery}
        setImageSearchQuery={setImageSearchQuery}
        imageSearchResults={imageSearchResults}
        imageSearchBusy={imageSearchBusy}
        imageImportingId={imageImportingId}
        onSearchImages={searchStockImages}
        onImportSearchResult={importStockImage}
        similarProducts={similarProducts}
        onApplySimilarProduct={applySimilarProduct}
        onVerifyPrice={verifyDraftPrice}
        verifyingDraftPrice={verifyingDraftPrice}
      />}
    </div>
  );
}

/** "4821739010" → "4821 7390 10". */
function formatAccountNumber(value: string) {
  return `${value.slice(0, 4)} ${value.slice(4, 8)} ${value.slice(8)}`;
}

/** Daily send limit of one customer: 0 blocks sends. */
function TransferLimitCell({ value, onSave }: { value: number; onSave: (value: string) => Promise<void> }) {
  const [draft, setDraft] = useState(String(value));
  const [saving, setSaving] = useState(false);
  useEffect(() => setDraft(String(value)), [value]);
  const changed = draft.trim().replace(",", ".") !== String(value);
  return (
    <form className="admin-limit-cell" onSubmit={(event) => { event.preventDefault(); setSaving(true); void onSave(draft).finally(() => setSaving(false)); }}>
      <input aria-label="Plafond d’envoi par jour (DT)" inputMode="decimal" value={draft} onChange={(event) => setDraft(event.target.value)} />
      <span>DT</span>
      {changed && <button type="submit" className="admin-text-button" disabled={saving}>{saving ? "…" : "Enregistrer"}</button>}
      {value === 0 && !changed && <small>Envois bloqués</small>}
    </form>
  );
}

function DashboardView({ data }: { data: Dashboard }) {
  const metrics = [
    ["Produits", data.metrics.totalProducts],
    ["Produits publiés", data.metrics.publishedProducts],
    ["En attente", data.metrics.pendingProducts],
    ["Commandes", data.metrics.totalOrders],
    ["Argent encaissé (espèces + carte)", formatPrice(data.metrics.revenueTnd)],
    ["Ventes payées en crédit (virtuel)", formatPrice(data.metrics.creditSalesTnd ?? 0)],
    ["Stocks faibles", data.metrics.lowStockProducts],
  ];
  const maxRevenue = Math.max(...data.revenueByDay.map((item) => item.amountTnd), 1);
  return (
    <>
      <div className="admin-metric-grid">{metrics.map(([label, value]) => <article className="admin-metric" key={String(label)}><span>{label}</span><strong>{value}</strong></article>)}</div>
      <div className="admin-dashboard-grid">
        <section className="admin-panel"><h2>Argent encaissé · 7 jours</h2><div className="admin-bars">{data.revenueByDay.map((day) => <div className="admin-bar-column" key={day.date}><span>{formatPrice(day.amountTnd)}</span><i style={{ height: `${Math.max(4, day.amountTnd / maxRevenue * 100)}%` }} /><small>{new Date(day.date).toLocaleDateString("fr-TN", { weekday: "short" })}</small></div>)}</div></section>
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
  imageUrlInput,
  setImageUrlInput,
  fetchingImageUrl,
  onFetchImageUrl,
  imageSearchOpen,
  setImageSearchOpen,
  imageSearchQuery,
  setImageSearchQuery,
  imageSearchResults,
  imageSearchBusy,
  imageImportingId,
  onSearchImages,
  onImportSearchResult,
  similarProducts,
  onApplySimilarProduct,
  onVerifyPrice,
  verifyingDraftPrice,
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
  imageUrlInput: string;
  setImageUrlInput: (value: string) => void;
  fetchingImageUrl: boolean;
  onFetchImageUrl: (url: string) => void;
  imageSearchOpen: boolean;
  setImageSearchOpen: (open: boolean) => void;
  imageSearchQuery: string;
  setImageSearchQuery: (value: string) => void;
  imageSearchResults: StockImageResult[];
  imageSearchBusy: boolean;
  imageImportingId: number | null;
  onSearchImages: (query: string) => void;
  onImportSearchResult: (result: StockImageResult) => void;
  similarProducts: AdminProduct[];
  onApplySimilarProduct: (product: AdminProduct) => void;
  onVerifyPrice: () => void;
  verifyingDraftPrice: boolean;
}) {
  const update = <K extends keyof ProductDraft>(field: K, value: ProductDraft[K]) => setDraft({ ...draft, [field]: value });
  const [isDragging, setIsDragging] = useState(false);
  return (
    <div className="admin-modal-backdrop" role="presentation">
      <section className="admin-editor" role="dialog" aria-modal="true" aria-labelledby="product-editor-title">
        <header><div><p className="admin-eyebrow">CATALOGUE</p><h2 id="product-editor-title">{draft.id ? "Modifier le produit" : "Nouveau produit"}</h2></div><button onClick={onClose} aria-label="Fermer"><X size={20} /></button></header>
        <form onSubmit={onSave}>
          <div className="admin-form-grid">
            <label>Nom du produit<input value={draft.name} onChange={(event) => update("name", event.target.value)} minLength={2} required /></label>
            {similarProducts.length > 0 && <div className="admin-form-wide admin-similar-products">
              <strong>Produits similaires déjà en catalogue</strong>
              <div className="admin-similar-list">
                {similarProducts.map((product) => <button type="button" key={product.id} className="admin-similar-item" onClick={() => onApplySimilarProduct(product)}>
                  {product.images[0] && <img src={product.images[0].url} alt="" />}
                  <span>{product.name}</span>
                  <small>{product.category.name} · {formatPrice(product.priceTnd)} / {product.unit}</small>
                </button>)}
              </div>
              <p>Cliquez sur un produit pour reprendre sa catégorie et son unité — le prix reste à votre charge, jamais recopié automatiquement.</p>
            </div>}
            <label>Référence / SKU (code-barres)<input value={draft.sku} onChange={(event) => update("sku", event.target.value)} maxLength={100} /></label>
            <label>Catégorie<select value={draft.categoryId} onChange={(event) => update("categoryId", event.target.value)} required><option value="">Sélectionner</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
            <label className="admin-form-wide">Description<textarea value={draft.description} onChange={(event) => update("description", event.target.value)} minLength={5} rows={4} required /></label>
            <label>Prix (TND)<input type="number" step="0.001" min="0.001" value={draft.priceTnd} onChange={(event) => update("priceTnd", event.target.value)} required />
              {draft.id && draft.sku.trim() && <button type="button" className="admin-text-button" disabled={verifyingDraftPrice} onClick={onVerifyPrice}>{verifyingDraftPrice ? "Vérification…" : "Vérifier via Carrefour"}</button>}
            </label>
            <label>Prix d’achat (TND, facultatif)<input type="number" step="0.001" min="0" value={draft.purchasePriceTnd} onChange={(event) => update("purchasePriceTnd", event.target.value)} placeholder="Coût d’achat interne" /></label>
            <label>Unité<select value={draft.unit} onChange={(event) => update("unit", event.target.value as ProductDraft["unit"])}>{["kg", "g", "piece", "litre", "pack"].map((unit) => <option key={unit}>{unit}</option>)}</select></label>
            <label>Quantité en stock<input type="number" min="0" step="0.001" value={draft.quantity} onChange={(event) => update("quantity", event.target.value)} required /></label>
            <label>Seuil stock faible<input type="number" min="0" step="0.001" value={draft.lowStockAt} onChange={(event) => update("lowStockAt", event.target.value)} required /></label>
            <label>Quantité minimale<input type="number" min="0.001" step="0.001" value={draft.minOrderQty} onChange={(event) => update("minOrderQty", event.target.value)} required /></label>
            <label>Origine confirmée (facultatif)<input value={draft.origin} onChange={(event) => update("origin", event.target.value)} placeholder="Laisser vide si non vérifiée" /></label>
            <label>Source<select value={draft.source} onChange={(event) => update("source", event.target.value as ProductDraft["source"])}><option value="marcha_direct">MARCHA Direct</option><option value="marketplace">Marketplace</option></select></label>
            {draft.source === "marketplace" && <label>Fournisseur approuvé<select value={draft.supplierId} onChange={(event) => update("supplierId", event.target.value)} required><option value="">Sélectionner</option>{suppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label>}
            <label>Publication / disponibilité<select value={draft.status} onChange={(event) => update("status", event.target.value as ProductDraft["status"])}>{["draft", "pending", "published", "archived"].map((status) => <option key={status} value={status}>{status === "draft" ? "Brouillon" : status === "pending" ? "En attente de vérification" : status === "published" ? "Publié" : "Archivé"}</option>)}</select></label>
            <label className="admin-checkbox-label"><input type="checkbox" checked={draft.isFeatured} onChange={(event) => update("isFeatured", event.target.checked)} /> Produit à la une</label>
            <label>Vérification de la catégorie<select value={draft.categoryStatus} onChange={(event) => update("categoryStatus", event.target.value as ProductDraft["categoryStatus"])}><option value="unverified">À vérifier</option><option value="verified">Vérifiée</option><option value="needs_review">À revoir</option></select></label>
            <label>Vérification du prix<select value={draft.priceStatus} onChange={(event) => update("priceStatus", event.target.value as ProductDraft["priceStatus"])}><option value="unverified">À vérifier</option><option value="verified">Vérifié</option><option value="needs_review">À revoir</option></select></label>
            <label>Source du prix<input value={draft.priceSourceName} onChange={(event) => update("priceSourceName", event.target.value)} placeholder="Ex. Carrefour Tunisie" /></label>
            <label>URL de la source du prix<input type="url" value={draft.priceSourceUrl} onChange={(event) => update("priceSourceUrl", event.target.value)} placeholder="https://" /></label>
            <label>Format vérifié<input value={draft.pricePackageSize} onChange={(event) => update("pricePackageSize", event.target.value)} placeholder="Ex. 1 L, paquet 250 g, kg" /></label>
            <label>Vérification de la photo<select value={draft.imageStatus} onChange={(event) => update("imageStatus", event.target.value as ProductDraft["imageStatus"])}><option value="missing">Manquante</option><option value="unverified">À vérifier</option><option value="verified">Vérifiée</option><option value="needs_review">À revoir</option></select></label>
            <label>Source de la photo<input value={draft.imageSourceName} onChange={(event) => update("imageSourceName", event.target.value)} placeholder="Ex. photo autorisée par MARCHA" /></label>
            <label>URL de la source de la photo<input type="url" value={draft.imageSourceUrl} onChange={(event) => update("imageSourceUrl", event.target.value)} placeholder="https://" /></label>
            <label className="admin-form-wide">Droits / preuve d’autorisation de la photo<textarea value={draft.imageUsageRights} onChange={(event) => update("imageUsageRights", event.target.value)} rows={2} placeholder="Décrire la source et confirmer les droits d’utilisation" /></label>
          </div>
          <div className="admin-image-upload">
            <div
              className={`admin-dropzone${isDragging ? " dragging" : ""}`}
              onDragOver={(event) => { event.preventDefault(); setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => { event.preventDefault(); setIsDragging(false); onImages(event.dataTransfer.files); }}
            >
              <label>Photos produit — glissez-déposez ou choisissez un fichier (JPG, PNG ou WebP · 3 Mo max par fichier · 8 images)
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => { onImages(event.target.files); event.currentTarget.value = ""; }} />
              </label>
            </div>
            {draft.priceSourceUrl && <p className="admin-source-hint">
              <a href={draft.priceSourceUrl} target="_blank" rel="noopener noreferrer">Voir la fiche source (Carrefour)</a> — ouvrez-la, clic droit sur la vraie photo du produit → copier l’adresse de l’image → collez-la ci-dessous.
            </p>}
            <div className="admin-image-methods">
              <div className="admin-image-url">
                <input type="url" placeholder="URL de l’image (https://…)" value={imageUrlInput} onChange={(event) => setImageUrlInput(event.target.value)} />
                <button type="button" className="admin-secondary" disabled={!imageUrlInput.trim() || fetchingImageUrl} onClick={() => onFetchImageUrl(imageUrlInput)}>
                  <Upload size={14} />{fetchingImageUrl ? "Récupération…" : "Récupérer"}
                </button>
              </div>
              <button type="button" className="admin-secondary" onClick={() => { setImageSearchOpen(!imageSearchOpen); if (!imageSearchQuery.trim()) setImageSearchQuery(draft.name); }}>
                <Search size={14} /> Rechercher une image
              </button>
            </div>
            {imageSearchOpen && <div className="admin-image-search">
              <p>Photos libres de droits (Pexels) — utiles pour les produits génériques sans marque (fruits, légumes, viande/poisson au poids). Pas adapté à l’emballage précis d’un produit de marque.</p>
              <div className="admin-image-search-bar">
                <input value={imageSearchQuery} onChange={(event) => setImageSearchQuery(event.target.value)} placeholder="Ex. tomate, orange, poulet" />
                <button type="button" className="admin-secondary" disabled={imageSearchBusy || !imageSearchQuery.trim()} onClick={() => onSearchImages(imageSearchQuery)}>{imageSearchBusy ? "Recherche…" : "Rechercher"}</button>
              </div>
              <div className="admin-image-gallery">
                {imageSearchResults.map((result) => <div className="admin-image-result" key={result.id}>
                  <img src={result.thumbnailUrl} alt="" />
                  <small>Photo : {result.photographer}</small>
                  <button type="button" className="admin-text-button" disabled={imageImportingId === result.id} onClick={() => onImportSearchResult(result)}>{imageImportingId === result.id ? "Import…" : "Utiliser cette photo"}</button>
                </div>)}
                {!imageSearchResults.length && !imageSearchBusy && <p>Aucun résultat pour l’instant — lancez une recherche.</p>}
              </div>
            </div>}
            <div className="admin-image-list">{draft.images.map((image, index) => <div className="admin-image-item" key={image.key}><img src={image.preview} alt={`Aperçu ${index + 1}`} /><span>{index + 1}</span><button type="button" onClick={() => onMoveImage(index, -1)} aria-label="Déplacer vers le début" disabled={index === 0}>↑</button><button type="button" onClick={() => onMoveImage(index, 1)} aria-label="Déplacer vers la fin" disabled={index === draft.images.length - 1}>↓</button><button type="button" onClick={() => onRemoveImage(index)} aria-label="Supprimer l’image"><Trash2 size={14} /></button></div>)}</div>
          </div>
          <footer><button type="button" className="admin-secondary" onClick={onClose}>Annuler</button><button className="admin-primary" disabled={saving}>{saving ? "Enregistrement…" : "Enregistrer le produit"}</button></footer>
        </form>
      </section>
    </div>
  );
}
