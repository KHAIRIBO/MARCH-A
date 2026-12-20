import { Suspense, createContext, lazy, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CreditCard,
  QrCode,
  Wallet,
  BadgeCheck,
  ChevronDown,
  Eye,
  EyeOff,
  Heart,
  ListMusic,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  Minus,
  PackageCheck,
  Pause,
  Play,
  Plus,
  Search,
  SkipForward,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Truck,
  UserRound,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
} from "lucide-react";
import { NotificationBell, QrScanner, ReceiptModal } from "./PaymentShared";
import { ApiError, apiRequest, fetchCategories, fetchProducts, fetchPromotions, mapProduct, type ApiProduct } from "./api";
import { formatPrice, type Category, type Product, type PromotionCampaign } from "./data";
import { translate, type Language } from "./i18n";
import PresentationDeck from "./presentation/Presentation";

// Staff and payment screens load on demand: shoppers never download them.
const AdminDashboard = lazy(() => import("./AdminDashboard"));
const EmployeeDashboard = lazy(() => import("./EmployeePayments").then((module) => ({ default: module.EmployeeDashboard })));
const EmployeePayPage = lazy(() => import("./EmployeePayments").then((module) => ({ default: module.EmployeePayPage })));
const PaymentSuccessAnimation = lazy(() => import("./EmployeePayments").then((module) => ({ default: module.PaymentSuccessAnimation })));
const PaymentReceipt = lazy(() => import("./EmployeePayments").then((module) => ({ default: module.PaymentReceipt })));
const lazyFallback = <div className="staff-page"><div className="pay-skeleton"><span /><span /></div></div>;

type View = "home" | "catalog" | "promotions" | "product" | "cart" | "favorites" | "account" | "admin" | "presentation" | "employee" | "pay" | "payEmployee";
type LanguageContextValue = {
  language: Language;
  t: (text: string) => string;
  toggleLanguage: () => void;
};

type CartLine = { productId: string; quantity: number };
type Address = {
  id: string;
  label?: string | null;
  recipient: string;
  phone: string;
  street: string;
  city: string;
  postalCode?: string | null;
  region: string;
};
type DeliveryZone = { id: string; name: string; city: string; feeTnd: number; isActive: boolean };
type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: string;
  subtotalTnd: number;
  deliveryFeeTnd: number;
  totalTnd: number;
};
type CartContextValue = { addToCart: (product: Product, quantity?: number) => void; quantities: Record<string, number> };

const LanguageContext = createContext<LanguageContextValue | null>(null);
const CartContext = createContext<CartContextValue | null>(null);

function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("Language context is missing.");
  return context;
}

function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error("Cart context is missing.");
  return context;
}

function ProductPhoto({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [unavailable, setUnavailable] = useState(!src);
  useEffect(() => setUnavailable(!src), [src]);
  if (unavailable) {
    return <span className={`product-image-placeholder${className ? ` ${className}` : ""}`}>
      <PackageCheck size={24} aria-hidden="true" />
      <span>Photo indisponible</span>
    </span>;
  }
  return <img className={className} src={src} alt={alt} loading="lazy" onError={() => setUnavailable(true)} />;
}

function readCartLines(): CartLine[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem("marcheo-cart") ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved.filter((line): line is CartLine =>
      typeof line?.productId === "string" &&
      line.productId.length > 0 &&
      typeof line?.quantity === "number" &&
      Number.isFinite(line.quantity) &&
      line.quantity > 0,
    );
  } catch {
    return [];
  }
}

function readLocation() {
  const path = window.location.pathname;
  if (path === "/admin" || path.startsWith("/admin/")) return { view: "admin" as const, productId: null };
  if (path === "/presentation") return { view: "presentation" as const, productId: null };
  if (path === "/employe") return { view: "employee" as const, productId: null };
  const payPointMatch = path.match(/^\/payer\/e\/([A-Za-z0-9_-]+)$/);
  if (payPointMatch) return { view: "payEmployee" as const, productId: payPointMatch[1] };
  const payMatch = path.match(/^\/payer\/([A-Za-z0-9_-]+)$/);
  if (payMatch) return { view: "pay" as const, productId: payMatch[1] };
  if (path === "/" || path === "/accueil") return { view: "home" as const, productId: null };
  if (path === "/marche") return { view: "catalog" as const, productId: null };
  if (path === "/promotions") return { view: "promotions" as const, productId: null };
  if (path === "/panier") return { view: "cart" as const, productId: null };
  if (path === "/favoris") return { view: "favorites" as const, productId: null };
  if (path === "/compte") return { view: "account" as const, productId: null };
  const productMatch = path.match(/^\/produits\/([^/]+)$/);
  if (productMatch) return { view: "product" as const, productId: decodeURIComponent(productMatch[1]) };
  return { view: "home" as const, productId: null };
}

function Logo({ inverse = false, onClick }: { inverse?: boolean; onClick?: () => void }) {
  const { t } = useLanguage();
  return (
    <a className={`brand ${inverse ? "brand-inverse" : ""}`} href="#home" onClick={onClick} aria-label={t("MARCHA, accueil")}>
      <img className="brand-image" src="/marcheo-wordmark.jpg" alt="" />
    </a>
  );
}

const produceRainItems = [
  { emoji: "🍅", left: "4%", duration: "9s", delay: "0s", size: "22px" },
  { emoji: "🍋", left: "12%", duration: "11s", delay: "2s", size: "18px" },
  { emoji: "🥦", left: "20%", duration: "8s", delay: "4s", size: "24px" },
  { emoji: "🥕", left: "30%", duration: "10s", delay: "1s", size: "20px" },
  { emoji: "🍇", left: "40%", duration: "12s", delay: "3s", size: "22px" },
  { emoji: "🧅", left: "50%", duration: "9.5s", delay: "5s", size: "18px" },
  { emoji: "🍉", left: "60%", duration: "11s", delay: "0.5s", size: "26px" },
  { emoji: "🍊", left: "68%", duration: "8.5s", delay: "2.5s", size: "20px" },
  { emoji: "🥬", left: "77%", duration: "10.5s", delay: "4.5s", size: "22px" },
  { emoji: "🍆", left: "85%", duration: "9s", delay: "1.5s", size: "20px" },
  { emoji: "🍅", left: "93%", duration: "12.5s", delay: "3.5s", size: "18px" },
  { emoji: "🥕", left: "58%", duration: "13s", delay: "6s", size: "20px" },
];

const christmasSymbols = ["❄", "❅", "❆", "❄", "❅", "❆", "🎄", "🎁", "⭐", "🔔"];

// Deterministic pseudo-random so flakes stay stable across re-renders.
const christmasFlakes = Array.from({ length: 42 }, (_, index) => {
  const rand = (seed: number) => {
    const x = Math.sin(index * 97.13 + seed * 13.7) * 10000;
    return x - Math.floor(x);
  };
  const symbol = christmasSymbols[Math.floor(rand(1) * christmasSymbols.length)];
  const isEmoji = !symbol.startsWith("❄") && !symbol.startsWith("❅") && !symbol.startsWith("❆");
  return {
    symbol,
    isEmoji,
    left: `${(rand(2) * 100).toFixed(2)}%`,
    size: `${Math.round((isEmoji ? 16 : 10) + rand(3) * (isEmoji ? 10 : 16))}px`,
    duration: `${(9 + rand(4) * 10).toFixed(1)}s`,
    delay: `-${(rand(5) * 18).toFixed(1)}s`,
    sway: `${Math.round(20 + rand(6) * 50) * (rand(7) > 0.5 ? 1 : -1)}px`,
    opacity: (0.55 + rand(8) * 0.45).toFixed(2),
  };
});

function ChristmasSnow() {
  return (
    <div className="christmas-snow" aria-hidden="true">
      {christmasFlakes.map((flake, index) => (
        <span
          key={index}
          className={`christmas-flake${flake.isEmoji ? " christmas-flake-emoji" : ""}`}
          style={{
            left: flake.left,
            fontSize: flake.size,
            animationDuration: flake.duration,
            animationDelay: flake.delay,
            "--flake-sway": flake.sway,
            "--flake-opacity": flake.opacity,
          } as CSSProperties}
        >
          {flake.symbol}
        </span>
      ))}
    </div>
  );
}

function ComingSoon({ message, t }: { message: string; t: (text: string) => string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const tryPlay = () => { audio.play().then(() => setIsPlaying(true)).catch(() => {}); };
    tryPlay();
    const onFirstInteraction = () => tryPlay();
    window.addEventListener("pointerdown", onFirstInteraction, { once: true });
    window.addEventListener("keydown", onFirstInteraction, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onFirstInteraction);
      window.removeEventListener("keydown", onFirstInteraction);
    };
  }, []);

  const toggleSound = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      audio.play().then(() => setIsPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  return (
    <div className="launch-screen">
      <div className="launch-screen-logo" aria-hidden="true" />
      <div className="launch-screen-rain" aria-hidden="true">
        {produceRainItems.map((item, index) => (
          <span
            key={index}
            className="launch-screen-rain-item"
            style={{ left: item.left, fontSize: item.size, animationDuration: item.duration, animationDelay: item.delay }}
          >
            {item.emoji}
          </span>
        ))}
      </div>
      <div className="launch-screen-content">
        <video
          className="launch-screen-character"
          src="/marcha-coming-soon.mp4"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
        />
        <span className="eyebrow eyebrow-light"><Sparkles size={13} /> {t("MARCHA arrive bientôt")}</span>
        <h1>{t("Le marché est")}<br /><em>{t("presque prêt.")}</em></h1>
        <p>{message || t("Nous mettons les dernières touches. Revenez très vite pour découvrir MARCHA.")}</p>
      </div>
      <audio ref={audioRef} src="/Graphite_and_Glass.mp3" loop preload="auto" />
      <ChristmasSnow />
      <button type="button" className="launch-screen-sound" aria-pressed={isPlaying} onClick={toggleSound} aria-label={t(isPlaying ? "Couper le son" : "Activer le son")}>
        {isPlaying ? <Volume2 size={17} /> : <VolumeX size={17} />}
      </button>
    </div>
  );
}

