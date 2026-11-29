export type Category = {
  id: string;
  name: string;
  slug: string;
  count: string;
  image: string | null;
  productCount: number;
};

export type Product = {
  id: string;
  name: string;
  slug: string;
  description: string;
  category: string;
  categoryId: string;
  price: number;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  image: string;
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
  origin: string;
  source: "marcha_direct" | "marketplace";
  supplier: { id: string; name: string; status: string } | null;
  availableQuantity: number;
  availability: "in_stock" | "out_of_stock";
  note: string;
};

export function formatPrice(price: number) {
  return new Intl.NumberFormat("fr-TN", {
    style: "currency",
    currency: "TND",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(price);
}
