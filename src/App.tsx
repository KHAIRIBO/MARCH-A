import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  ChevronDown,
  Clock3,
  Eye,
  EyeOff,
  Heart,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  PackageCheck,
  Search,
  ShieldCheck,
  ShoppingBasket,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import { categories, formatPrice, products, type Category, type Product } from "./data";

type View = "home" | "catalog" | "product" | "cart" | "favorites" | "account";

function readLocation() {
  const path = window.location.pathname;
  if (path === "/" || path === "/accueil") return { view: "home" as const, productId: null };
  if (path === "/marche") return { view: "catalog" as const, productId: null };
  if (path === "/panier") return { view: "cart" as const, productId: null };
  if (path === "/favoris") return { view: "favorites" as const, productId: null };
  if (path === "/compte") return { view: "account" as const, productId: null };
  const productMatch = path.match(/^\/produits\/(\d+)$/);
  if (productMatch) return { view: "product" as const, productId: Number(productMatch[1]) };
  return { view: "home" as const, productId: null };
}

function Logo({ inverse = false, onClick }: { inverse?: boolean; onClick?: () => void }) {
  return (
    <a className={`brand ${inverse ? "brand-inverse" : ""}`} href="#home" onClick={onClick} aria-label="MARCHÉO, accueil">
      <span className="brand-mark" aria-hidden="true">
        <span>M</span>
        <i />
      </span>
      <span className="brand-word">MARCHÉO<span className="brand-period">.</span></span>
    </a>
  );
}

