import type { Category, Product, PromotionCampaign } from "./data";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  if (response.status === 204) return undefined as T;
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const body = payload as { message?: unknown; error?: unknown } | null;
    throw new ApiError(
      typeof body?.message === "string" ? body.message : "The request could not be completed.",
      response.status,
      typeof body?.error === "string" ? body.error : "REQUEST_FAILED",
    );
  }
  return payload as T;
}

export type ApiProduct = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  description: string;
  category: { id: string; name: string; slug: string };
  priceTnd: number;
  regularPriceTnd?: number;
  discountTnd?: number;
  promotion?: Product["promotion"];
  unit: Product["unit"];
  minOrderQty: number;
  origin: string | null;
  packageSize: string | null;
  source: Product["source"];
  supplier: Product["supplier"];
  isFeatured: boolean;
  availableQuantity: number;
  lowStockAt: number;
  createdAt: string;
  availability: Product["availability"];
  images: Product["images"];
};

export function mapProduct(product: ApiProduct): Product {
  return {
    ...product,
    category: product.category.name,
    categoryId: product.category.id,
    price: product.priceTnd,
    regularPrice: product.regularPriceTnd ?? product.priceTnd,
    discount: product.discountTnd ?? 0,
    promotion: product.promotion ?? null,
    image: product.images[0]?.url ?? "",
    note: product.description,
  };
}

export async function fetchCategories(signal?: AbortSignal): Promise<Category[]> {
  const result = await apiRequest<{
    categories: {
      id: string;
      name: string;
      slug: string;
      imageUrl: string | null;
      productCount: number;
    }[];
  }>("/api/categories", { signal });
  return result.categories.map(({ imageUrl, productCount, ...category }) => ({
    ...category,
    image: imageUrl,
    count: String(productCount),
    productCount,
  }));
}

export async function fetchProducts(options: {
  search?: string;
  categorySlug?: string;
  sort?: "featured" | "newest" | "name" | "price";
  minPrice?: number;
  maxPrice?: number;
  promotionsOnly?: boolean;
  page?: number;
  pageSize?: number;
  signal?: AbortSignal;
} = {}) {
  const params = new URLSearchParams();
  if (options.search?.trim()) params.set("search", options.search.trim());
  if (options.categorySlug) params.set("categorySlug", options.categorySlug);
  if (options.sort) params.set("sort", options.sort);
  if (options.minPrice !== undefined) params.set("minPrice", String(options.minPrice));
  if (options.maxPrice !== undefined) params.set("maxPrice", String(options.maxPrice));
  if (options.promotionsOnly) params.set("promotionsOnly", "true");
  if (options.page) params.set("page", String(options.page));
  if (options.pageSize) params.set("pageSize", String(options.pageSize));
  const query = params.size ? `?${params}` : "";
  const result = await apiRequest<{
    products: ApiProduct[];
    pagination: { page: number; pageSize: number; total: number; pages: number };
  }>(`/api/products${query}`, { signal: options.signal });
  return { ...result, products: result.products.map(mapProduct) };
}

export async function fetchPromotions(signal?: AbortSignal): Promise<PromotionCampaign[]> {
  const result = await apiRequest<{ promotions: (Omit<PromotionCampaign, "products"> & { products: ApiProduct[] })[] }>(
    "/api/promotions",
    { signal },
  );
  return result.promotions.map((promotion) => ({
    ...promotion,
    products: promotion.products.map(mapProduct),
  }));
}
