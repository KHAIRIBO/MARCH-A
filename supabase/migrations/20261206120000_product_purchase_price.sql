-- Adds an internal purchase-price field for admin product management.
-- This column is never selected by the public catalogue routes (server/src/routes/catalog.ts)
-- and must stay that way: it exposes MARCHÉO's cost basis, not a customer-facing price.
alter table "Product" add column if not exists "purchasePriceTnd" numeric(12,3) null;
