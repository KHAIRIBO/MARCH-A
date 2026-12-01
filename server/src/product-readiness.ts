export type ProductPublicationReadiness = {
  hasImage: boolean;
  categoryVisible: boolean;
  priceTnd: number;
  stockVerified: boolean;
  quantity: number;
  reservedQty: number;
  source: "marcha_direct" | "marketplace";
  supplierApproved: boolean;
};

export function isProductReadyForPublication(product: ProductPublicationReadiness): boolean {
  return product.hasImage &&
    product.categoryVisible &&
    Number.isFinite(product.priceTnd) &&
    product.priceTnd > 0 &&
    product.stockVerified &&
    product.quantity - product.reservedQty > 0 &&
    (product.source !== "marketplace" || product.supplierApproved);
}