function App() {
  const [language, setLanguage] = useState<Language>(() =>
    window.localStorage.getItem("marcheo-language") === "ar" ? "ar" : "fr",
  );
  const t = useMemo(() => (text: string) => translate(text, language), [language]);
  const toggleLanguage = () => setLanguage((current) => current === "fr" ? "ar" : "fr");
  const languageContext = useMemo(
    () => ({ language, t, toggleLanguage }),
    [language, t],
  );
  const [view, setView] = useState<View>(() => readLocation().view);
  const [activeCategory, setActiveCategory] = useState("Tout");
  const [sortOrder, setSortOrder] = useState<"relevance" | "name" | "price" | "newest">("relevance");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [promotionsOnly, setPromotionsOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(() => readLocation().productId);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [catalogProducts, setCatalogProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [promotions, setPromotions] = useState<PromotionCampaign[]>([]);
  const [promotionsError, setPromotionsError] = useState("");
  const [catalogError, setCatalogError] = useState("");
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [headerSearchOpen, setHeaderSearchOpen] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [cartLines, setCartLines] = useState<CartLine[]>(readCartLines);
  const [cartProducts, setCartProducts] = useState<Record<string, Product>>({});
  const [cartProductErrors, setCartProductErrors] = useState<Record<string, string>>({});
  const [cartHydrationRetry, setCartHydrationRetry] = useState(0);
  const [promotionRefresh, setPromotionRefresh] = useState(0);
  const [cartNotice, setCartNotice] = useState("");
  const [launchStatus, setLaunchStatus] = useState({ loaded: false, launched: true, message: "" });
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterMessage, setNewsletterMessage] = useState("");

  useEffect(() => {
    const saved = window.localStorage.getItem("marcheo-favorites");
    if (!saved) return;
    try {
      const ids: unknown = JSON.parse(saved);
      if (Array.isArray(ids) && ids.every((id) => typeof id === "string")) setFavoriteIds(ids);
    } catch {
      window.localStorage.removeItem("marcheo-favorites");
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("marcheo-favorites", JSON.stringify(favoriteIds));
  }, [favoriteIds]);
  useEffect(() => {
    window.localStorage.setItem("marcheo-cart", JSON.stringify(cartLines));
  }, [cartLines]);
  useEffect(() => {
    if (!cartNotice) return;
    const timer = window.setTimeout(() => setCartNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [cartNotice]);
  const cartProductIds = JSON.stringify(cartLines.map((line) => line.productId).sort());
  useEffect(() => {
    const controller = new AbortController();
    const ids = JSON.parse(cartProductIds) as string[];
    ids.forEach((id) => {
      apiRequest<{ product: ApiProduct }>(`/api/products/${encodeURIComponent(id)}`, { signal: controller.signal })
        .then(({ product }) => {
          setCartProducts((current) => ({ ...current, [id]: mapProduct(product) }));
          setCartProductErrors((current) => {
            const next = { ...current };
            delete next[id];
            return next;
          });
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setCartProductErrors((current) => ({
              ...current,
              [id]: error instanceof Error ? error.message : "The product could not be loaded.",
            }));
          }
        });
    });
    return () => controller.abort();
  }, [cartProductIds, cartHydrationRetry, promotionRefresh]);
  useEffect(() => {
    document.documentElement.lang = language === "ar" ? "ar-TN" : "fr";
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = `MARCHA — ${t("Tous vos produits. Un seul marché.")}`;
    const description = document.querySelector('meta[name="description"]');
    if (description) {
      description.setAttribute(
        "content",
        `MARCHA — ${t("Tous vos produits. Un seul marché.")} ${t("Découvrez le concept d'une marketplace alimentaire pensée pour le Grand Tunis.")}`,
      );
    }
    window.localStorage.setItem("marcheo-language", language);
  }, [language, t]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ launched: boolean; message: string }>("/api/launch-status", { signal: controller.signal })
      .then((result) => setLaunchStatus({ loaded: true, launched: result.launched, message: result.message }))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setLaunchStatus({ loaded: true, launched: true, message: "" });
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    fetchCategories(controller.signal)
      .then(setCategories)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "The catalogue could not be loaded.");
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      fetchPromotions(controller.signal)
        .then((result) => {
          setPromotions(result);
          setPromotionsError("");
          setPromotionRefresh((current) => current + 1);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setPromotionsError(error instanceof Error ? error.message : "Les promotions n’ont pas pu être chargées.");
          }
        });
    };
    refresh();
    const interval = window.setInterval(refresh, 30000);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const activeCategorySlug = view === "catalog"
      ? categories.find((category) => category.name === activeCategory)?.slug
      : undefined;
    const query = view === "home" || view === "catalog" ? search : "";
    const sort = view === "home" || sortOrder === "relevance" ? "featured" : sortOrder;
    const minimum = minPrice.trim() ? Number(minPrice) : undefined;
    const maximum = maxPrice.trim() ? Number(maxPrice) : undefined;
    const timer = window.setTimeout(() => {
      setCatalogLoading(true);
      setCatalogError("");
      fetchProducts({
        search: query,
        categorySlug: activeCategorySlug,
        sort,
        minPrice: minimum !== undefined && Number.isFinite(minimum) ? minimum : undefined,
        maxPrice: maximum !== undefined && Number.isFinite(maximum) ? maximum : undefined,
        promotionsOnly,
        page: 1,
        pageSize: 24,
        signal: controller.signal,
      }).then((result) => {
        setCatalogProducts(result.products);
        setPage(1);
        setTotalPages(result.pagination.pages);
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "The catalogue could not be loaded.");
        }
      }).finally(() => {
        if (!controller.signal.aborted) setCatalogLoading(false);
      });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeCategory, categories, maxPrice, minPrice, promotions, promotionsOnly, search, sortOrder, view]);

  useEffect(() => {
    if (view !== "product" || !selectedProductId) return;
    const controller = new AbortController();
    apiRequest<{ product: ApiProduct }>(`/api/products/${encodeURIComponent(selectedProductId)}`, {
      signal: controller.signal,
    }).then(({ product }) => {
      setSelectedProduct(mapProduct(product));
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setCatalogError(error instanceof Error ? error.message : "The product could not be loaded.");
        }
      });
    return () => controller.abort();
  }, [promotionRefresh, selectedProductId, view]);

  useEffect(() => {
    const handlePopState = () => {
      const location = readLocation();
      setView(location.view);
      setSelectedProductId(location.productId);
      if (location.view !== "product") setSelectedProduct(null);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const handleScroll = () => setHeaderScrolled(window.scrollY > 12);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const navigate = (nextView: View, path: string) => {
    window.history.pushState({}, "", path);
    setView(nextView);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const filteredProducts = catalogProducts;

  const showCatalog = (category?: string) => {
    setActiveCategory(category ?? "Tout");
    navigate("catalog", "/marche");
  };

  const showPromotions = () => navigate("promotions", "/promotions");

  const goHome = () => {
    navigate("home", "/accueil");
    setActiveCategory("Tout");
    setSearch("");
    setMinPrice("");
    setMaxPrice("");
    setPromotionsOnly(false);
  };

  const openProduct = (product: Product) => {
    setSelectedProductId(product.id);
    setSelectedProduct(product);
    navigate("product", `/produits/${encodeURIComponent(product.slug)}`);
  };

  const toggleFavorite = (productId: string) => {
    setFavoriteIds((current) =>
      current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId],
    );
  };

  const addToCart = (product: Product, quantity: number = product.minOrderQty) => {
    if (product.availability === "out_of_stock" || product.availableQuantity < quantity) {
      setCartNotice(t("Ce produit n'est pas disponible en quantité suffisante."));
      return;
    }
    const existing = cartLines.find((line) => line.productId === product.id);
    if (existing && existing.quantity + quantity > product.availableQuantity) {
      setCartNotice(t("La quantité disponible pour ce produit est déjà dans votre panier."));
      return;
    }
    setCartProducts((current) => ({ ...current, [product.id]: product }));
    setCartLines((current) => {
      const line = current.find((item) => item.productId === product.id);
      return line
        ? current.map((item) => item.productId === product.id
          ? { ...item, quantity: item.quantity + quantity }
          : item)
        : [...current, { productId: product.id, quantity }];
    });
    setCartNotice(t("Produit ajouté au panier."));
  };
  const cartContext = useMemo(() => ({
    addToCart,
    quantities: Object.fromEntries(cartLines.map((line) => [line.productId, line.quantity])),
  }), [cartLines, language]);
  const removeFromCart = (productId: string) => {
    setCartLines((current) => current.filter((line) => line.productId !== productId));
    setCartNotice("");
  };
  const updateCartQuantity = (productId: string, quantity: number) => {
    if (!Number.isFinite(quantity) || quantity <= 0) {
      removeFromCart(productId);
      return;
    }
    setCartLines((current) => current.map((line) => line.productId === productId ? { ...line, quantity } : line));
  };

  const submitNewsletter = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterMessage(t("La newsletter n'est pas encore connectée : aucune inscription n'a été envoyée."));
  };

  const loadMoreProducts = async () => {
    if (catalogLoading || page >= totalPages) return;
    setCatalogLoading(true);
    try {
      const categorySlug = view === "catalog"
        ? categories.find((category) => category.name === activeCategory)?.slug
        : undefined;
      const result = await fetchProducts({
        search: view === "home" || view === "catalog" ? search : "",
        categorySlug,
        sort: view === "home" || sortOrder === "relevance" ? "featured" : sortOrder,
        minPrice: minPrice.trim() && Number.isFinite(Number(minPrice)) ? Number(minPrice) : undefined,
        maxPrice: maxPrice.trim() && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : undefined,
        promotionsOnly,
        page: page + 1,
        pageSize: 24,
      });
      setCatalogProducts((current) => [...current, ...result.products]);
      setPage(result.pagination.page);
    } catch (error) {
      setCatalogError(error instanceof Error ? error.message : "The catalogue could not be loaded.");
    } finally {
      setCatalogLoading(false);
    }
  };

  if (view === "admin") return <Suspense fallback={lazyFallback}><AdminDashboard /></Suspense>;
  if (view === "presentation") return <PresentationDeck onExit={goHome} />;
  if (view === "employee") return <Suspense fallback={lazyFallback}><EmployeeDashboard t={t} onExit={goHome} /></Suspense>;
  if (view === "payEmployee") {
    const payPointToken = readLocation().productId;
    if (payPointToken) return <Suspense fallback={lazyFallback}><EmployeePayPage token={payPointToken} t={t} onExit={goHome} /></Suspense>;
  }
  if (view === "pay") {
    const payToken = readLocation().productId;
    if (payToken) return <Suspense fallback={lazyFallback}><PaymentReceipt token={payToken} t={t} onExit={goHome} /></Suspense>;
  }
  if (launchStatus.loaded && !launchStatus.launched) return <ComingSoon message={launchStatus.message} t={t} />;

  return (
    <LanguageContext.Provider value={languageContext}>
    <CartContext.Provider value={cartContext}>
    <div className="site-shell">
      <div className="announcement">
        <span>{t("Le marché, à portée de main.")}</span>
        <span className="announcement-detail">{t("Catalogue alimenté par les produits publiés.")}</span>
      </div>

      <header className={`site-header ${headerScrolled ? "site-header-scrolled" : ""}`}>
        <div className="header-inner">
          <button className="mobile-menu-button icon-button" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={t(mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu")} aria-expanded={mobileMenuOpen}>
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <Logo onClick={goHome} />
          <nav className={`main-nav ${mobileMenuOpen ? "main-nav-open" : ""}`} aria-label={t("Navigation principale")}>
            <button className={view === "home" ? "nav-link active" : "nav-link"} onClick={goHome}>{t("Accueil")}</button>
            <button className={view === "catalog" || view === "product" ? "nav-link active" : "nav-link"} onClick={() => showCatalog()}>{t("Tous les produits")}</button>
            <button className={view === "promotions" ? "nav-link active" : "nav-link"} onClick={showPromotions}>{t("Promotions")}</button>
            <div className="category-nav">
              <button className="nav-link category-nav-trigger" aria-expanded={categoryMenuOpen} onClick={() => setCategoryMenuOpen(!categoryMenuOpen)}>{t("Catégories")} <ChevronDown size={13} /></button>
              {categoryMenuOpen && <div className="category-menu">{categories.map((category) => <button key={category.id} onClick={() => { setCategoryMenuOpen(false); showCatalog(category.name); }}>{t(category.name)}<ArrowRight size={13} /></button>)}</div>}
            </div>
            <button className={view === "favorites" ? "nav-link active" : "nav-link"} onClick={() => navigate("favorites", "/favoris")}>{t("Mes favoris")}</button>
          </nav>
          <div className="header-actions">
            <form className={`header-search-form ${headerSearchOpen ? "header-search-open" : ""}`} onSubmit={(event) => { event.preventDefault(); setHeaderSearchOpen(false); showCatalog(); }}>
              {headerSearchOpen && <input
                autoFocus
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                onBlur={() => { if (!search.trim()) setHeaderSearchOpen(false); }}
                onKeyDown={(event) => { if (event.key === "Escape") { setHeaderSearchOpen(false); } }}
                placeholder={t("Rechercher un produit...")}
                aria-label={t("Rechercher un produit")}
              />}
              <button type={headerSearchOpen ? "submit" : "button"} className="header-search" onClick={() => { if (!headerSearchOpen) setHeaderSearchOpen(true); }} aria-label={t("Rechercher un produit")}><Search size={18} /></button>
            </form>
            <button className="language-switch" onClick={toggleLanguage} aria-label={t(language === "fr" ? "Switch to Arabic" : "Switch to French")} lang={language === "fr" ? "ar" : "fr"}>{language === "fr" ? "العربية" : "Français"}</button>
            <button className="header-favorites" onClick={() => navigate("favorites", "/favoris")} aria-label={`${t("Mes favoris")}, ${favoriteIds.length} ${t("produit(s)")}`}><Heart size={18} /><span>{favoriteIds.length}</span></button>
            <button className="header-account" onClick={() => navigate("account", "/compte")} aria-label={t("Mon compte")}><UserRound size={17} /></button>
            <button className="header-cart" onClick={() => navigate("cart", "/panier")} aria-label={`${t("Panier")}, ${cartLines.length} ${t("produit(s)")}`}><ShoppingCart size={18} /><span>{cartLines.length}</span></button>
          </div>
        </div>
      </header>

      <main key={view}>
        {cartNotice && <p className="cart-notice" role="status">{cartNotice}</p>}
        {catalogError && <p className="api-alert" role="alert">{t("Impossible de charger le catalogue depuis le serveur.")} {catalogError}</p>}
        {view === "home" && promotionsError && <p className="api-alert" role="alert">{t("Impossible de charger les promotions depuis le serveur.")} {promotionsError}</p>}
        {view === "home" ? (
          <HomePage
            categories={categories}
            products={catalogProducts}
            promotions={promotions.filter((promotion) => promotion.displayPosition === "homepage" || promotion.displayPosition === "both")}
            loading={catalogLoading}
            search={search}
            setSearch={setSearch}
            showCatalog={showCatalog}
            openProduct={openProduct}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
            showPromotions={showPromotions}
          />
        ) : view === "promotions" ? (
          <PromotionsPage promotions={promotions} error={promotionsError} openProduct={openProduct} showCatalog={showCatalog} favoriteIds={favoriteIds} toggleFavorite={toggleFavorite} />
        ) : view === "catalog" ? (
          <CatalogPage
            categories={categories}
            loading={catalogLoading}
            hasMore={page < totalPages}
            onLoadMore={loadMoreProducts}
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            search={search}
            setSearch={setSearch}
            filteredProducts={filteredProducts}
            openProduct={openProduct}
            goHome={goHome}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            minPrice={minPrice}
            setMinPrice={setMinPrice}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            promotionsOnly={promotionsOnly}
            setPromotionsOnly={setPromotionsOnly}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        ) : view === "product" && selectedProduct ? (
          <ProductPage
            product={selectedProduct}
            relatedProducts={catalogProducts.filter((product) => product.id !== selectedProduct.id && product.category === selectedProduct.category).slice(0, 3)}
            openProduct={openProduct}
            showCatalog={showCatalog}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        ) : view === "product" ? (
          <div className="empty-results"><Search size={24} /><h2>{t(catalogLoading ? "Chargement du produit…" : "Ce produit n'est pas disponible.")}</h2><button className="button button-dark" onClick={() => showCatalog()}>{t("Voir le catalogue")} <ArrowRight size={16} /></button></div>
        ) : view === "favorites" ? (
          <FavoritesPage
            favorites={catalogProducts.filter((product) => favoriteIds.includes(product.id))}
            openProduct={openProduct}
            toggleFavorite={toggleFavorite}
            showCatalog={showCatalog}
          />
        ) : view === "cart" ? (
          <CartPage
            lines={cartLines}
            products={cartProducts}
            productErrors={cartProductErrors}
            onRetryProduct={(productId) => {
              setCartProductErrors((current) => {
                const next = { ...current };
                delete next[productId];
                return next;
              });
              setCartHydrationRetry((current) => current + 1);
            }}
            onQuantityChange={updateCartQuantity}
            onRemove={removeFromCart}
            onOrderPlaced={() => setCartLines([])}
            showCatalog={showCatalog}
            goToAccount={() => navigate("account", "/compte")}
          />
        ) : view === "account" ? (
          <AccountPage />
        ) : (
          <CatalogPage
            categories={categories}
            loading={catalogLoading}
            hasMore={page < totalPages}
            onLoadMore={loadMoreProducts}
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            search={search}
            setSearch={setSearch}
            filteredProducts={filteredProducts}
            openProduct={openProduct}
            goHome={goHome}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            minPrice={minPrice}
            setMinPrice={setMinPrice}
            maxPrice={maxPrice}
            setMaxPrice={setMaxPrice}
            promotionsOnly={promotionsOnly}
            setPromotionsOnly={setPromotionsOnly}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        )}

        {view === "home" && <section className="newsletter-section" id="newsletter">
          <div className="newsletter-icon"><Sparkles size={20} /></div>
          <div className="newsletter-copy">
            <span className="eyebrow">{t("Une place au premier rang")}</span>
            <h2>{t("Suivez l'ouverture de")} <em>MARCHA.</em></h2>
            <p>{t("Les inscriptions newsletter seront activées au lancement.")}</p>
          </div>
          <form className="newsletter-form" onSubmit={submitNewsletter}>
            <label className="visually-hidden" htmlFor="newsletter-email">{t("Votre adresse e-mail")}</label>
            <input id="newsletter-email" type="email" placeholder={t("Newsletter non connectée")} value={newsletterEmail} onChange={(event) => setNewsletterEmail(event.target.value)} required />
            <button type="submit" aria-label={t("S'inscrire à la newsletter")}><ArrowRight size={18} /></button>
            {newsletterMessage && <span className="newsletter-feedback" role="status">{newsletterMessage}</span>}
          </form>
        </section>}
      </main>

      <Footer showCatalog={showCatalog} showPromotions={showPromotions} goHome={goHome} />
      <StorePlayer t={t} />
      <ChristmasSnow />
    </div>
    </CartContext.Provider>
    </LanguageContext.Provider>
  );
}

const storeTracks = [
  { src: "/Libera - Carol of the Bells (New).mp3", title: "Libera - Carol of the Bells" },
  { src: "/JUL - Bwo.mp3", title: "JUL - Bwo" },
  { src: "/Green_Leaf_Design.mp3", title: "Green Leaf Design" },
  { src: "/The_Architect_s_Desk.mp3", title: "The Architect's Desk" },
];

function StorePlayer({ t }: { t: (text: string) => string }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playerRef = useRef<HTMLDivElement | null>(null);
  const [trackIndex, setTrackIndex] = useState(() => {
    try {
      const saved = window.localStorage.getItem("marcheo-music-track");
      const index = storeTracks.findIndex((track) => track.src === saved);
      return index >= 0 ? index : 0;
    } catch {
      return 0;
    }
  });
  const [playing, setPlaying] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = window.localStorage.getItem("marcheo-music-volume");
      return saved ? Number(saved) : 0.5;
    } catch {
      return 0.5;
    }
  });

  useEffect(() => {
    const audio = audioRef.current;
    if (audio) audio.volume = volume;
    try { window.localStorage.setItem("marcheo-music-volume", String(volume)); } catch { /* storage unavailable */ }
  }, [volume]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const tryPlay = () => { audio.play().then(() => setPlaying(true)).catch(() => {}); };
    tryPlay();
    const onFirstInteraction = () => tryPlay();
    window.addEventListener("pointerdown", onFirstInteraction, { once: true });
    window.addEventListener("keydown", onFirstInteraction, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onFirstInteraction);
      window.removeEventListener("keydown", onFirstInteraction);
    };
  }, []);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const nextTrack = () => {
    setTrackIndex((current) => (current + 1) % storeTracks.length);
  };

  const selectTrack = (index: number) => {
    setTrackIndex(index);
    setListOpen(false);
    try { window.localStorage.setItem("marcheo-music-track", storeTracks[index].src); } catch { /* storage unavailable */ }
    const audio = audioRef.current;
    if (audio) {
      // Start playback inside the click so browsers allow the sound.
      audio.src = storeTracks[index].src;
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  useEffect(() => {
    if (!listOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (playerRef.current && !playerRef.current.contains(event.target as Node)) setListOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setListOpen(false); };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [listOpen]);

  useEffect(() => {
    const audio = audioRef.current;
    if (audio && playing) {
      audio.play().catch(() => setPlaying(false));
    }
  }, [trackIndex, playing]);

  return (
    <div className="store-player" ref={playerRef}>
      {listOpen && (
        <ul className="store-player-list" role="listbox" aria-label={t("Choisir une musique")}>
          {storeTracks.map((track, index) => (
            <li key={track.src}>
              <button
                type="button"
                role="option"
                aria-selected={index === trackIndex}
                className={`store-player-list-item${index === trackIndex ? " is-active" : ""}`}
                onClick={() => selectTrack(index)}
              >
                {index === trackIndex && playing ? <Volume2 size={13} /> : <Play size={13} />}
                <span>{track.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <audio
        ref={audioRef}
        src={storeTracks[trackIndex].src}
        onEnded={nextTrack}
      />
      <button type="button" className="store-player-toggle" onClick={togglePlay} aria-label={t(playing ? "Mettre l'ambiance musicale en pause" : "Lancer l'ambiance musicale")}>
        {playing ? <Pause size={15} /> : <Play size={15} />}
      </button>
      <span className="store-player-track">{storeTracks[trackIndex].title}</span>
      <button type="button" className="store-player-skip" onClick={nextTrack} aria-label={t("Piste suivante")}>
        <SkipForward size={14} />
      </button>
      <button type="button" className="store-player-skip" onClick={() => setListOpen((open) => !open)} aria-expanded={listOpen} aria-label={t("Choisir une musique")}>
        <ListMusic size={14} />
      </button>
      <input
        className="store-player-volume"
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={volume}
        onChange={(event) => setVolume(Number(event.target.value))}
        aria-label={t("Volume de l'ambiance musicale")}
      />
    </div>
  );
}

type WalletTransaction = { id: string; type: string; amountTnd: number; balanceAfterTnd: number; reference: string | null; createdAt: string };

const walletTypeLabels: Record<string, string> = {
  signup_bonus: "Bonus de bienvenue",
  recharge_code: "Recharge par code",
  order_payment: "Paiement de commande",
  order_refund: "Remboursement",
  pos_payment: "Paiement QR / NFC",
  pos_refund: "Remboursement QR / NFC",
};

function WalletPanel() {
  const { t } = useLanguage();
  const [balance, setBalance] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const load = async (before?: string) => {
    try {
      const params = new URLSearchParams({ limit: "15" });
      if (before) params.set("before", before);
      const result = await apiRequest<{ balanceTnd: number; transactions: WalletTransaction[]; nextBefore?: string | null }>(`/api/customer/wallet?${params}`);
      setBalance(result.balanceTnd);
      setTransactions((current) => before ? [...current, ...result.transactions] : result.transactions);
      setNextBefore(result.nextBefore ?? null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le crédit n'a pas pu être chargé."));
    }
  };

  const loadMore = async () => {
    if (!nextBefore) return;
    setLoadingMore(true);
    await load(nextBefore);
    setLoadingMore(false);
  };

  useEffect(() => { void load(); }, []);

  const redeem = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await apiRequest<{ amountTnd: number; balanceTnd: number }>("/api/customer/wallet/redeem", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      setMessage(`${t("Recharge réussie")} : +${formatPrice(result.amountTnd)}`);
      setCode("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le code n'a pas pu être utilisé."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="profile-panel wallet-panel">
      <div className="wallet-panel-head">
        <h2>{t("Mon crédit MARCHA")}</h2>
        <NotificationBell t={t} />
      </div>
      <p className="wallet-balance">{balance === null ? "…" : formatPrice(balance)}</p>
      <p className="profile-empty-note">{t("Payez vos commandes avec votre crédit. Rechargez-le avec un code acheté dans un point Ooredoo ou une boutique.")}</p>
      <form className="wallet-redeem" onSubmit={redeem}>
        <label className="checkout-label" htmlFor="wallet-code">{t("Code de recharge")}</label>
        <div>
          <input id="wallet-code" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" maxLength={20} autoComplete="off" required />
          <button className="button button-dark" type="submit" disabled={busy || code.trim().length < 12}>{t(busy ? "Vérification…" : "Recharger")}</button>
        </div>
      </form>
      {message && <p className="wallet-success" role="status">{message}</p>}
      {error && <p className="checkout-error" role="alert">{error}</p>}
      {transactions.length > 0 && (
        <ul className="wallet-history">
          {transactions.map((transaction) => (
            <li key={transaction.id}>
              <button type="button" className="wallet-history-row" onClick={() => setReceiptId(transaction.id)} aria-label={t("Voir le reçu")}>
                <div><strong>{t(walletTypeLabels[transaction.type] ?? transaction.type)}</strong><span>{new Date(transaction.createdAt).toLocaleDateString("fr-TN")}{transaction.reference && transaction.type !== "recharge_code" ? ` · ${transaction.reference}` : ""}</span></div>
                <span className={transaction.amountTnd >= 0 ? "wallet-plus" : "wallet-minus"}>{transaction.amountTnd >= 0 ? "+" : "−"}{formatPrice(Math.abs(transaction.amountTnd))}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {nextBefore && (
        <button type="button" className="button wallet-more" onClick={() => void loadMore()} disabled={loadingMore}>
          {t(loadingMore ? "Chargement…" : "Voir plus")}
        </button>
      )}
      {receiptId && <ReceiptModal url={`/api/customer/wallet/transactions/${receiptId}/receipt`} t={t} onClose={() => setReceiptId(null)} />}
    </section>
  );
}

/** Sends the customer back to the QR payment page they came from, if any. */
function returnAfterLogin() {
  try {
    const target = window.sessionStorage.getItem("marcha-return-to");
    window.sessionStorage.removeItem("marcha-return-to");
    if (target && /^\/payer\/(?:e\/)?[A-Za-z0-9_-]+$/.test(target)) window.location.assign(target);
  } catch { /* storage unavailable */ }
}

function AccountPage() {
  const { t } = useLanguage();
  const [formMode, setFormMode] = useState<"login" | "register">("login");
  const [message, setMessage] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<{ firstName: string; lastName: string; email: string; roles?: string[] } | null>(null);
  const [orders, setOrders] = useState<{ id: string; orderNumber: string; status: string; totalTnd: number; createdAt: string }[]>([]);
  const [rememberMe, setRememberMe] = useState(true);
  const visualRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = visualRef.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const handleMove = (event: MouseEvent) => {
      const rect = node.getBoundingClientRect();
      const relX = (event.clientX - rect.left) / rect.width - 0.5;
      const relY = (event.clientY - rect.top) / rect.height - 0.5;
      node.style.setProperty("--parallax-x", `${relX * -16}px`);
      node.style.setProperty("--parallax-y", `${relY * -12}px`);
    };
    const handleLeave = () => {
      node.style.setProperty("--parallax-x", "0px");
      node.style.setProperty("--parallax-y", "0px");
    };
    node.addEventListener("mousemove", handleMove);
    node.addEventListener("mouseleave", handleLeave);
    return () => {
      node.removeEventListener("mousemove", handleMove);
      node.removeEventListener("mouseleave", handleLeave);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ user: { firstName: string; lastName: string; email: string; roles?: string[] } }>("/api/auth/me", { signal: controller.signal })
      .then(({ user: current }) => {
        setUser(current);
        return apiRequest<{ orders: typeof orders }>("/api/customer/orders", { signal: controller.signal });
      })
      .then((result) => setOrders(result.orders))
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        if (!(error instanceof ApiError && error.status === 401)) {
          setMessage(error instanceof Error ? error.message : t("Le compte n'a pas pu être chargé."));
        }
      });
    return () => controller.abort();
  }, []);

  const submitLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    const values = new FormData(event.currentTarget);
    const email = String(values.get("email"));
    const password = String(values.get("password"));
    try {
      if (formMode === "register") {
        const [firstName, ...lastParts] = String(values.get("firstName")).trim().split(/\s+/);
        const lastName = lastParts.join(" ") || firstName;
        const phone = String(values.get("phone") ?? "").trim();
        const result = await apiRequest<{
          user: { firstName: string; lastName: string; email: string };
          confirmationRequired: boolean;
        }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            firstName,
            lastName,
            email,
            password,
            ...(phone ? { phone } : {}),
          }),
        });
        if (result.confirmationRequired) {
          setFormMode("login");
          setMessage("Compte créé. Consultez votre e-mail pour le confirmer avant de vous connecter.");
        } else {
          setUser(result.user);
          setMessage("Compte créé.");
          returnAfterLogin();
        }
        return;
      }
      const { user: current } = await apiRequest<{ user: { firstName: string; lastName: string; email: string } }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setUser(current);
      setMessage(t("Connexion réussie."));
      returnAfterLogin();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("La connexion a échoué."));
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
      setUser(null);
      setOrders([]);
      setMessage(t("Vous êtes déconnecté."));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("La déconnexion a échoué."));
    } finally {
      setBusy(false);
    }
  };

  if (user) {
    return (
      <section className="utility-page profile-page">
        <div className="catalog-topline"><span>{t("VOTRE ESPACE MARCHA")}</span><span>{user.email}</span></div>
        <div className="catalog-title">
          <div><span className="eyebrow">{t("Bienvenue")}</span><h1>{user.firstName} <em>{user.lastName}</em></h1></div>
          <div className="profile-actions">
            {(user.roles?.includes("employee") || user.roles?.includes("admin")) && (
              <a className="button button-light" href="/employe">{t("Espace employé")} <ArrowRight size={15} /></a>
            )}
            <button className="button button-dark" onClick={() => void logout()} disabled={busy}>{t("Se déconnecter")}</button>
          </div>
        </div>
        <div className="profile-grid">
          <section className="profile-panel">
            <h2>{t("Historique des commandes")}</h2>
            {orders.length ? (
              <div className="order-history-list">
                {orders.map((order) => (
                  <article className="order-history-row" key={order.id}>
                    <div><span className="order-number">{order.orderNumber}</span><span className="order-date">{new Date(order.createdAt).toLocaleDateString("fr-TN", { day: "numeric", month: "long", year: "numeric" })}</span></div>
                    <span className={`order-status order-status-${order.status}`}>{t(order.status)}</span>
                    <strong>{formatPrice(order.totalTnd)}</strong>
                  </article>
                ))}
              </div>
            ) : <p className="profile-empty-note">{t("Aucune commande enregistrée.")}</p>}
          </section>
          <WalletPanel />
        </div>
        {message && <p className="access-message" role="status">{message}</p>}
      </section>
    );
  }

  return (
    <section className="auth-screen">
      <div className="auth-visual" ref={visualRef}>
        <div className="auth-visual-logo" aria-hidden="true" />
        <div className="auth-visual-spotlight" aria-hidden="true" />
        <div className="auth-visual-figure">
          <img className="auth-character" src="/marcha-team-duo.png" alt="" />
        </div>
        <div className="auth-visual-copy">
          <span className="eyebrow eyebrow-light">{t("Votre espace MARCHA")}</span>
          <h1>{t("Le marché est")}<br /><em>{t("à vous.")}</em></h1>
          <p>{t("Connectez-vous pour consulter votre compte et retrouver vos commandes.")}</p>
          <div className="account-note"><ShieldCheck size={17} /> {t("Vos identifiants sont vérifiés par le serveur MARCHA.")}</div>
        </div>
      </div>
      <div className="auth-form-side">
        <section className="auth-form-card">
          <div className="access-heading">
            <span className="eyebrow">{t(formMode === "login" ? "Heureux de vous retrouver" : "Rejoindre MARCHA")}</span>
            <h2>{t(formMode === "login" ? "Content de vous revoir" : "Créer un compte")}</h2>
            <p>{t(formMode === "login" ? "Entrez vos identifiants pour continuer." : "Créez un compte client pour continuer.")}</p>
          </div>
          <form className="access-form" onSubmit={submitLogin}>
            {formMode === "register" && <label className="access-field"><span>{t("Votre nom")}</span><div><UserRound size={17} /><input type="text" name="firstName" autoComplete="name" placeholder={t("Nom et prénom")} required /></div></label>}
            {formMode === "register" && <label className="access-field"><span>{t("Téléphone tunisien (facultatif)")}</span><div><UserRound size={17} /><input type="tel" name="phone" autoComplete="tel" placeholder="+216 20 000 000" pattern="(?:\+216)?[24579][0-9]{7}" /></div></label>}
            <label className="access-field"><span>{t("Adresse e-mail")}</span><div><Mail size={17} /><input type="email" name="email" autoComplete="email" placeholder={t("vous@exemple.tn")} required /></div></label>
            <label className="access-field"><span>{t("Mot de passe")}</span><div><LockKeyhole size={17} /><input type={passwordVisible ? "text" : "password"} name="password" autoComplete={formMode === "login" ? "current-password" : "new-password"} placeholder="••••••••" minLength={formMode === "login" ? 1 : 12} required /><button className="password-visibility" type="button" aria-label={t(passwordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe")} onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>
            {formMode === "login" && (
              <div className="access-form-row">
                <label className="remember-me"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /><span>{t("Se souvenir de moi")}</span></label>
                <button className="forgot-password" type="button" onClick={() => setMessage(t("La récupération de compte sera disponible avec l'authentification sécurisée."))}>{t("Mot de passe oublié ?")}</button>
              </div>
            )}
            <button className="button button-dark access-submit" type="submit" disabled={busy}>{t(busy ? "Veuillez patienter…" : formMode === "login" ? "Se connecter" : "Créer mon compte")} <ArrowRight size={16} /></button>
            {message && <p className="access-message" role="status">{message}</p>}
          </form>
          <div className="auth-divider"><span>{t("ou")}</span></div>
          <button type="button" className="google-button" onClick={() => setMessage(t("La connexion avec Google sera bientôt disponible."))}>
            <GoogleGlyph /> {t("Continuer avec Google")}
          </button>
          <p className="access-disclaimer"><BadgeCheck size={14} /> {t(formMode === "register" ? "Mot de passe : 12 caractères minimum. Téléphone tunisien si renseigné." : "Connexion sécurisée par session HTTP-only.")}</p>
          <p className="auth-switch">
            {formMode === "login"
              ? <>{t("Pas encore de compte ?")} <button type="button" onClick={() => { setFormMode("register"); setMessage(""); }}>{t("Créer un compte")}</button></>
              : <>{t("Déjà un compte ?")} <button type="button" onClick={() => { setFormMode("login"); setMessage(""); }}>{t("Se connecter")}</button></>}
          </p>
        </section>
      </div>
    </section>
  );
}

function GoogleGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.9 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.9 18.9 13 24 13c3.1 0 5.8 1.1 8 3l5.7-5.7C34.6 6.1 29.6 4 24 4 16.3 4 9.6 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.5 0 10.4-1.9 14.3-5.1l-6.6-5.5C29.7 35.1 27 36 24 36c-5.3 0-9.7-3.1-11.3-7.9l-6.6 5.1C9.6 39.7 16.3 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.2 5.7h0l6.6 5.5C37.3 39.9 44 35 44 24c0-1.2-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Reveal({ children, className = "", id }: { children: ReactNode; className?: string; id?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { threshold: 0.15 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} id={id} className={`reveal ${visible ? "reveal-visible" : ""} ${className}`}>{children}</div>;
}

function HomePage({
  categories,
  products,
  promotions,
  loading,
  search,
  setSearch,
  showCatalog,
  openProduct,
  favoriteIds,
  toggleFavorite,
  showPromotions,
}: {
  categories: Category[];
  products: Product[];
  promotions: PromotionCampaign[];
  loading: boolean;
  search: string;
  setSearch: (value: string) => void;
  showCatalog: (category?: string) => void;
  openProduct: (product: Product) => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
  showPromotions: () => void;
}) {
  const { language, t } = useLanguage();
  const locale = language === "ar" ? "ar-TN" : "fr-TN";
  const suggestions = search.trim()
    ? products.filter((product) => `${product.name} ${product.category} ${product.sku ?? ""} ${t(product.name)} ${t(product.category)}`.toLocaleLowerCase(locale).includes(search.trim().toLocaleLowerCase(locale))).slice(0, 4)
    : [];

  const [popupPromotion, setPopupPromotion] = useState<PromotionCampaign | null>(null);
  useEffect(() => {
    if (!promotions.length) return;
    let alreadyShown = false;
    try { alreadyShown = window.sessionStorage.getItem("marcheo-promo-popup-shown") === "1"; } catch { /* storage unavailable */ }
    if (alreadyShown) return;
    const candidate = promotions.find((promotion) => promotion.isFeatured) ?? promotions[0];
    const timer = window.setTimeout(() => setPopupPromotion(candidate), 900);
    return () => window.clearTimeout(timer);
  }, [promotions]);
  const dismissPopup = () => {
    setPopupPromotion(null);
    try { window.sessionStorage.setItem("marcheo-promo-popup-shown", "1"); } catch { /* storage unavailable */ }
  };

  return (
    <>
      {popupPromotion && <PromoPopup promotion={popupPromotion} onClose={dismissPopup} onViewPromotions={() => { dismissPopup(); showPromotions(); }} />}
      <section className="hero" id="home">
        <div className="hero-content">
          <div className="hero-kicker"><span className="kicker-line" /> {t("LE MARCHÉ, À PORTÉE DE MAIN")}</div>
          <h1>{t("Le meilleur du marché,")}<br /><em>{t("directement chez vous.")}</em></h1>
          <p>{t("Fruits, légumes, viandes, poissons et produits du quotidien : retrouvez l'idée d'un marché complet au même endroit.")}</p>
          <form className="market-search hero-search" onSubmit={(event) => { event.preventDefault(); showCatalog(); }}>
            <Search size={19} />
            <label className="visually-hidden" htmlFor="market-search">{t("Rechercher des produits")}</label>
            <input id="market-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Que recherchez-vous aujourd'hui ?")} />
            <button type="submit" aria-label={t("Lancer la recherche")}><ArrowRight size={17} /></button>
            {suggestions.length > 0 && <div className="search-suggestions">{suggestions.map((product) => <button type="button" key={product.id} onClick={() => openProduct(product)}>{product.image && <img src={product.image} alt="" />}<span>{t(product.name)}<small>{t(product.category)}</small></span><ArrowUpRight size={14} /></button>)}</div>}
          </form>
          <div className="hero-actions"><button className="button button-dark" onClick={() => showCatalog()}>{t("Découvrir les produits")} <ArrowRight size={16} /></button><a href="#categories" className="hero-secondary">{t("Explorer les catégories")} <ChevronDown size={14} /></a></div>
          <div className="hero-note"><MapPin size={14} /> {t("Zone de lancement envisagée : Grand Tunis")}</div>
        </div>
        <div className="hero-art">
          <div className="hero-image" />
          <div className="hero-art-overlay" />
          <div className="hero-image-tag"><span>TOUS VOS PRODUITS</span><i /><small>UN SEUL MARCHÉ</small></div>
        </div>
      </section>

      <section className="categories-section section-pad" id="categories">
        <div className="section-heading">
          <div><span className="eyebrow">{t("La diversité du marché, au même endroit")}</span><h2>{t("Faites votre")} <em>{t("marché.")}</em></h2></div>
          <button className="text-link" onClick={() => showCatalog()}>{t("Toutes les catégories")} <ArrowRight size={16} /></button>
        </div>
        <Reveal className="category-grid">
          {categories.map((category, index) => (
            <button className={`category-card category-card-${index + 1}`} key={category.id} onClick={() => showCatalog(category.name)}>
              {category.image && <img src={category.image} alt="" loading="lazy" />}
              <span className="category-shade" />
              <span className="category-copy"><strong>{t(category.name)}</strong><small>{category.productCount} {t("produits publiés")}</small></span>
              <span className="category-arrow"><ArrowUpRight size={17} /></span>
            </button>
          ))}
        </Reveal>
        <p className="catalog-disclaimer"><span /> {t("Les catégories et leur nombre de produits proviennent du catalogue publié.")}</p>
      </section>

      {promotions.length > 0 && <PromotionHighlights promotions={promotions} openProduct={openProduct} favoriteIds={favoriteIds} toggleFavorite={toggleFavorite} showPromotions={showPromotions} />}

      <section className="featured-section section-pad" id="catalogue">
        <div className="section-heading featured-heading">
          <div><span className="eyebrow">{t("Une sélection multi-catégories")}</span><h2>{t("À découvrir au")} <em>{t("marché.")}</em></h2></div>
          <button className="text-link" onClick={() => showCatalog()}>{t("Tout le catalogue")} <ArrowRight size={16} /></button>
        </div>
        <Reveal className="product-grid">
          {products.slice(0, 8).map((product) => (
            <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite={favoriteIds.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} />
          ))}
          {!loading && products.length === 0 && <p className="catalog-empty-note">{t("Aucun produit publié pour le moment.")}</p>}
          {loading && products.length === 0 && <p className="catalog-empty-note">{t("Chargement des produits…")}</p>}
        </Reveal>
        <p className="catalog-disclaimer"><span /> {t("Les prix, origines et disponibilités affichés proviennent des fiches publiées.")}</p>
      </section>

      <section className="how-section section-pad" id="engagements">
        <div className="section-heading"><div><span className="eyebrow">{t("Simple et pratique")}</span><h2>{t("Votre marché en")} <em>{t("4 étapes.")}</em></h2></div></div>
        <Reveal className="how-steps">
          <div className="how-step"><span className="step-number">01</span><div className="step-icon"><Search size={18} /></div><h3>{t("Explorez")}</h3><p>{t("Parcourez les catégories et trouvez vos produits.")}</p></div>
          <div className="how-step"><span className="step-number">02</span><div className="step-icon"><ShoppingBasket size={18} /></div><h3>{t("Composez")}</h3><p>{t("Ajoutez vos choix à votre panier, dès l'ouverture des ventes.")}</p></div>
          <div className="how-step"><span className="step-number">03</span><div className="step-icon"><Truck size={18} /></div><h3>{t("Choisissez")}</h3><p>{t("Livraison ou retrait selon les services disponibles dans votre zone.")}</p></div>
          <div className="how-step"><span className="step-number">04</span><div className="step-icon"><PackageCheck size={18} /></div><h3>{t("Recevez")}</h3><p>{t("Suivez votre commande lorsque le service sera opérationnel.")}</p></div>
        </Reveal>
      </section>

      <section className="vision-section section-pad" id="vision">
        <div className="section-heading">
          <div><span className="eyebrow">{t("Aperçu du concept")}</span><h2>{t("Le marché de")} <em>{t("demain.")}</em></h2></div>
        </div>
        <Reveal className="vision-gallery">
          <figure className="vision-tile vision-tile-main">
            <img src="/marcha-vision-storefront-dusk.png" alt="" loading="lazy" />
            <figcaption><span>{t("Votre marché, bientôt chez vous")}</span></figcaption>
          </figure>
          <figure className="vision-tile">
            <img src="/marcha-vision-interior.jpeg" alt="" loading="lazy" />
            <figcaption><span>{t("Un espace pensé pour le quotidien")}</span></figcaption>
          </figure>
          <figure className="vision-tile">
            <img src="/marcha-vision-aerial.jpeg" alt="" loading="lazy" />
            <figcaption><span>{t("Un marché ancré dans le Grand Tunis")}</span></figcaption>
          </figure>
          <figure className="vision-tile">
            <img src="/marcha-vision-robot-client.png" alt="" loading="lazy" />
            <figcaption><span>{t("Une expérience accompagnée et moderne")}</span></figcaption>
          </figure>
          <figure className="vision-tile">
            <img src="/marcha-vision-map.jpeg" alt="" loading="lazy" />
            <figcaption><span>{t("Grand Tunis")}</span></figcaption>
          </figure>
          <figure className="vision-tile">
            <img src="/marcha-vision-map-2.jpeg" alt="" loading="lazy" />
            <figcaption><span>{t("Grand Tunis")}</span></figcaption>
          </figure>
        </Reveal>
        <p className="catalog-disclaimer"><span /> {t("Visuels illustratifs générés par IA représentant le concept MARCHA. Le magasin n'est pas encore ouvert et ces images ne reflètent pas un lieu, des avis ou des horaires réels.")}</p>
      </section>

      <Reveal className="marketplace-panels section-pad" id="producteurs">
        <article className="marketplace-panel producer-panel"><span className="eyebrow">{t("Producteurs & fournisseurs")}</span><h2>{t("Les savoir-faire d'ici,")}<br /><em>{t("au cœur du marché.")}</em></h2><p>{t("MARCHA prévoit de réunir producteurs, artisans et fournisseurs sur une même plateforme. Les partenaires seront présentés après validation.")}</p><a href="#newsletter" className="button button-light">{t("Devenir partenaire")} <ArrowRight size={16} /></a></article>
        <article className="marketplace-panel pro-panel" id="professionnels"><span className="eyebrow eyebrow-light">{t("Restaurants · Hôtels · Cafés")}</span><h2>{t("Votre marché,")}<br /><em>{t("aussi pour les pros.")}</em></h2><p>{t("Simplifiez vos approvisionnements avec une offre multi-fournisseurs pensée pour les professionnels.")}</p><a href="#newsletter" className="button button-light">{t("Découvrir l'offre professionnelle")} <ArrowRight size={16} /></a></article>
      </Reveal>
    </>
  );
}

function PromotionCountdown({ endAt }: { endAt: string | null }) {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [endAt]);
  if (!endAt) return <span className="promotion-countdown">{t("Offre en cours")}</span>;
  const secondsLeft = Math.max(0, Math.floor((Date.parse(endAt) - now) / 1000));
  const days = Math.floor(secondsLeft / 86400);
  const hours = Math.floor((secondsLeft % 86400) / 3600);
  const minutes = Math.floor((secondsLeft % 3600) / 60);
  const seconds = secondsLeft % 60;
  return <span className="promotion-countdown">{secondsLeft === 0 ? t("Offre terminée") : `${t("Se termine dans")} ${days ? `${days} ${t("j")} ` : ""}${String(hours).padStart(2, "0")} h ${String(minutes).padStart(2, "0")} min ${String(seconds).padStart(2, "0")} s`}</span>;
}

function PromoPopup({
  promotion,
  onClose,
  onViewPromotions,
}: {
  promotion: PromotionCampaign;
  onClose: () => void;
  onViewPromotions: () => void;
}) {
  const { t } = useLanguage();
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);
  const discount = promotion.discountType === "percentage"
    ? `-${promotion.discountValue}%`
    : `-${formatPrice(promotion.discountValue)}`;
  return (
    <div className="promo-popup-backdrop" role="presentation" onClick={onClose}>
      <div className="promo-popup" role="dialog" aria-modal="true" aria-labelledby="promo-popup-title" onClick={(event) => event.stopPropagation()}>
        <button type="button" className="promo-popup-close" aria-label={t("Fermer")} onClick={onClose}><X size={18} /></button>
        {promotion.bannerImageUrl && <div className="promo-popup-image"><img src={promotion.bannerImageUrl} alt="" /></div>}
        <div className="promo-popup-body">
          <span className="promo-popup-badge">{discount}</span>
          <span className="eyebrow">{t("Offre MARCHA")}</span>
          <h3 id="promo-popup-title">{t(promotion.title)}</h3>
          {promotion.description.trim() && <p>{t(promotion.description)}</p>}
          <PromotionCountdown endAt={promotion.endAt} />
          <button type="button" className="button button-dark" onClick={onViewPromotions}>{t("Voir l'offre")} <ArrowRight size={16} /></button>
        </div>
      </div>
    </div>
  );
}

function PromotionCampaignCard({
  promotion,
  openProduct,
  favoriteIds,
  toggleFavorite,
  productLimit,
}: {
  promotion: PromotionCampaign;
  openProduct: (product: Product) => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
  productLimit?: number;
}) {
  const { t } = useLanguage();
  const discount = promotion.discountType === "percentage"
    ? `-${promotion.discountValue}%`
    : `-${formatPrice(promotion.discountValue)} / unité`;
  const campaignProducts = productLimit ? promotion.products.slice(0, productLimit) : promotion.products;
  return (
    <article className="promotion-campaign">
      <div className="promotion-campaign-banner">
        {promotion.bannerImageUrl && <img src={promotion.bannerImageUrl} alt="" loading="lazy" />}
        <span className="promotion-discount-badge">{discount}</span>
        <div className="promotion-campaign-title"><span className="eyebrow eyebrow-light">{t("Offre MARCHA")}</span><h3>{t(promotion.title)}</h3></div>
      </div>
      <div className="promotion-campaign-body">
        <div><p>{t(promotion.description)}</p><PromotionCountdown endAt={promotion.endAt} /></div>
        <div className="promotion-campaign-products">
          {campaignProducts.map((product) => <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite={favoriteIds.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} />)}
          {!promotion.products.length && <p className="catalog-empty-note">{t("Aucun produit publié ne correspond à cette campagne.")}</p>}
        </div>
      </div>
    </article>
  );
}

function PromotionHighlights({
  promotions,
  openProduct,
  favoriteIds,
  toggleFavorite,
  showPromotions,
}: {
  promotions: PromotionCampaign[];
  openProduct: (product: Product) => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
  showPromotions: () => void;
}) {
  const { t } = useLanguage();
  if (!promotions.length) return null;
  return (
    <section className="promotion-highlights section-pad">
      <div className="section-heading">
        <div><span className="eyebrow">{t("Sélection temporaire")}</span><h2>{t("Les offres du")} <em>{t("marché.")}</em></h2></div>
        <button className="text-link" onClick={showPromotions}>{t("Toutes les promotions")} <ArrowRight size={16} /></button>
      </div>
      <Reveal className="promotion-campaign-list">
        {promotions.slice(0, 2).map((promotion) => <PromotionCampaignCard key={promotion.id} promotion={promotion} openProduct={openProduct} favoriteIds={favoriteIds} toggleFavorite={toggleFavorite} productLimit={4} />)}
      </Reveal>
    </section>
  );
}

function PromotionsPage({
  promotions,
  error,
  openProduct,
  showCatalog,
  favoriteIds,
  toggleFavorite,
}: {
  promotions: PromotionCampaign[];
  error: string;
  openProduct: (product: Product) => void;
  showCatalog: () => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="promotions-page">
      <div className="catalog-topline"><button className="back-link" onClick={showCatalog}><ArrowLeft size={15} /> {t("Tout le marché")}</button><span>MARCHA <i /> {t("OFFRES EN COURS")}</span></div>
      <div className="catalog-title"><div><span className="eyebrow">{t("Campagnes actives")}</span><h1>{t("Les offres du")} <em>{t("marché.")}</em></h1></div><p>{t("Retrouvez les produits concernés, les prix réduits et la date de fin de chaque campagne.")}</p></div>
      {error && <p className="api-alert" role="alert">{t("Les promotions n’ont pas pu être actualisées.")} {error}</p>}
      {promotions.length ? <div className="promotion-campaign-list">
        {promotions.map((promotion) => <PromotionCampaignCard key={promotion.id} promotion={promotion} openProduct={openProduct} favoriteIds={favoriteIds} toggleFavorite={toggleFavorite} />)}
      </div> : <div className="empty-results"><Sparkles size={24} /><h2>{t("Aucune promotion active pour le moment.")}</h2><p>{t("Les campagnes validées apparaîtront ici pendant leur période de validité.")}</p><button className="button button-dark" onClick={showCatalog}>{t("Voir le catalogue")} <ArrowRight size={16} /></button></div>}
    </section>
  );
}

function CatalogPage({
  categories,
  loading,
  hasMore,
  onLoadMore,
  activeCategory,
  setActiveCategory,
  search,
  setSearch,
  filteredProducts,
  openProduct,
  goHome,
  sortOrder,
  setSortOrder,
  minPrice,
  setMinPrice,
  maxPrice,
  setMaxPrice,
  promotionsOnly,
  setPromotionsOnly,
  favoriteIds,
  toggleFavorite,
}: {
  categories: Category[];
  loading: boolean;
  hasMore: boolean;
  onLoadMore: () => void;
  activeCategory: string;
  setActiveCategory: (category: string) => void;
  search: string;
  setSearch: (value: string) => void;
  filteredProducts: Product[];
  openProduct: (product: Product) => void;
  goHome: () => void;
  sortOrder: "relevance" | "name" | "price" | "newest";
  setSortOrder: (sort: "relevance" | "name" | "price" | "newest") => void;
  minPrice: string;
  setMinPrice: (price: string) => void;
  maxPrice: string;
  setMaxPrice: (price: string) => void;
  promotionsOnly: boolean;
  setPromotionsOnly: (only: boolean) => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
}) {
  const { t } = useLanguage();
  const [filtersOpen, setFiltersOpen] = useState(false);

  return (
    <section className="catalog-page">
      <div className="catalog-topline"><button className="back-link" onClick={goHome}><ArrowLeft size={15} /> {t("Accueil")}</button><span>{t("LE MARCHÉ MARCHA")} <i /> {t("GRAND TUNIS")}</span></div>
      <div className="catalog-title"><div><span className="eyebrow">{t("Catalogue multi-catégories")}</span><h1>{t("Tous les")} <em>{t("produits.")}</em></h1></div><p>{t("Parcourez les produits publiés, leurs prix, leurs unités et leurs informations de provenance.")}</p></div>
      <div className="catalog-toolbar">
        <div className="catalog-search"><Search size={17} /><label className="visually-hidden" htmlFor="catalog-search">{t("Rechercher dans les produits")}</label><input id="catalog-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t("Rechercher un produit...")} /><button onClick={() => setSearch("")} aria-label={t("Effacer la recherche")}>{search && <X size={16} />}</button></div>
        <button type="button" className="mobile-filter-toggle" onClick={() => setFiltersOpen(!filtersOpen)} aria-expanded={filtersOpen}><SlidersHorizontal size={14} /> {t("Filtres")}</button>
        <label className="sort-control"><SlidersHorizontal size={15} /><span className="visually-hidden">{t("Trier les produits")}</span><select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as "relevance" | "name" | "price" | "newest")}><option value="relevance">{t("Pertinence")}</option><option value="newest">{t("Nouveautés")}</option><option value="name">{t("Nom")}</option><option value="price">{t("Prix croissant")}</option></select></label>
      </div>
      <div className={`catalog-filters ${filtersOpen ? "catalog-filters-open" : ""}`}>
        <label>{t("Prix minimum")}<input type="number" min="0" step="0.001" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} /></label>
        <label>{t("Prix maximum")}<input type="number" min={minPrice || "0"} step="0.001" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} /></label>
        <label className="promotions-filter"><input type="checkbox" checked={promotionsOnly} onChange={(event) => setPromotionsOnly(event.target.checked)} /> {t("Promotions uniquement")}</label>
        <button type="button" className="mobile-filter-close" onClick={() => setFiltersOpen(false)}>{t("Appliquer")}</button>
      </div>
      <div className="catalog-body">
        <aside className="category-sidebar" aria-label={t("Filtrer par catégorie")}>
          <button className={activeCategory === "Tout" ? "sidebar-category selected" : "sidebar-category"} onClick={() => setActiveCategory("Tout")}>{t("Tout le marché")}</button>
          {categories.map((category) => <button key={category.id} className={activeCategory === category.name ? "sidebar-category selected" : "sidebar-category"} onClick={() => setActiveCategory(category.name)}>{t(category.name)}<span>{category.productCount}</span></button>)}
          <div className="sidebar-note"><ShieldCheck size={16} /><span>{t("La disponibilité reflète les quantités publiées en stock.")}</span></div>
        </aside>
        <div className="catalog-results">
          <div className="results-topline"><span>{filteredProducts.length} {t(filteredProducts.length === 1 ? "fiche" : "fiches")} <i /> {t(activeCategory)}</span><button className="sort-button" onClick={() => { setActiveCategory("Tout"); setSearch(""); setSortOrder("relevance"); setMinPrice(""); setMaxPrice(""); setPromotionsOnly(false); }}>{t("Effacer les filtres")} <X size={13} /></button></div>
          {filteredProducts.length > 0 ? (
            <div className="product-grid catalog-product-grid">
              {filteredProducts.map((product) => <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite={favoriteIds.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} />)}
            </div>
          ) : loading ? (
            <div className="product-grid catalog-product-grid" aria-hidden="true">
              {Array.from({ length: 8 }).map((_, index) => (
                <div className="product-card-skeleton" key={index}><div className="skeleton-image" /><div className="skeleton-line skeleton-line-wide" /><div className="skeleton-line skeleton-line-narrow" /></div>
              ))}
            </div>
          ) : (
            <div className="empty-results"><Search size={24} /><h2>{t("Aucun produit trouvé.")}</h2><p>{t("Essayez un autre mot-clé ou explorez l'ensemble du marché.")}</p><button className="button button-dark" onClick={() => { setSearch(""); setActiveCategory("Tout"); }}>{t("Voir tout le marché")} <ArrowRight size={16} /></button></div>
          )}
          {hasMore && <button className="button button-dark catalog-load-more" onClick={onLoadMore} disabled={loading}>{t(loading ? "Chargement…" : "Afficher plus de produits")}</button>}
          <p className="catalog-disclaimer"><span /> {t("Seuls les produits publiés et les fournisseurs approuvés sont affichés.")}</p>
        </div>
      </div>
    </section>
  );
}

