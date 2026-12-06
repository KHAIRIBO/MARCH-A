alter table "Inventory" drop constraint if exists "Inventory_productId_key";
drop index if exists "Inventory_productId_key";
alter table "Inventory" add constraint "Inventory_productId_key" unique ("productId");
notify pgrst, 'reload schema';