function App() {
  const [view, setView] = useState<View>(() => readLocation().view);
  const [activeCategory, setActiveCategory] = useState<Category>("Tout");
  const [sortOrder, setSortOrder] = useState<"relevance" | "name" | "price">("relevance");
  const [search, setSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<number | null>(() => readLocation().productId);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<number[]>([]);
  const [newsletterEmail, setNewsletterEmail] = useState("");
  const [newsletterMessage, setNewsletterMessage] = useState("");
  const selectedProduct = products.find((product) => product.id === selectedProductId) ?? null;

  useEffect(() => {
    const handlePopState = () => {
      const location = readLocation();
      setView(location.view);
      setSelectedProductId(location.productId);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navigate = (nextView: View, path: string) => {
    window.history.pushState({}, "", path);
    setView(nextView);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    const matched = products.filter((product) => {
      const matchesCategory = activeCategory === "Tout" || product.category === activeCategory;
      const matchesSearch =
        !query ||
        `${product.name} ${product.category} ${product.origin ?? ""}`.toLocaleLowerCase("fr").includes(query);
      return matchesCategory && matchesSearch;
    });
    if (sortOrder === "name") return [...matched].sort((a, b) => a.name.localeCompare(b.name, "fr"));
    if (sortOrder === "price") return [...matched].sort((a, b) => (a.price ?? Number.MAX_VALUE) - (b.price ?? Number.MAX_VALUE));
    return matched;
  }, [activeCategory, search, sortOrder]);

  const showCatalog = (category: Category = "Tout") => {
    setActiveCategory(category);
    navigate("catalog", "/marche");
  };

  const goHome = () => {
    navigate("home", "/accueil");
    setActiveCategory("Tout");
  };

  const openProduct = (product: Product) => {
    setSelectedProductId(product.id);
    navigate("product", `/produits/${product.id}`);
  };

  const toggleFavorite = (productId: number) => {
    setFavoriteIds((current) =>
      current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId],
    );
  };

  const submitNewsletter = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newsletterEmail.trim()) return;
    setNewsletterMessage("La newsletter n'est pas encore connectée : aucune inscription n'a été envoyée.");
  };

  return (
    <div className="site-shell">
      <div className="announcement">
        <span>Le marché, à portée de main.</span>
        <span className="announcement-detail">Catalogue de démonstration · vente et livraison non activées</span>
      </div>

      <header className="site-header">
        <div className="header-inner">
          <button className="mobile-menu-button icon-button" onClick={() => setMobileMenuOpen(!mobileMenuOpen)} aria-label={mobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={mobileMenuOpen}>
            {mobileMenuOpen ? <X size={21} /> : <Menu size={21} />}
          </button>
          <Logo onClick={goHome} />
          <nav className={`main-nav ${mobileMenuOpen ? "main-nav-open" : ""}`} aria-label="Navigation principale">
            <button className={view === "home" ? "nav-link active" : "nav-link"} onClick={goHome}>Accueil</button>
            <button className={view === "catalog" || view === "product" ? "nav-link active" : "nav-link"} onClick={() => showCatalog()}>Tous les produits</button>
            <div className="category-nav">
              <button className="nav-link category-nav-trigger" aria-expanded={categoryMenuOpen} onClick={() => setCategoryMenuOpen(!categoryMenuOpen)}>Catégories <ChevronDown size={13} /></button>
              {categoryMenuOpen && <div className="category-menu">{categories.map((category) => <button key={category.name} onClick={() => { setCategoryMenuOpen(false); showCatalog(category.name); }}>{category.name}<ArrowRight size={13} /></button>)}</div>}
            </div>
            <button className={view === "favorites" ? "nav-link active" : "nav-link"} onClick={() => navigate("favorites", "/favoris")}>Mes favoris</button>
          </nav>
          <div className="header-actions">
            <button className="header-search" onClick={() => showCatalog()} aria-label="Rechercher un produit"><Search size={18} /></button>
            <button className="header-favorites" onClick={() => navigate("favorites", "/favoris")} aria-label={`Mes favoris, ${favoriteIds.length} produit(s)`}><Heart size={18} /><span>{favoriteIds.length}</span></button>
            <button className="header-account" onClick={() => navigate("account", "/compte")} aria-label="Mon compte"><UserRound size={17} /></button>
            <button className="header-cart" onClick={() => navigate("cart", "/panier")} aria-label="Panier, 0 article"><ShoppingCart size={18} /><span>0</span></button>
          </div>
        </div>
      </header>

      <main>
        {view === "home" ? (
          <HomePage
            search={search}
            setSearch={setSearch}
            showCatalog={showCatalog}
            openProduct={openProduct}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        ) : view === "catalog" ? (
          <CatalogPage
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            search={search}
            setSearch={setSearch}
            filteredProducts={filteredProducts}
            openProduct={openProduct}
            goHome={goHome}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        ) : view === "product" && selectedProduct ? (
          <ProductPage
            product={selectedProduct}
            relatedProducts={products.filter((product) => product.id !== selectedProduct.id && product.category === selectedProduct.category).slice(0, 3)}
            openProduct={openProduct}
            showCatalog={showCatalog}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        ) : view === "favorites" ? (
          <FavoritesPage
            favorites={products.filter((product) => favoriteIds.includes(product.id))}
            openProduct={openProduct}
            toggleFavorite={toggleFavorite}
            showCatalog={showCatalog}
          />
        ) : view === "cart" ? (
          <CartPage showCatalog={showCatalog} />
        ) : view === "account" ? (
          <AccountPage />
        ) : (
          <CatalogPage
            activeCategory={activeCategory}
            setActiveCategory={setActiveCategory}
            search={search}
            setSearch={setSearch}
            filteredProducts={filteredProducts}
            openProduct={openProduct}
            goHome={goHome}
            sortOrder={sortOrder}
            setSortOrder={setSortOrder}
            favoriteIds={favoriteIds}
            toggleFavorite={toggleFavorite}
          />
        )}

        {view === "home" && <section className="newsletter-section" id="newsletter">
          <div className="newsletter-icon"><Sparkles size={20} /></div>
          <div className="newsletter-copy">
            <span className="eyebrow">Une place au premier rang</span>
            <h2>Suivez l'ouverture de <em>MARCHÉO.</em></h2>
            <p>Les inscriptions newsletter seront activées au lancement.</p>
          </div>
          <form className="newsletter-form" onSubmit={submitNewsletter}>
            <label className="visually-hidden" htmlFor="newsletter-email">Votre adresse e-mail</label>
            <input id="newsletter-email" type="email" placeholder="Newsletter non connectée" value={newsletterEmail} onChange={(event) => setNewsletterEmail(event.target.value)} required />
            <button type="submit" aria-label="S'inscrire à la newsletter"><ArrowRight size={18} /></button>
            {newsletterMessage && <span className="newsletter-feedback" role="status">{newsletterMessage}</span>}
          </form>
        </section>}
      </main>

      <Footer showCatalog={showCatalog} goHome={goHome} />
    </div>
  );
}

function AccountPage() {
  const [formMode, setFormMode] = useState<"login" | "register">("login");
  const [message, setMessage] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

  const submitLogin = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setMessage("L'authentification n'est pas encore connectée. Aucun compte ni mot de passe n'a été enregistré.");
  };

  return (
    <section className="account-page">
      <div className="account-intro"><span className="eyebrow">Votre espace MARCHÉO</span><h1>Le marché est<br /><em>à vous.</em></h1><p>Connectez-vous pour retrouver vos informations et suivre vos commandes lorsque ces services seront disponibles.</p><div className="account-note"><ShieldCheck size={17} /> La navigation et le catalogue restent accessibles sans compte.</div></div>
      <section className="account-card">
        <div className="access-heading">
          <span className="eyebrow">{formMode === "login" ? "Heureux de vous retrouver" : "Rejoindre MARCHÉO"}</span>
          <h2>{formMode === "login" ? "Se connecter" : "Créer un compte"}</h2>
          <p>{formMode === "login" ? "Entrez vos identifiants pour continuer." : "L'inscription sera activée avec le compte client."}</p>
        </div>
        <div className="access-tabs" role="tablist" aria-label="Accès au compte">
          <button role="tab" aria-selected={formMode === "login"} className={formMode === "login" ? "access-tab selected" : "access-tab"} onClick={() => { setFormMode("login"); setMessage(""); }}>Se connecter</button>
          <button role="tab" aria-selected={formMode === "register"} className={formMode === "register" ? "access-tab selected" : "access-tab"} onClick={() => { setFormMode("register"); setMessage(""); }}>Créer un compte</button>
        </div>
        <form className="access-form" onSubmit={submitLogin}>
          {formMode === "register" && <label className="access-field"><span>Votre nom</span><div><UserRound size={17} /><input type="text" name="name" autoComplete="name" placeholder="Nom et prénom" required /></div></label>}
          <label className="access-field"><span>Adresse e-mail</span><div><Mail size={17} /><input type="email" name="email" autoComplete="email" placeholder="vous@exemple.tn" required /></div></label>
          <label className="access-field"><span>Mot de passe</span><div><LockKeyhole size={17} /><input type={passwordVisible ? "text" : "password"} name="password" autoComplete={formMode === "login" ? "current-password" : "new-password"} placeholder="••••••••" minLength={8} required /><button className="password-visibility" type="button" aria-label={passwordVisible ? "Masquer le mot de passe" : "Afficher le mot de passe"} onClick={() => setPasswordVisible(!passwordVisible)}>{passwordVisible ? <EyeOff size={16} /> : <Eye size={16} />}</button></div></label>
          {formMode === "login" && <button className="forgot-password" type="button" onClick={() => setMessage("La récupération de compte sera disponible avec l'authentification sécurisée.")}>Mot de passe oublié ?</button>}
          <button className="button button-dark access-submit" type="submit">{formMode === "login" ? "Se connecter" : "Créer mon compte"} <ArrowRight size={16} /></button>
          {message && <p className="access-message" role="status">{message}</p>}
        </form>
        <p className="access-disclaimer"><BadgeCheck size={14} /> Formulaire de démonstration : aucune donnée de compte n'est conservée.</p>
      </section>
    </section>
  );
}