function availabilityLabel(availability: Product["availability"]): string {
  if (availability === "out_of_stock") return "Rupture de stock";
  if (availability === "low_stock") return "Stock limité";
  return "En stock";
}

function ProductCard({
  product,
  onClick,
  isFavorite = false,
  onFavorite,
}: {
  product: Product;
  onClick: () => void;
  isFavorite?: boolean;
  onFavorite?: () => void;
}) {
  const { t } = useLanguage();
  const { addToCart, quantities } = useCart();
  const canOrder = product.availability !== "out_of_stock" && product.availableQuantity >= product.minOrderQty;
  const isNew = Date.now() - Date.parse(product.createdAt) < 14 * 24 * 60 * 60 * 1000;
  return (
    <article className="product-card">
      <div className="product-image-wrap">
        <button className="product-image-button" onClick={onClick} aria-label={`${t("Voir le produit")} ${t(product.name)}`}>
          <ProductPhoto src={product.image} alt={t(product.name)} />
          <span className="product-badge">{t(product.category)}</span>
          {isNew && !product.promotion && <span className="product-new-badge">{t("Nouveau")}</span>}
          {product.promotion && <span className="product-sale-badge">-{product.promotion.discountType === "percentage" ? `${product.promotion.discountValue}%` : formatPrice(product.promotion.discountValue)}</span>}
        </button>
        {onFavorite && <button className={isFavorite ? "favorite-button is-favorite" : "favorite-button"} aria-label={`${t(isFavorite ? "Retirer" : "Ajouter")} ${t(product.name)} ${t(isFavorite ? "des favoris" : "aux favoris")}`} aria-pressed={isFavorite} onClick={onFavorite}><Heart size={16} fill={isFavorite ? "currentColor" : "none"} /></button>}
      </div>
      <div className="product-card-body">
        <span className="product-source-label">{t(product.source === "marcha_direct" ? "MARCHA DIRECT" : "PARTENAIRE")}</span>
        <button className="product-name" onClick={onClick}>{t(product.name)}</button>
        <div className="product-card-bottom"><span className="product-price">{formatPrice(product.price)}{product.discount > 0 && <del>{formatPrice(product.regularPrice)}</del>}</span><span className="product-unit">{t(product.unit)}</span></div>
        <p className={`product-availability availability-${product.availability}`}><span /> {t(availabilityLabel(product.availability))}</p>
        <button
          className="product-add-button"
          disabled={!canOrder}
          title={t(canOrder ? "Ajouter au panier" : "Produit en rupture de stock")}
          onClick={() => addToCart(product)}
        >
          <ShoppingBasket size={14} />
          {t(canOrder ? quantities[product.id] ? "Ajouter encore" : "Ajouter au panier" : "Rupture de stock")}
        </button>
      </div>
    </article>
  );
}

