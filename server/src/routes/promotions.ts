import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";
import { HttpError } from "../http.js";
import { requireAdmin, requireUser } from "../middleware/auth.js";
import {
  getPromotionStatus,
  isPromotionInWindow,
  loadPromotions,
} from "../promotion-pricing.js";
import { mapProduct } from "./catalog.js";

const publicRouter = Router();
const adminRouter = Router();

const promotionInputSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(10000).default(""),
  bannerImageUrl: z.string().url().max(2048).nullable().default(null),
  discountType: z.enum(["percentage", "fixed"]),
  discountValue: z.coerce.number().finite().min(0.001).max(10000000),
  startAt: z.string().datetime({ offset: true }),
  endAt: z.string().datetime({ offset: true }).nullable().default(null),
  isActive: z.boolean().default(false),
  isFeatured: z.boolean().default(false),
  displayPosition: z.enum(["homepage", "catalog", "both"]).default("homepage"),
  productIds: z.array(z.string().min(1).max(100)).max(500).default([]),
  categoryIds: z.array(z.string().min(1).max(100)).max(200).default([]),
}).superRefine((promotion, context) => {
  if (promotion.discountType === "percentage" && promotion.discountValue >= 100) {
    context.addIssue({ code: "custom", path: ["discountValue"], message: "Percentage discounts must be below 100%." });
  }
  if (promotion.endAt && Date.parse(promotion.endAt) <= Date.parse(promotion.startAt)) {
    context.addIssue({ code: "custom", path: ["endAt"], message: "The end date must be after the start date." });
  }
  if (promotion.productIds.length + promotion.categoryIds.length === 0) {
    context.addIssue({ code: "custom", path: ["productIds"], message: "Select at least one product or category." });
  }
});

function normalizeTargets(input: z.infer<typeof promotionInputSchema>) {
  return {
    ...input,
    productIds: [...new Set(input.productIds)],
    categoryIds: [...new Set(input.categoryIds)],
  };
}

function throwPromotionSaveError(error: { code?: string; message?: string }): never {
  const message = error.message ?? "";
  if (message.includes("PROMOTION_CONFLICT")) {
    throw new HttpError(409, "PROMOTION_CONFLICT", "This campaign overlaps another active promotion for at least one product.");
  }
  if (message.includes("PROMOTION_DISCOUNT_TOO_HIGH")) {
    throw new HttpError(400, "PROMOTION_DISCOUNT_TOO_HIGH", "The discount must leave every selected product with a positive price.");
  }
  if (message.includes("PROMOTION_TARGET_NOT_FOUND")) {
    throw new HttpError(400, "PROMOTION_TARGET_NOT_FOUND", "One or more selected products or categories no longer exist.");
  }
  if (message.includes("PROMOTION_NOT_FOUND")) {
    throw new HttpError(404, "PROMOTION_NOT_FOUND", "This promotion no longer exists.");
  }
  if (message.includes("INVALID_PROMOTION")) {
    throw new HttpError(400, "INVALID_PROMOTION", "The promotion details are invalid.");
  }
  throw new Error(`Could not save promotion (${error.code ?? "unknown"}): ${message}`);
}

async function savePromotion(
  input: z.infer<typeof promotionInputSchema>,
  id: string | null,
) {
  const promotion = normalizeTargets(input);
  const { data, error } = await supabase.rpc("save_promotion", {
    p_id: id,
    p_title: promotion.title,
    p_description: promotion.description,
    p_banner_image_url: promotion.bannerImageUrl,
    p_discount_type: promotion.discountType,
    p_discount_value: promotion.discountValue,
    p_start_at: promotion.startAt,
    p_end_at: promotion.endAt,
    p_is_active: promotion.isActive,
    p_is_featured: promotion.isFeatured,
    p_display_position: promotion.displayPosition,
    p_product_ids: promotion.productIds,
    p_category_ids: promotion.categoryIds,
  });
  if (error) throwPromotionSaveError(error);
  const saved = data as Record<string, unknown> | null;
  if (!saved || typeof saved.id !== "string") {
    throw new Error("Could not save promotion: the database returned no promotion.");
  }
  return {
    ...saved,
    productIds: promotion.productIds,
    categoryIds: promotion.categoryIds,
    status: getPromotionStatus({
      isActive: promotion.isActive,
      startAt: promotion.startAt,
      endAt: promotion.endAt,
    }),
  };
}

publicRouter.get("/", async (_request, response) => {
  const at = new Date();
  const promotions = await loadPromotions(true);
  const activePromotions = promotions.filter((promotion) => isPromotionInWindow(promotion, at));
  if (!activePromotions.length) {
    response.json({ promotions: [] });
    return;
  }

  const { data, error } = await supabase.from("Product")
    .select("*, category:Category(id,name,slug), supplier:Supplier(id,name,status), inventory:Inventory(quantity,reservedQty), images:ProductImage(id,url,altText,sortOrder)")
    .eq("status", "published");
  if (error) throw new Error(`Could not load promotional products: ${error.message}`);

  const products = (data ?? []).filter((product) =>
    product.source === "marcha_direct" || product.supplier?.status === "approved",
  );
  const result = activePromotions.map((promotion) => {
    const campaignProducts = products
      .filter((product) =>
        promotion.productIds.includes(product.id) || promotion.categoryIds.includes(product.categoryId),
      )
      .map((product) => mapProduct(product, [promotion]));
    return {
      ...promotion,
      status: "active",
      products: campaignProducts,
    };
  });
  response.json({ promotions: result });
});

adminRouter.use(requireUser, requireAdmin);

adminRouter.get("/", async (_request, response) => {
  const promotions = await loadPromotions();
  response.json({
    promotions: promotions.map((promotion) => ({
      ...promotion,
      status: getPromotionStatus(promotion),
    })),
  });
});

adminRouter.post("/", async (request, response) => {
  const input = promotionInputSchema.parse(request.body);
  const promotion = await savePromotion(input, null);
  response.status(201).json({ promotion });
});

adminRouter.patch("/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const input = promotionInputSchema.parse(request.body);
  const promotion = await savePromotion(input, id);
  response.json({ promotion });
});

adminRouter.delete("/:id", async (request, response) => {
  const id = z.string().min(1).max(100).parse(request.params.id);
  const { data, error } = await supabase.from("Promotion")
    .delete().eq("id", id).select("id").maybeSingle();
  if (error) throw new Error(`Could not delete promotion: ${error.message}`);
  if (!data) throw new HttpError(404, "PROMOTION_NOT_FOUND", "This promotion does not exist.");
  response.status(204).end();
});

export { adminRouter as adminPromotionsRouter, publicRouter as publicPromotionsRouter };