function HomePage({
  search,
  setSearch,
  showCatalog,
  openProduct,
  favoriteIds,
  toggleFavorite,
}: {
  search: string;
  setSearch: (value: string) => void;
  showCatalog: (category?: Category) => void;
  openProduct: (product: Product) => void;
  favoriteIds: number[];
  toggleFavorite: (productId: number) => void;
}) {
  const suggestions = search.trim()
    ? products.filter((product) => `${product.name} ${product.category}`.toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr"))).slice(0, 4)
    : [];

  return (
    <>
      <section className="hero" id="home">
        <div className="hero-content">
          <div className="hero-kicker"><span className="kicker-line" /> LE MARCHÉ, À PORTÉE DE MAIN</div>
          <h1>Le meilleur du marché,<br /><em>directement chez vous.</em></h1>
          <p>Fruits, légumes, viandes, poissons et produits du quotidien : retrouvez l'idée d'un marché complet au même endroit.</p>
          <form className="market-search hero-search" onSubmit={(event) => { event.preventDefault(); showCatalog(); }}>
            <Search size={19} />
            <label className="visually-hidden" htmlFor="market-search">Rechercher des produits</label>
            <input id="market-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Que recherchez-vous aujourd'hui ?" />
            <button type="submit" aria-label="Lancer la recherche"><ArrowRight size={17} /></button>
            {suggestions.length > 0 && <div className="search-suggestions">{suggestions.map((product) => <button type="button" key={product.id} onClick={() => openProduct(product)}><img src={product.image} alt="" /><span>{product.name}<small>{product.category}</small></span><ArrowUpRight size={14} /></button>)}</div>}
          </form>
          <div className="hero-actions"><button className="button button-dark" onClick={() => showCatalog()}>Découvrir les produits <ArrowRight size={16} /></button><a href="#categories" className="hero-secondary">Explorer les catégories <ChevronDown size={14} /></a></div>
          <div className="hero-note"><MapPin size={14} /> Zone de lancement envisagée : Grand Tunis</div>
        </div>
        <div className="hero-art">
          <div className="hero-image" />
          <div className="hero-art-overlay" />
          <div className="hero-image-tag"><span>TOUS VOS PRODUITS</span><i /><small>UN SEUL MARCHÉ</small></div>
        </div>
      </section>

      <section className="categories-section section-pad" id="categories">
        <div className="section-heading">
          <div><span className="eyebrow">La diversité du marché, au même endroit</span><h2>Faites votre <em>marché.</em></h2></div>
          <button className="text-link" onClick={() => showCatalog()}>Toutes les catégories <ArrowRight size={16} /></button>
        </div>
        <div className="category-grid">
          {categories.map((category, index) => (
            <button className={`category-card category-card-${index + 1}`} key={category.name} onClick={() => showCatalog(category.name)}>
              <img src={category.image} alt="" loading="lazy" />
              <span className="category-shade" />
              <span className="category-copy"><strong>{category.name}</strong><small>{category.count}</small></span>
              <span className="category-arrow"><ArrowUpRight size={17} /></span>
            </button>
          ))}
        </div>
        <p className="catalog-disclaimer"><span /> Catégories et visuels de démonstration. La disponibilité sera affichée après connexion au catalogue réel.</p>
      </section>

      <section className="featured-section section-pad" id="catalogue">
        <div className="section-heading featured-heading">
          <div><span className="eyebrow">Une sélection multi-catégories</span><h2>À découvrir au <em>marché.</em></h2></div>
          <button className="text-link" onClick={() => showCatalog()}>Tout le catalogue <ArrowRight size={16} /></button>
        </div>
        <div className="product-grid">
          {products.slice(0, 8).map((product) => (
            <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite={favoriteIds.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} />
          ))}
        </div>
        <p className="catalog-disclaimer"><span /> Fiches visuelles de démonstration. Prix, origine, stock et achat ne sont pas encore disponibles.</p>
      </section>

      <section className="how-section section-pad" id="engagements">
        <div className="section-heading"><div><span className="eyebrow">Simple et pratique</span><h2>Votre marché en <em>4 étapes.</em></h2></div></div>
        <div className="how-steps">
          <div className="how-step"><span className="step-number">01</span><div className="step-icon"><Search size={18} /></div><h3>Explorez</h3><p>Parcourez les catégories et trouvez vos produits.</p></div>
          <div className="how-step"><span className="step-number">02</span><div className="step-icon"><ShoppingBasket size={18} /></div><h3>Composez</h3><p>Ajoutez vos choix à votre panier, dès l'ouverture des ventes.</p></div>
          <div className="how-step"><span className="step-number">03</span><div className="step-icon"><Truck size={18} /></div><h3>Choisissez</h3><p>Livraison ou retrait selon les services disponibles dans votre zone.</p></div>
          <div className="how-step"><span className="step-number">04</span><div className="step-icon"><PackageCheck size={18} /></div><h3>Recevez</h3><p>Suivez votre commande lorsque le service sera opérationnel.</p></div>
        </div>
      </section>

      <section className="marketplace-panels section-pad" id="producteurs">
        <article className="marketplace-panel producer-panel"><span className="eyebrow">Producteurs & fournisseurs</span><h2>Les savoir-faire d'ici,<br /><em>au cœur du marché.</em></h2><p>MARCHÉO prévoit de réunir producteurs, artisans et fournisseurs sur une même plateforme. Les partenaires seront présentés après validation.</p><a href="#newsletter" className="button button-light">Devenir partenaire <ArrowRight size={16} /></a></article>
        <article className="marketplace-panel pro-panel" id="professionnels"><span className="eyebrow eyebrow-light">Restaurants · Hôtels · Cafés</span><h2>Votre marché,<br /><em>aussi pour les pros.</em></h2><p>Simplifiez vos approvisionnements avec une offre multi-fournisseurs pensée pour les professionnels.</p><a href="#newsletter" className="button button-light">Découvrir l'offre professionnelle <ArrowRight size={16} /></a></article>
      </section>
    </>
  );
}

function CatalogPage({
  activeCategory,
  setActiveCategory,
  search,
  setSearch,
  filteredProducts,
  openProduct,
  goHome,
  sortOrder,
  setSortOrder,
  favoriteIds,
  toggleFavorite,
}: {
  activeCategory: Category;
  setActiveCategory: (category: Category) => void;
  search: string;
  setSearch: (value: string) => void;
  filteredProducts: Product[];
  openProduct: (product: Product) => void;
  goHome: () => void;
  sortOrder: "relevance" | "name" | "price";
  setSortOrder: (sort: "relevance" | "name" | "price") => void;
  favoriteIds: number[];
  toggleFavorite: (productId: number) => void;
}) {
  const hasConfirmedPrices = products.some((product) => product.price !== null);

  return (
    <section className="catalog-page">
      <div className="catalog-topline"><button className="back-link" onClick={goHome}><ArrowLeft size={15} /> Accueil</button><span>LE MARCHÉ MARCHÉO <i /> GRAND TUNIS</span></div>
      <div className="catalog-title"><div><span className="eyebrow">Catalogue multi-catégories</span><h1>Tous les <em>produits.</em></h1></div><p>Parcourez les catégories et les fiches de démonstration. Les prix et stocks réels ne sont pas encore connectés.</p></div>
      <div className="catalog-toolbar">
        <div className="catalog-search"><Search size={17} /><label className="visually-hidden" htmlFor="catalog-search">Rechercher dans les produits</label><input id="catalog-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Rechercher un produit..." /><button onClick={() => setSearch("")} aria-label="Effacer la recherche">{search && <X size={16} />}</button></div>
        <label className="sort-control"><SlidersHorizontal size={15} /><span className="visually-hidden">Trier les produits</span><select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as "relevance" | "name" | "price")}><option value="relevance">Pertinence</option><option value="name">Nom</option><option value="price" disabled={!hasConfirmedPrices}>Prix — à venir</option></select></label>
      </div>
      <div className="catalog-body">
        <aside className="category-sidebar" aria-label="Filtrer par catégorie">
          <button className={activeCategory === "Tout" ? "sidebar-category selected" : "sidebar-category"} onClick={() => setActiveCategory("Tout")}>Tout le marché <span>{products.length}</span></button>
          {categories.map((category) => <button key={category.name} className={activeCategory === category.name ? "sidebar-category selected" : "sidebar-category"} onClick={() => setActiveCategory(category.name)}>{category.name}<ChevronDown size={13} /></button>)}
          <div className="sidebar-note"><ShieldCheck size={16} /><span>Le filtre de disponibilité sera proposé quand les stocks réels seront connectés.</span></div>
        </aside>
        <div className="catalog-results">
          <div className="results-topline"><span>{filteredProducts.length} {filteredProducts.length === 1 ? "fiche" : "fiches"} <i /> {activeCategory}</span><button className="sort-button" onClick={() => { setActiveCategory("Tout"); setSearch(""); setSortOrder("relevance"); }}>Effacer les filtres <X size={13} /></button></div>
          {filteredProducts.length > 0 ? (
            <div className="product-grid catalog-product-grid">
              {filteredProducts.map((product) => <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite={favoriteIds.includes(product.id)} onFavorite={() => toggleFavorite(product.id)} />)}
            </div>
          ) : (
            <div className="empty-results"><Search size={24} /><h2>Aucun produit trouvé.</h2><p>Essayez un autre mot-clé ou explorez l'ensemble du marché.</p><button className="button button-dark" onClick={() => { setSearch(""); setActiveCategory("Tout"); }}>Voir tout le marché <ArrowRight size={16} /></button></div>
          )}
          <p className="catalog-disclaimer"><span /> Fiches visuelles de démonstration uniquement : aucun stock, prix, origine ou fournisseur confirmé.</p>
        </div>
      </div>
    </section>
  );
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
  return (
    <article className="product-card">
      <button className="product-image-button" onClick={onClick} aria-label={`Voir ${product.name}`}>
        <img src={product.image} alt={product.name} loading="lazy" />
        <span className="product-badge">{product.category}</span>
        <span className="product-quick-view">Voir le produit <ArrowUpRight size={14} /></span>
      </button>
      <div className="product-card-meta"><span>Fiche de démonstration</span>{onFavorite && <button className={isFavorite ? "favorite-button is-favorite" : "favorite-button"} aria-label={isFavorite ? `Retirer ${product.name} des favoris` : `Ajouter ${product.name} aux favoris`} aria-pressed={isFavorite} onClick={onFavorite}><Heart size={17} fill={isFavorite ? "currentColor" : "none"} /></button>}</div>
      <button className="product-name" onClick={onClick}>{product.name}</button>
      <div className="product-card-bottom"><span className="product-price">{formatPrice(product.price)} {product.price !== null && <small>DT</small>}</span><span className="product-unit">{product.unit ?? "Format à confirmer"}</span></div>
      <p className="product-availability"><span /> Stock non connecté</p>
      <button className="product-add-button" disabled title="La vente sera activée avec les prix et les stocks vérifiés.">Vente non disponible</button>
    </article>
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
  showCatalog: (category?: Category) => void;
  favoriteIds: number[];
  toggleFavorite: (productId: number) => void;
}) {
  return (
    <section className="product-page">
      <div className="product-page-topline">
        <button className="back-link" onClick={() => showCatalog(product.category)}><ArrowLeft size={15} /> Retour aux produits</button>
        <span>MARCHÉO <i /> FICHE PRODUIT</span>
      </div>
      <div className="product-detail-layout">
        <div className="product-detail-image">
          <img src={product.image} alt={product.name} />
          <span className="detail-image-label">SÉLECTION MARCHÉO · VISUEL ILLUSTRATIF</span>
          <span className="detail-image-index">0{product.id}</span>
        </div>
        <div className="product-detail-copy">
          <span className="eyebrow">{product.category}</span>
          <h1>{product.name}</h1>
          <div className="detail-price">{formatPrice(product.price)} {product.price !== null && <small>DT</small>}<span>{product.unit ?? "Format à confirmer"}</span></div>
          <p className="detail-description">{product.note}</p>
          <div className="detail-origin-box"><MapPin size={17} /><div><span>ORIGINE</span><strong>{product.origin ?? "À confirmer par le fournisseur"}</strong></div></div>
          <div className="detail-status-box"><Clock3 size={17} /><div><strong>Stock non connecté</strong><span>La disponibilité réelle ne peut pas encore être vérifiée.</span></div></div>
          <div className="product-detail-actions"><button className="button button-dark product-unavailable" disabled><ShoppingBasket size={16} /> Vente non disponible</button><button className={favoriteIds.includes(product.id) ? "detail-favorite is-favorite" : "detail-favorite"} aria-label={favoriteIds.includes(product.id) ? "Retirer des favoris" : "Ajouter aux favoris"} aria-pressed={favoriteIds.includes(product.id)} onClick={() => toggleFavorite(product.id)}><Heart size={18} fill={favoriteIds.includes(product.id) ? "currentColor" : "none"} /></button></div>
          <span className="product-page-note"><ShieldCheck size={14} /> Fiche de démonstration — aucun fournisseur ni stock n'est associé.</span>
        </div>
      </div>
      <div className="product-information">
        <article><span>01 / PROVENANCE</span><h2>Origine vérifiée</h2><p>L'origine sera affichée lorsqu'elle sera fournie et validée.</p></article>
        <article><span>02 / QUALITÉ</span><h2>Informations confirmées</h2><p>Les informations de conservation et de fraîcheur ne sont pas encore disponibles.</p></article>
        <article><span>03 / FORMAT</span><h2>Prix et unité</h2><p>Ils apparaîtront lorsque l'offre commerciale sera connectée.</p></article>
      </div>
      {relatedProducts.length > 0 && (
        <section className="related-products">
          <div className="section-heading featured-heading"><div><span className="eyebrow">Dans la même famille</span><h2>À découvrir <em>aussi.</em></h2></div></div>
          <div className="product-grid">
            {relatedProducts.map((relatedProduct) => <ProductCard key={relatedProduct.id} product={relatedProduct} onClick={() => openProduct(relatedProduct)} isFavorite={favoriteIds.includes(relatedProduct.id)} onFavorite={() => toggleFavorite(relatedProduct.id)} />)}
          </div>
        </section>
      )}
      <p className="catalog-disclaimer"><span /> Fiche de démonstration : aucune offre de vente n'est active.</p>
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
  toggleFavorite: (productId: number) => void;
  showCatalog: (category?: Category) => void;
}) {
  return (
    <section className="utility-page">
      <div className="catalog-topline"><span>VOTRE SÉLECTION</span><span>MARCHÉO <i /> FAVORIS</span></div>
      <div className="catalog-title"><div><span className="eyebrow">À retrouver facilement</span><h1>Mes <em>favoris.</em></h1></div><p>Vos favoris sont conservés dans cette session. Aucun compte n'est requis.</p></div>
      {favorites.length ? (
        <div className="product-grid utility-product-grid">
          {favorites.map((product) => <ProductCard key={product.id} product={product} onClick={() => openProduct(product)} isFavorite onFavorite={() => toggleFavorite(product.id)} />)}
        </div>
      ) : (
        <div className="empty-results"><Heart size={25} /><h2>Votre sélection est vide.</h2><p>Ajoutez des produits aux favoris pour les retrouver ici.</p><button className="button button-dark" onClick={() => showCatalog()}>Parcourir les produits <ArrowRight size={16} /></button></div>
      )}
    </section>
  );
}

