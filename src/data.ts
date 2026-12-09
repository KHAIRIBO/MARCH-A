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
  sku: string | null;
  description: string;
  category: string;
  categoryId: string;
  price: number;
  regularPrice: number;
  discount: number;
  promotion: PromotionBadge | null;
  unit: "kg" | "g" | "piece" | "litre" | "pack";
  minOrderQty: number;
  image: string;
  images: { id: string; url: string; altText: string | null; sortOrder: number }[];
  origin: string | null;
  packageSize: string | null;
  source: "marcha_direct" | "marketplace";
  supplier: { id: string; name: string; status: string } | null;
  availableQuantity: number;
  lowStockAt: number;
  createdAt: string;
  availability: "in_stock" | "low_stock" | "out_of_stock";
  note: string;
};

export type PromotionBadge = {
  id: string;
  title: string;
  discountType: "percentage" | "fixed";
  discountValue: number;
  endAt: string | null;
  isFeatured: boolean;
};

export type PromotionCampaign = PromotionBadge & {
  description: string;
  bannerImageUrl: string | null;
  startAt: string;
  isActive: boolean;
  displayPosition: "homepage" | "catalog" | "both";
  productIds: string[];
  categoryIds: string[];
  products: Product[];
  status: "inactive" | "scheduled" | "active" | "expired";
};

export function formatPrice(price: number) {
  return new Intl.NumberFormat("fr-TN", {
    style: "currency",
    currency: "TND",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(price);
}
