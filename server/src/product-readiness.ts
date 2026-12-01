export type ProductPublicationReadiness = {
  hasImage: boolean;
  imageVerified: boolean;
  categoryVisible: boolean;
  categoryVerified: boolean;
  priceTnd: number;
  priceVerified: boolean;
  source: "marcha_direct" | "marketplace";
  supplierApproved: boolean;
};

export function getVerifiedAvailableQuantity(quantity: number, reservedQuantity: number, stockVerified: boolean): number {
  if (!stockVerified || !Number.isFinite(quantity) || !Number.isFinite(reservedQuantity)) return 0;
  return Math.max(0, quantity - reservedQuantity);
}

export function isProductReadyForPublication(product: ProductPublicationReadiness): boolean {
  return product.hasImage &&
    product.imageVerified &&
    product.categoryVisible &&
    product.categoryVerified &&
    Number.isFinite(product.priceTnd) &&
    product.priceTnd > 0 &&
    product.priceVerified &&
    (product.source !== "marketplace" || product.supplierApproved);
}
