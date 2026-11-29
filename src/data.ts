export type Category =
  | "Tout"
  | "Fruits & légumes"
  | "Viandes & volailles"
  | "Poissons & fruits de mer"
  | "Produits laitiers"
  | "Épicerie"
  | "Artisanat local"
  | "Boissons"
  | "Surgelés"
  | "Autres produits";

export type Product = {
  id: number;
  name: string;
  category: Exclude<Category, "Tout">;
  unit: string | null;
  price: number | null;
  image: string;
  origin: string | null;
  note: string;
};

const image = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=85`;

export const categories: {
  name: Exclude<Category, "Tout">;
  count: string;
  image: string;
}[] = [
  { name: "Fruits & légumes", count: "Le marché de saison", image: image("photo-1542838132-92c53300491e") },
  { name: "Viandes & volailles", count: "Sélection à venir", image: image("photo-1607623814075-e51df1bdc82f") },
  { name: "Poissons & fruits de mer", count: "Sélection à venir", image: image("photo-1510130387422-82bed34b37e9") },
  { name: "Produits laitiers", count: "Fromages & crémerie", image: image("photo-1486297678162-eb2a19b0a32d") },
  { name: "Épicerie", count: "Les indispensables", image: image("photo-1606787366850-de6330128bfc") },
  { name: "Artisanat local", count: "Le savoir-faire d'ici", image: image("photo-1485963631004-f2f00b1d6606") },
  { name: "Boissons", count: "À découvrir bientôt", image: image("photo-1544145945-f90425340c7e") },
  { name: "Surgelés", count: "À découvrir bientôt", image: image("photo-1579113800032-c38bd7635818") },
  { name: "Autres produits", count: "Catégories à venir", image: image("photo-1490645935967-10de6ba17061") },
];

export const products: Product[] = [
  {
    id: 1,
    name: "Tomates de plein champ",
    category: "Fruits & légumes",
    unit: null,
    price: null,
    image: image("photo-1542838132-92c53300491e"),
    origin: null,
    note: "Visuel et intitulé de démonstration. La fiche définitive dépendra des produits réellement référencés.",
  },
  {
    id: 2,
    name: "Oranges maltaises",
    category: "Fruits & légumes",
    unit: null,
    price: null,
    image: image("photo-1547514701-42782101795e"),
    origin: null,
    note: "Visuel et intitulé de démonstration. La fiche définitive dépendra des produits réellement référencés.",
  },
  {
    id: 3,
    name: "Huile d'olive vierge",
    category: "Artisanat local",
    unit: null,
    price: null,
    image: image("photo-1474979266404-7eaacbcd87c5"),
    origin: null,
    note: "Visuel et intitulé de démonstration. Aucun producteur n'est associé dans cette maquette.",
  },
  {
    id: 4,
    name: "Fromage affiné",
    category: "Produits laitiers",
    unit: null,
    price: null,
    image: image("photo-1452195100486-9cc805987862"),
    origin: null,
    note: "Visuel et intitulé de démonstration. Aucun producteur n'est associé dans cette maquette.",
  },
  {
    id: 5,
    name: "Herbes fraîches",
    category: "Fruits & légumes",
    unit: null,
    price: null,
    image: image("photo-1535189487909-a262ad10c165"),
    origin: null,
    note: "Visuel et intitulé de démonstration. La fiche définitive dépendra des produits réellement référencés.",
  },
  {
    id: 6,
    name: "Piments séchés",
    category: "Artisanat local",
    unit: null,
    price: null,
    image: image("photo-1588252303782-cb80119abd6d"),
    origin: null,
    note: "Visuel et intitulé de démonstration. Aucun producteur n'est associé dans cette maquette.",
  },
  {
    id: 7,
    name: "Sélection poisson",
    category: "Poissons & fruits de mer",
    unit: null,
    price: null,
    image: image("photo-1510130387422-82bed34b37e9"),
    origin: null,
    note: "Visuel de démonstration. Produit, origine et disponibilité à confirmer.",
  },
  {
    id: 8,
    name: "Sélection viande",
    category: "Viandes & volailles",
    unit: null,
    price: null,
    image: image("photo-1607623814075-e51df1bdc82f"),
    origin: null,
    note: "Visuel de démonstration. Produit, origine et disponibilité à confirmer.",
  },
  {
    id: 9,
    name: "Sélection d'épicerie",
    category: "Épicerie",
    unit: null,
    price: null,
    image: image("photo-1606787366850-de6330128bfc"),
    origin: null,
    note: "Visuel de démonstration. Produit, origine et disponibilité à confirmer.",
  },
];

export const formatPrice = (price: number | null) =>
  price === null
    ? "Prix à confirmer"
    : new Intl.NumberFormat("fr-TN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(price);