function ProductGallery({ images, name }: { images: Product["images"]; name: string }) {
  const { t } = useLanguage();
  const [activeIndex, setActiveIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const sorted = useMemo(() => [...images].sort((a, b) => a.sortOrder - b.sortOrder), [images]);
  const activeUrl = sorted[activeIndex]?.url ?? "";
  return (
    <div className="product-gallery">
      <button type="button" className="product-gallery-main" onClick={() => activeUrl && setLightboxOpen(true)} aria-label={t("Agrandir la photo")}>
        <ProductPhoto src={activeUrl} alt={name} />
        {activeUrl && <span className="gallery-zoom-hint"><ZoomIn size={15} /> {t("Agrandir")}</span>}
      </button>
      {sorted.length > 1 && (
        <div className="product-gallery-thumbs">
          {sorted.map((image, index) => (
            <button type="button" key={image.id} className={index === activeIndex ? "gallery-thumb active" : "gallery-thumb"} onClick={() => setActiveIndex(index)} aria-label={`${t("Photo")} ${index + 1}`}>
              <img src={image.url} alt="" />
            </button>
          ))}
        </div>
      )}
      {lightboxOpen && activeUrl && (
        <div className="gallery-lightbox" role="dialog" aria-modal="true" aria-label={t("Photo du produit en plein écran")} onClick={() => setLightboxOpen(false)}>
          <button type="button" className="gallery-lightbox-close" aria-label={t("Fermer")} onClick={() => setLightboxOpen(false)}><X size={22} /></button>
          <img src={activeUrl} alt={name} onClick={(event) => event.stopPropagation()} />
        </div>
      )}
    </div>
  );
}

function ProductPage({
  product,
  relatedProducts,
  openProduct,
  showCatalog,
  favoriteIds,
  toggleFavorite,
}: {
  product: Product;
  relatedProducts: Product[];
  openProduct: (product: Product) => void;
  showCatalog: (category?: string) => void;
  favoriteIds: string[];
  toggleFavorite: (productId: string) => void;
}) {
  const { t } = useLanguage();
  const { addToCart, quantities } = useCart();
  const canOrder = product.availability !== "out_of_stock" && product.availableQuantity >= product.minOrderQty;
  const [quantity, setQuantity] = useState(product.minOrderQty);
  useEffect(() => { setQuantity(product.minOrderQty); }, [product.id, product.minOrderQty]);
  const atMaxQuantity = quantity + product.minOrderQty > product.availableQuantity;
  return (
    <section className="product-page">
      <div className="product-page-topline">
        <button className="back-link" onClick={() => showCatalog(product.category)}><ArrowLeft size={15} /> {t("Retour aux produits")}</button>
        <span className="product-breadcrumb">{t("Accueil")} <i /> {t(product.category)} <i /> {t(product.name)}</span>
      </div>
      <div className="product-detail-layout">
        <ProductGallery images={product.images} name={t(product.name)} />
        <div className="product-detail-copy">
          <span className="eyebrow">{t(product.category)}</span>
          <h1>{t(product.name)}</h1>
          <div className="detail-price"><strong>{formatPrice(product.price)}</strong>{product.discount > 0 && <del>{formatPrice(product.regularPrice)}</del>}<span>/ {t(product.unit)}</span></div>
          {product.description.trim() && <p className="detail-description">{t(product.description)}</p>}
          <p className={`detail-availability-badge availability-${product.availability}`}><span /> {t(availabilityLabel(product.availability))}</p>
          {canOrder && (
            <div className="quantity-selector" role="group" aria-label={t("Quantité")}>
              <button type="button" onClick={() => setQuantity((current) => Math.max(product.minOrderQty, current - product.minOrderQty))} disabled={quantity <= product.minOrderQty} aria-label={t("Diminuer la quantité")}>−</button>
              <span>{quantity} {t(product.unit)}</span>
              <button type="button" onClick={() => setQuantity((current) => Math.min(product.availableQuantity, current + product.minOrderQty))} disabled={atMaxQuantity} aria-label={t("Augmenter la quantité")}>+</button>
            </div>
          )}
          <div className="product-detail-actions"><button className="button button-dark product-unavailable" disabled={!canOrder} onClick={() => addToCart(product, quantity)}><ShoppingBasket size={16} /> {t(canOrder ? quantities[product.id] ? "Ajouter encore au panier" : "Ajouter au panier" : "Rupture de stock")}</button><button className={favoriteIds.includes(product.id) ? "detail-favorite is-favorite" : "detail-favorite"} aria-label={t(favoriteIds.includes(product.id) ? "Retirer des favoris" : "Ajouter aux favoris")} aria-pressed={favoriteIds.includes(product.id)} onClick={() => toggleFavorite(product.id)}><Heart size={18} fill={favoriteIds.includes(product.id) ? "currentColor" : "none"} /></button></div>
          {product.origin && <div className="detail-origin-box"><MapPin size={17} /><div><span>{t("ORIGINE")}</span><strong>{t(product.origin)}</strong></div></div>}
          <span className="product-page-note"><ShieldCheck size={14} /> {t("Produit publié dans le catalogue MARCHA.")}</span>
        </div>
      </div>
      <div className="product-information">
        {product.origin && <article><span>{t("PROVENANCE")}</span><h2>{t("Origine du produit")}</h2><p>{t(product.origin)}</p></article>}
        <article><span>{t("FORMAT")}</span><h2>{t("Prix et unité")}</h2><p>{product.packageSize ? `${t("Format")}: ${t(product.packageSize)} · ` : ""}{formatPrice(product.price)} / {t(product.unit)}</p></article>
      </div>
      {relatedProducts.length > 0 && (
        <section className="related-products">
          <div className="section-heading featured-heading"><div><span className="eyebrow">{t("Dans la même famille")}</span><h2>{t("À découvrir")} <em>{t("aussi.")}</em></h2></div></div>
          <div className="product-grid">
            {relatedProducts.map((relatedProduct) => <ProductCard key={relatedProduct.id} product={relatedProduct} onClick={() => openProduct(relatedProduct)} isFavorite={favoriteIds.includes(relatedProduct.id)} onFavorite={() => toggleFavorite(relatedProduct.id)} />)}
          </div>
        </section>
      )}
      <p className="catalog-disclaimer"><span /> {t("Cette fiche reflète les dernières informations publiées par MARCHA.")}</p>
    </section>
  );
}

function FavoritesPage({
  favorites,
  openProduct,
  toggleFavorite,
  showCatalog,
}: {
  favorites: Product[];
  openProduct: (product: Product) => void;
  toggleFavorite: (productId: string) => void;
  showCatalog: (category?: string) => void;
}) {
  const { t } = useLanguage();
  return (
    <section className="utility-page">
      <div className="catalog-topline"><span>{t("VOTRE SÉLECTION")}</span><span>MARCHA <i /> {t("FAVORIS")}</span></div>
      <div className="catalog-title"><div><span className="eyebrow">{t("À retrouver facilement")}</span><h1>{t("Mes")} <em>{t("favoris.")}</em></h1></div><p>{t("Vos favoris sont conservés dans cette session. Aucun compte n'est requis.")}</p></div>
      {favorites.length ? (
        <Reveal className="product-grid utility-product-grid">
          {favorites.map((product) => <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite onFavorite={() => toggleFavorite(product.id)} />)}
        </Reveal>
      ) : (
        <div className="empty-results"><Heart size={25} /><h2>{t("Votre sélection est vide.")}</h2><p>{t("Ajoutez des produits aux favoris pour les retrouver ici.")}</p><button className="button button-dark" onClick={() => showCatalog()}>{t("Parcourir les produits")} <ArrowRight size={16} /></button></div>
      )}
    </section>
  );
}

type PaymentChoice = "wallet" | "qr_nfc" | "card_terminal" | "cash";

/** Shown right after the order is confirmed: the customer chooses how to pay, then confirms. */
function OrderPaymentChoice({ order, showCatalog, goToAccount }: {
  order: CustomerOrder;
  showCatalog: (category?: string) => void;
  goToAccount: () => void;
}) {
  const { t } = useLanguage();
  const [balance, setBalance] = useState<number | null>(null);
  const [choice, setChoice] = useState<PaymentChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ method: PaymentChoice; balanceTnd?: number } | null>(null);
  const [scanning, setScanning] = useState(false);
  const total = Number(order.totalTnd);

  useEffect(() => {
    apiRequest<{ balanceTnd: number }>("/api/customer/wallet?limit=5")
      .then(({ balanceTnd }) => {
        setBalance(balanceTnd);
        setChoice((current) => current ?? (balanceTnd >= total ? "wallet" : "qr_nfc"));
      })
      .catch(() => {
        setBalance(null);
        setChoice((current) => current ?? "qr_nfc");
      });
  }, [total]);

  const enough = balance !== null && balance >= total;

  const confirm = async () => {
    if (!choice) return;
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ method: PaymentChoice; paid: boolean; balanceTnd?: number }>(`/api/customer/orders/${order.id}/payment-choice`, {
        method: "POST",
        body: JSON.stringify({ method: choice }),
      });
      setDone({ method: result.method, balanceTnd: result.balanceTnd });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("Le paiement n'a pas pu être enregistré."));
    } finally {
      setBusy(false);
    }
  };

  const options: { id: PaymentChoice; title: string; text: string; icon: ReactNode; disabled?: boolean; extra?: ReactNode }[] = [
    {
      id: "wallet",
      title: t("Mon crédit MARCHA"),
      text: balance === null ? "…" : `${t("Solde")} : ${formatPrice(balance)} · ${t("payé tout de suite")}`,
      icon: <Wallet size={20} />,
      disabled: !enough,
      extra: balance !== null && !enough
        ? <button type="button" className="pay-choice-link" onClick={goToAccount}>{t("Crédit insuffisant : recharger avec un code")}</button>
        : null,
    },
    {
      id: "qr_nfc",
      title: t("QR code ou NFC du livreur"),
      text: t("À la livraison, scannez le QR code du livreur ou touchez son badge NFC, et payez avec votre crédit."),
      icon: <QrCode size={20} />,
    },
    {
      id: "card_terminal",
      title: t("Carte bancaire"),
      text: t("Sur le terminal de paiement du livreur ou de la boutique."),
      icon: <CreditCard size={20} />,
    },
    {
      id: "cash",
      title: t("Espèces"),
      text: t("Vous payez le livreur à la réception."),
      icon: <Banknote size={20} />,
    },
  ];

  if (done) {
    const doneText: Record<PaymentChoice, string> = {
      wallet: t("Payée avec votre crédit MARCHA."),
      qr_nfc: t("À la livraison, scannez le QR code du livreur ou touchez son badge NFC pour payer."),
      card_terminal: t("Le livreur vous présentera son terminal de paiement à la livraison."),
      cash: t("Préparez le montant en espèces pour la livraison."),
    };
    return (
      <section className="checkout-success pay-choice-done" role="status">
        {done.method === "wallet" ? (
          <Suspense fallback={<BadgeCheck size={30} />}>
            <PaymentSuccessAnimation amount={formatPrice(total)} title={t("Paiement réussi !")} subtitle={`${t("Nouveau solde")} : ${formatPrice(done.balanceTnd ?? 0)}`} />
          </Suspense>
        ) : <BadgeCheck size={30} />}
        <span className="eyebrow">{t("Commande confirmée")} · {order.orderNumber}</span>
        <h2>{done.method === "wallet" ? t("Merci, c'est payé.") : t("Merci pour votre commande.")}</h2>
        <p>{doneText[done.method]}</p>
        <p>{t("Total")} : <strong>{formatPrice(total)}</strong></p>
        {done.method === "qr_nfc" && (
          <button type="button" className="button button-dark" onClick={() => setScanning(true)}><QrCode size={16} /> {t("Scanner le QR code du livreur")}</button>
        )}
        <button className="button" onClick={() => showCatalog()}>{t("Continuer à explorer")} <ArrowRight size={16} /></button>
        {scanning && <QrScanner t={t} onClose={() => setScanning(false)} />}
      </section>
    );
  }

  return (
    <section className="pay-choice" aria-labelledby="pay-choice-title">
      <div className="pay-choice-head">
        <BadgeCheck size={26} />
        <div>
          <span className="eyebrow">{t("Commande enregistrée")} · {order.orderNumber}</span>
          <h2 id="pay-choice-title">{t("Comment voulez-vous payer ?")}</h2>
        </div>
        <strong className="pay-choice-total">{formatPrice(total)}</strong>
      </div>
      <div className="pay-choice-list" role="radiogroup" aria-label={t("Mode de paiement")}>
        {options.map((option) => (
          <label key={option.id} className={`pay-choice-option ${choice === option.id ? "is-selected" : ""} ${option.disabled ? "is-disabled" : ""}`}>
            <input type="radio" name="pay-choice" value={option.id} checked={choice === option.id} disabled={option.disabled} onChange={() => setChoice(option.id)} />
            <span className="pay-choice-icon">{option.icon}</span>
            <span className="pay-choice-text">
              <strong>{option.title}</strong>
              <small>{option.text}</small>
              {option.extra}
            </span>
          </label>
        ))}
        <div className="pay-choice-option is-disabled" aria-disabled="true">
          <span className="pay-choice-icon"><CreditCard size={20} /></span>
          <span className="pay-choice-text">
            <strong>{t("Carte bancaire en ligne")}</strong>
            <small>{t("Bientôt disponible.")}</small>
          </span>
        </div>
      </div>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <button type="button" className="button button-dark checkout-submit" onClick={() => void confirm()} disabled={!choice || busy}>
        {busy ? t("Enregistrement…") : choice === "wallet" ? `${t("Payer")} ${formatPrice(total)}` : t("Confirmer")} <ArrowRight size={15} />
      </button>
    </section>
  );
}