function CartPage({ showCatalog }: { showCatalog: (category?: Category) => void }) {
  return (
    <section className="utility-page">
      <div className="catalog-topline"><span>VOTRE COMMANDE</span><span>MARCHÉO <i /> PANIER</span></div>
      <div className="catalog-title"><div><span className="eyebrow">Votre sélection</span><h1>Mon <em>panier.</em></h1></div><p>Les ventes en ligne ne sont pas encore ouvertes. Aucun article ne peut être commandé pour le moment.</p></div>
      <div className="empty-results cart-empty"><ShoppingCart size={26} /><h2>Votre panier est vide.</h2><p>Les produits de cette maquette ne sont pas disponibles à l'achat : prix et stocks réels ne sont pas connectés.</p><button className="button button-dark" onClick={() => showCatalog()}>Continuer à explorer <ArrowRight size={16} /></button></div>
    </section>
  );
}

function Footer({ showCatalog, goHome }: { showCatalog: (category?: Category) => void; goHome: () => void }) {
  const goToSection = (id: string) => {
    goHome();
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 0);
  };

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand-column"><Logo inverse onClick={goHome} /><p>Tous vos produits.<br />Un seul marché.</p><span className="footer-location"><MapPin size={14} /> Un projet pour le Grand Tunis</span></div>
        <div className="footer-column"><span className="footer-heading">Explorer</span><button onClick={() => showCatalog()}>Tout le marché</button><button onClick={() => showCatalog("Fruits & légumes")}>Fruits & légumes</button><button onClick={() => showCatalog("Artisanat local")}>Produits locaux</button><button onClick={() => showCatalog("Épicerie")}>Épicerie</button></div>
        <div className="footer-column"><span className="footer-heading">MARCHÉO</span><button onClick={() => goToSection("engagements")}>Comment ça marche</button><button onClick={() => goToSection("producteurs")}>Producteurs</button><button onClick={() => goToSection("professionnels")}>Espace professionnel</button><button onClick={() => goToSection("newsletter")}>Suivre le lancement</button></div>
        <div className="footer-contact"><span className="footer-heading">Informations</span><p>Projet en préparation pour le Grand Tunis. Les ventes, la livraison et le support ne sont pas encore activés.</p><button className="footer-email" onClick={() => showCatalog()}>Découvrir le catalogue <ArrowUpRight size={15} /></button></div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} MARCHÉO — Concept de marketplace alimentaire.</span><span>Une identité pensée pour le marché d'aujourd'hui.</span><a href="#home">Retour en haut <ArrowUpRight size={13} /></a></div>
    </footer>
  );
}

export default App;
