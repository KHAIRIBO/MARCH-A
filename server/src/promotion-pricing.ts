import { supabase } from "./database.js";

export type DiscountType = "percentage" | "fixed";
export type DisplayPosition = "homepage" | "catalog" | "both";

export type PromotionRecord = {
  id: string;
  title: string;
  description: string;
  bannerImageUrl: string | null;
  discountType: DiscountType;
  discountValue: number;
  startAt: string;
  endAt: string | null;
  isActive: boolean;
  isFeatured: boolean;
  displayPosition: DisplayPosition;
  createdAt: string;
  updatedAt: string;
  productIds: string[];
  categoryIds: string[];
};

export type PromotionBadge = Pick<
  PromotionRecord,
  "id" | "title" | "discountType" | "discountValue" | "endAt" | "isFeatured"
>;

export type ProductPrice = {
  regularPriceTnd: number;
  priceTnd: number;
  discountTnd: number;
  promotion: PromotionBadge | null;
};

type PromotionCandidate = Pick<
  PromotionRecord,
  | "id"
  | "title"
  | "discountType"
  | "discountValue"
  | "startAt"
  | "endAt"
  | "isActive"
  | "isFeatured"
  | "createdAt"
  | "productIds"
  | "categoryIds"
>;

export function isPromotionInWindow(
  promotion: Pick<PromotionRecord, "isActive" | "startAt" | "endAt">,
  at = new Date(),
): boolean {
  const timestamp = at.getTime();
  const start = Date.parse(promotion.startAt);
  const end = promotion.endAt === null ? Number.POSITIVE_INFINITY : Date.parse(promotion.endAt);
  return promotion.isActive && Number.isFinite(start) && timestamp >= start && timestamp < end;
}

export function priceWithPromotion(
  product: { id: string; categoryId: string; parentCategoryId?: string | null; priceTnd: number },
  promotions: readonly PromotionCandidate[],
  at = new Date(),
): ProductPrice {
  const regularPriceTnd = Number(product.priceTnd);
  const baseMillimes = Math.round(regularPriceTnd * 1000);
  if (!Number.isSafeInteger(baseMillimes) || baseMillimes <= 0) {
    throw new Error("Product price must be a positive TND amount.");
  }

  const eligible = promotions
    .filter((promotion) =>
      isPromotionInWindow(promotion, at) &&
      (
        promotion.productIds.includes(product.id) ||
        promotion.categoryIds.includes(product.categoryId) ||
        Boolean(product.parentCategoryId && promotion.categoryIds.includes(product.parentCategoryId))
      ),
    )
    .map((promotion) => {
      const value = Number(promotion.discountValue);
      const saleMillimes = promotion.discountType === "percentage"
        ? Math.floor((baseMillimes * (100000 - Math.round(value * 1000)) + 50000) / 100000)
        : baseMillimes - Math.round(value * 1000);
      const discountMillimes = baseMillimes - saleMillimes;
      return { promotion, discountMillimes, saleMillimes };
    })
    .filter((candidate) => candidate.discountMillimes > 0 && candidate.saleMillimes > 0)
    .sort((left, right) =>
      right.discountMillimes - left.discountMillimes ||
      Number(right.promotion.isFeatured) - Number(left.promotion.isFeatured) ||
      Date.parse(right.promotion.createdAt) - Date.parse(left.promotion.createdAt) ||
      left.promotion.id.localeCompare(right.promotion.id),
    );

  const best = eligible[0];
  if (!best) {
    return { regularPriceTnd, priceTnd: regularPriceTnd, discountTnd: 0, promotion: null };
  }
  const promotion: PromotionBadge = {
    id: best.promotion.id,
    title: best.promotion.title,
    discountType: best.promotion.discountType,
    discountValue: Number(best.promotion.discountValue),
    endAt: best.promotion.endAt,
    isFeatured: best.promotion.isFeatured,
  };
  return {
    regularPriceTnd,
    priceTnd: best.saleMillimes / 1000,
    discountTnd: best.discountMillimes / 1000,
    promotion,
  };
}

export async function loadPromotions(activeOnly = false): Promise<PromotionRecord[]> {
  let promotionQuery = supabase.from("Promotion").select("*").order("createdAt", { ascending: false });
  if (activeOnly) {
    const now = new Date().toISOString();
    promotionQuery = promotionQuery.eq("isActive", true).lte("startAt", now)
      .or(`endAt.is.null,endAt.gt.${now}`);
  }
  const { data, error } = await promotionQuery;
  if (error) throw new Error(`Could not load promotions: ${error.message}`);
  const promotions = data ?? [];
  if (!promotions.length) return [];

  const ids = promotions.map((promotion) => promotion.id as string);
  const [{ data: products, error: productError }, { data: categories, error: categoryError }] = await Promise.all([
    supabase.from("PromotionProduct").select("promotionId,productId").in("promotionId", ids),
    supabase.from("PromotionCategory").select("promotionId,categoryId").in("promotionId", ids),
  ]);
  if (productError) throw new Error(`Could not load promotion products: ${productError.message}`);
  if (categoryError) throw new Error(`Could not load promotion categories: ${categoryError.message}`);

  const productTargets = new Map<string, string[]>();
  const categoryTargets = new Map<string, string[]>();
  for (const target of products ?? []) {
    const values = productTargets.get(target.promotionId) ?? [];
    values.push(target.productId);
    productTargets.set(target.promotionId, values);
  }
  for (const target of categories ?? []) {
    const values = categoryTargets.get(target.promotionId) ?? [];
    values.push(target.categoryId);
    categoryTargets.set(target.promotionId, values);
  }

  return promotions.map((promotion) => ({
    ...(promotion as Omit<PromotionRecord, "productIds" | "categoryIds">),
    discountValue: Number(promotion.discountValue),
    productIds: productTargets.get(promotion.id) ?? [],
    categoryIds: categoryTargets.get(promotion.id) ?? [],
  }));
}

export function getPromotionStatus(
  promotion: Pick<PromotionRecord, "isActive" | "startAt" | "endAt">,
  at = new Date(),
): "inactive" | "scheduled" | "active" | "expired" {
  if (!promotion.isActive) return "inactive";
  const timestamp = at.getTime();
  if (timestamp < Date.parse(promotion.startAt)) return "scheduled";
  if (promotion.endAt && timestamp >= Date.parse(promotion.endAt)) return "expired";
  return "active";
}