function CartPage({
  lines,
  products,
  productErrors,
  onRetryProduct,
  onQuantityChange,
  onRemove,
  onOrderPlaced,
  showCatalog,
  goToAccount,
}: {
  lines: CartLine[];
  products: Record<string, Product>;
  productErrors: Record<string, string>;
  onRetryProduct: (productId: string) => void;
  onQuantityChange: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onOrderPlaced: () => void;
  showCatalog: (category?: string) => void;
  goToAccount: () => void;
}) {
  const { t } = useLanguage();
  const [authStatus, setAuthStatus] = useState<"checking" | "signed-in" | "signed-out" | "error">("checking");
  const [authError, setAuthError] = useState("");
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState("");
  const [addressesLoading, setAddressesLoading] = useState(true);
  const [zonesLoading, setZonesLoading] = useState(true);
  const [addressError, setAddressError] = useState("");
  const [zoneError, setZoneError] = useState("");
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressSaving, setAddressSaving] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [order, setOrder] = useState<(CustomerOrder & { paidWithWallet?: boolean; walletBalanceTnd?: number }) | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ user: { firstName: string; lastName: string; email: string } }>("/api/auth/me", { signal: controller.signal })
      .then(() => {
        if (controller.signal.aborted) return;
        setAuthStatus("signed-in");
        apiRequest<{ addresses: Address[] }>("/api/customer/addresses", { signal: controller.signal })
          .then(({ addresses: loadedAddresses }) => {
            setAddresses(loadedAddresses);
            setSelectedAddressId((current) => current || loadedAddresses[0]?.id || "");
          })
          .catch((error: unknown) => {
            if (!controller.signal.aborted) setAddressError(error instanceof Error ? error.message : t("Les adresses n'ont pas pu être chargées."));
          })
          .finally(() => {
            if (!controller.signal.aborted) setAddressesLoading(false);
          });
        apiRequest<{ zones: DeliveryZone[] }>("/api/delivery-zones", { signal: controller.signal })
          .then(({ zones: availableZones }) => {
            const activeZones = availableZones.filter((zone) => zone.isActive !== false);
            setZones(activeZones);
            setSelectedZoneId((current) => current || activeZones[0]?.id || "");
          })
          .catch((error: unknown) => {
            if (!controller.signal.aborted) setZoneError(error instanceof Error ? error.message : t("Les zones de livraison n'ont pas pu être chargées."));
          })
          .finally(() => {
            if (!controller.signal.aborted) setZonesLoading(false);
          });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.status === 401) {
          setAuthStatus("signed-out");
        } else {
          setAuthStatus("error");
          setAuthError(error instanceof Error ? error.message : t("Le compte n'a pas pu être vérifié."));
        }
      });
    return () => controller.abort();
  }, []);

  const saveAddress = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setAddressSaving(true);
    setAddressError("");
    const values = new FormData(form);
    const input = {
      label: String(values.get("label") ?? "").trim(),
      recipient: String(values.get("recipient") ?? "").trim(),
      phone: String(values.get("phone") ?? "").trim(),
      street: String(values.get("street") ?? "").trim(),
      city: String(values.get("city") ?? "").trim(),
      postalCode: String(values.get("postalCode") ?? "").trim(),
      region: String(values.get("region") ?? "").trim(),
    };
    try {
      const { address } = await apiRequest<{ address: Address }>("/api/customer/addresses", {
        method: "POST",
        body: JSON.stringify(input),
      });
      setAddresses((current) => [address, ...current]);
      setSelectedAddressId(address.id);
      setShowAddressForm(false);
    } catch (error) {
      setAddressError(error instanceof Error ? error.message : t("L'adresse n'a pas pu être enregistrée."));
    } finally {
      setAddressSaving(false);
    }
  };

  const submitOrder = async () => {
    setCheckoutError("");
    if (!selectedAddressId || !addresses.some((address) => address.id === selectedAddressId)) {
      setCheckoutError(t("Choisissez une adresse de livraison enregistrée."));
      return;
    }
    // The zone is optional; one that is chosen must still be available.
    if (selectedZoneId && !zones.some((zone) => zone.id === selectedZoneId)) {
      setCheckoutError(t("Choisissez une zone de livraison disponible."));
      return;
    }
    const invalidLine = lines.find((line) => {
      const product = products[line.productId];
      return !product ||
        product.availability === "out_of_stock" ||
        line.quantity < product.minOrderQty ||
        line.quantity > product.availableQuantity;
    });
    if (invalidLine) {
      setCheckoutError(t("Vérifiez les produits et les quantités disponibles avant de commander."));
      return;
    }
    setPlacingOrder(true);
    try {
      const result = await apiRequest<{ order: CustomerOrder & { paidWithWallet?: boolean; walletBalanceTnd?: number } }>("/api/customer/orders", {
        method: "POST",
        body: JSON.stringify({
          // The customer chooses how to pay on the next screen, once the order exists.
          paymentMethod: "cash_on_delivery",
          addressId: selectedAddressId,
          deliveryZoneId: selectedZoneId || undefined,
          items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
        }),
      });
      setOrder(result.order);
      onOrderPlaced();
    } catch (error) {
      setCheckoutError(error instanceof Error ? error.message : t("La commande n'a pas pu être créée."));
    } finally {
      setPlacingOrder(false);
    }
  };

  const orderProductIds = lines.filter((line) => products[line.productId]).length;
  const selectedZone = zones.find((zone) => zone.id === selectedZoneId);
  return (
    <section className="utility-page">
      <div className="catalog-topline"><span>{t("VOTRE COMMANDE")}</span><span>MARCHA <i /> {t("PANIER")}</span></div>
      <div className="catalog-title"><div><span className="eyebrow">{t("Votre sélection")}</span><h1>{t("Mon")} <em>{t("panier.")}</em></h1></div><p>{t("Vérifiez votre commande et confirmez-la avec paiement à la livraison.")}</p></div>
      {order ? (
        <OrderPaymentChoice order={order} showCatalog={showCatalog} goToAccount={goToAccount} />
      ) : lines.length === 0 ? (
        <div className="empty-results cart-empty"><ShoppingCart size={26} /><h2>{t("Votre panier est vide.")}</h2><p>{t("Ajoutez des produits disponibles au panier pour préparer une commande.")}</p><button className="button button-dark" onClick={() => showCatalog()}>{t("Continuer à explorer")} <ArrowRight size={16} /></button></div>
      ) : (
        <>
          <div className="cart-layout">
            <section className="cart-items-panel" aria-label={t("Articles du panier")}>
              <div className="checkout-section-heading"><h2>{t("Votre sélection")}</h2><span>{lines.length} {t(lines.length === 1 ? "produit" : "produits")}</span></div>
              {lines.map((line) => {
                const product = products[line.productId];
                return (
                  <article className="cart-line" key={line.productId}>
                    {product?.image
                      ? <img src={product.image} alt="" />
                      : <div className="cart-line-image"><ShoppingBasket size={20} /></div>}
                    <div className="cart-line-copy">
                      {product ? (
                        <>
                          <span className="eyebrow">{t(product.category)}</span>
                          <h3>{t(product.name)}</h3>
                          <span className="cart-unit-price">{formatPrice(product.price)}{product.discount > 0 && <del>{formatPrice(product.regularPrice)}</del>} / {t(product.unit)}</span>
                          <small>{t(product.availability === "out_of_stock" ? "Ce produit est actuellement épuisé." : "Disponibilité à confirmer lors de la commande.")}</small>
                        </>
                      ) : productErrors[line.productId] ? (
                        <><h3>{t("Produit impossible à charger")}</h3><button className="cart-retry" type="button" onClick={() => onRetryProduct(line.productId)}>{t("Réessayer")}</button><small>{productErrors[line.productId]}</small></>
                      ) : <><h3>{t("Chargement du produit…")}</h3><small>{t("Les informations actuelles seront vérifiées avant la commande.")}</small></>}
                    </div>
                    <div className="cart-line-controls">
                      {product && <label className="visually-hidden" htmlFor={`quantity-${line.productId}`}>{t("Quantité")} — {t(product.name)}</label>}
                      <div className="quantity-control">
                        <button type="button" aria-label={t("Diminuer la quantité")} onClick={() => {
                          const nextQuantity = line.quantity - (product?.minOrderQty ?? 1);
                          if (product && nextQuantity < product.minOrderQty) onRemove(line.productId);
                          else onQuantityChange(line.productId, nextQuantity);
                        }}><Minus size={14} /></button>
                        <input
                          id={`quantity-${line.productId}`}
                          type="number"
                          min={product?.minOrderQty ?? 1}
                          max={product?.availableQuantity}
                          step={product?.minOrderQty ?? 1}
                          value={line.quantity}
                          onChange={(event) => {
                            const quantity = Number(event.target.value);
                            if (Number.isFinite(quantity) && quantity > 0) onQuantityChange(line.productId, quantity);
                          }}
                        />
                        <button type="button" aria-label={t("Augmenter la quantité")} disabled={product ? line.quantity + product.minOrderQty > product.availableQuantity : false} onClick={() => onQuantityChange(line.productId, line.quantity + (product?.minOrderQty ?? 1))}><Plus size={14} /></button>
                      </div>
                      <span>{product ? t(product.unit) : ""}</span>
                      <button className="cart-remove" type="button" onClick={() => onRemove(line.productId)}><Trash2 size={14} /> {t("Retirer")}</button>
                    </div>
                  </article>
                );
              })}
              <p className="cart-total-note">{t("Les prix et le total définitifs sont calculés et validés par le serveur au moment de la commande.")}</p>
            </section>

            <section className="checkout-panel">
              <div className="checkout-section-heading"><h2>{t("Livraison")}</h2></div>
              {authStatus === "checking" && <p className="checkout-help">{t("Vérification de votre compte…")}</p>}
              {authStatus === "signed-out" && <div className="checkout-callout"><p>{t("Connectez-vous pour charger vos adresses et passer commande.")}</p><button className="button button-dark" type="button" onClick={goToAccount}>{t("Se connecter")} <ArrowRight size={15} /></button></div>}
              {authStatus === "error" && <p className="checkout-error" role="alert">{authError}</p>}
              {authStatus === "signed-in" && <>
                <label className="checkout-label" htmlFor="checkout-address">{t("Adresse de livraison")}</label>
                {addressesLoading ? <p className="checkout-help">{t("Chargement des adresses…")}</p> : addresses.length ? (
                  <select id="checkout-address" value={selectedAddressId} onChange={(event) => setSelectedAddressId(event.target.value)} required>
                    {addresses.map((address) => <option key={address.id} value={address.id}>{address.label || address.recipient} — {address.street}, {address.city}</option>)}
                  </select>
                ) : <p className="checkout-help">{t("Ajoutez une adresse pour continuer.")}</p>}
                {addressError && <p className="checkout-error" role="alert">{addressError}</p>}
                <button className="checkout-text-button" type="button" onClick={() => setShowAddressForm((current) => !current)}>{t(showAddressForm ? "Annuler" : "Ajouter une adresse")} <Plus size={14} /></button>
                {showAddressForm && <form className="address-form" onSubmit={(event) => void saveAddress(event)}>
                  <label className="checkout-label">{t("Libellé (facultatif)")}<input name="label" placeholder={t("Maison")} /></label>
                  <label className="checkout-label">{t("Nom du destinataire")}<input name="recipient" minLength={2} maxLength={160} required /></label>
                  <label className="checkout-label">{t("Téléphone")}<input name="phone" type="tel" placeholder="+216 20 000 000" pattern="(?:\\+216)?[24579][0-9]{7}" required /></label>
                  <label className="checkout-label">{t("Adresse")}<input name="street" minLength={3} maxLength={240} autoComplete="street-address" required /></label>
                  <div className="address-form-row">
                    <label className="checkout-label">{t("Ville")}<input name="city" minLength={2} maxLength={100} autoComplete="address-level2" required /></label>
                    <label className="checkout-label">{t("Code postal")}<input name="postalCode" maxLength={20} autoComplete="postal-code" /></label>
                  </div>
                  <label className="checkout-label">{t("Région")}<input name="region" defaultValue="Tunis" minLength={2} maxLength={100} required /></label>
                  <button className="button button-dark" type="submit" disabled={addressSaving}>{t(addressSaving ? "Enregistrement…" : "Enregistrer l'adresse")}</button>
                </form>}
                <label className="checkout-label" htmlFor="checkout-zone">{t("Zone de livraison")} <small>({t("facultatif")})</small></label>
                {zonesLoading ? <p className="checkout-help">{t("Chargement des zones…")}</p> : zones.length ? (
                  <select id="checkout-zone" value={selectedZoneId} onChange={(event) => setSelectedZoneId(event.target.value)}>
                    <option value="">{t("Sans zone : le livreur vous contacte")}</option>
                    {zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name}, {zone.city} — {formatPrice(Number(zone.feeTnd))}</option>)}
                  </select>
                ) : <p className="checkout-help">{t("Pas de zone à choisir : le livreur vous contacte pour la livraison.")}</p>}
                {zoneError && <p className="checkout-error" role="alert">{zoneError}</p>}
                {selectedZone && <p className="checkout-help">{t("Frais de livraison")}: {formatPrice(Number(selectedZone.feeTnd))}</p>}
                <p className="checkout-help">{t("Vous choisirez le mode de paiement juste après : crédit MARCHA, QR / NFC du livreur, carte ou espèces.")}</p>
                {checkoutError && <p className="checkout-error" role="alert">{checkoutError}</p>}
                <button className="button button-dark checkout-submit" type="button" onClick={() => void submitOrder()} disabled={
                  placingOrder ||
                  addressesLoading ||
                  zonesLoading ||
                  !selectedAddressId ||
                  orderProductIds !== lines.length
                }>{t(placingOrder ? "Envoi de la commande…" : "Confirmer la commande")} <ArrowRight size={15} /></button>
              </>}
            </section>
          </div>
          <section className="order-review">
            <div className="checkout-section-heading"><h2>{t("Récapitulatif des articles")}</h2></div>
            {lines.map((line) => {
              const product = products[line.productId];
              return <p key={line.productId}><span>{product ? t(product.name) : t("Produit")} × {line.quantity} {product ? t(product.unit) : ""}</span><strong>{product ? formatPrice(product.price) : "—"}{product?.discount ? <del>{formatPrice(product.regularPrice)}</del> : null}{product ? ` / ${t(product.unit)}` : ""}</strong></p>;
            })}
            <p className="order-review-total">{t("Total final")}: <strong>{t("calculé par le serveur après validation")}</strong></p>
          </section>
        </>
      )}
    </section>
  );
}

function Footer({ showCatalog, showPromotions, goHome }: { showCatalog: (category?: string) => void; showPromotions: () => void; goHome: () => void }) {
  const { t } = useLanguage();
  const goToSection = (id: string) => {
    goHome();
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 0);
  };

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-column"><Logo inverse onClick={goHome} /><p>{t("Tous vos produits. Un seul marché.")}</p><span className="footer-location"><MapPin size={14} /> {t("Un projet pour le Grand Tunis")}</span></div>
        <div className="footer-column"><span className="footer-heading">{t("Explorer")}</span><button onClick={() => showCatalog()}>{t("Tout le marché")}</button><button onClick={showPromotions}>{t("Promotions")}</button><button onClick={() => showCatalog("Fruits & légumes")}>{t("Fruits & légumes")}</button><button onClick={() => showCatalog("Artisanat local")}>{t("Produits locaux")}</button><button onClick={() => showCatalog("Épicerie")}>{t("Épicerie")}</button></div>
        <div className="footer-column"><span className="footer-heading">MARCHA</span><button onClick={() => goToSection("engagements")}>{t("Comment ça marche")}</button><button onClick={() => goToSection("producteurs")}>{t("Producteurs")}</button><button onClick={() => goToSection("professionnels")}>{t("Espace professionnel")}</button><button onClick={() => goToSection("newsletter")}>{t("Suivre le lancement")}</button></div>
        <div className="footer-contact"><span className="footer-heading">{t("Informations")}</span><p>{t("Projet en préparation pour le Grand Tunis. Les ventes, la livraison et le support ne sont pas encore activés.")}</p><button className="footer-email" onClick={() => showCatalog()}>{t("Découvrir le catalogue")} <ArrowUpRight size={15} /></button></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} MARCHA — {t("Concept de marketplace alimentaire.")}</span><span>{t("Une identité pensée pour le marché d'aujourd'hui.")}</span><a href="#home">{t("Retour en haut")} <ArrowUpRight size={13} /></a></div>
    </footer>
  );
}

export default App;
