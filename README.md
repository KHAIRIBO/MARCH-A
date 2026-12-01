# MARCHÉO

MARCHÉO is a French-first food marketplace for Grand Tunis. The storefront uses React/Vite; the API is Node.js/Express and accesses Supabase through its Data API.

## Setup

Requirements: Node.js 20+ and npm.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env`. Set `SUPABASE_ANON_KEY` to the project's public anon/publishable key and `SUPABASE_SECRET_KEY` to a server-only key. Never put the secret key in frontend variables or source control.

3. Apply the SQL files in `supabase/migrations/` through the Supabase SQL Editor, in filename order. They add RLS policies, atomic checkout functions, the public `marcheo-assets` Storage bucket, Supabase Auth identity mapping, product promotions with server-calculated sale prices, and catalogue-verification metadata; they do not delete products, customers, or orders. The verification migration safely moves published products without an associated photo back to drafts.

4. Seed only missing roles and marketplace categories:

   ```powershell
   npm run db:seed
   ```

   No sample products, orders, users, or sales are created.
   To grant admin privileges, register an account first, set `ADMIN_EMAIL` to its email in `.env`, then rerun the seed. The seed promotes only that account and does not create or alter its password.
   Existing accounts keep their profiles and roles; after applying the identity migration, their first successful legacy-password login links them to Supabase Auth.

5. Import the requested Tunisian category groups and their CC0 category photos without changing product, customer, or order records:

   ```powershell
   npm run db:seed:categories -- --apply
   ```

   The command is idempotent and preserves existing category IDs. Without `--apply`, it prints a dry-run report. Existing meat, fish, artisan, and other-product categories are retained as subcategories.

6. Import the researched Tunisian product list into Supabase as unpublished drafts:

   ```powershell
   npm run db:seed:products -- --apply
   ```

   The command runs a dry run unless `--apply` is passed. It matches products to source SKUs and existing top-level categories, skips already imported SKUs, and does not upload product images. Blank stock values are saved as zero sellable quantity with an explicit physical-count warning in the draft description. Stock does not gate publication, but products must have an approved supplier when applicable, a visible verified category, a verified positive price, and a verified, licensed photo.

   Admins can also upload a CSV from **Admin → Produits**. Use the same five-column header; uploads are limited to 2 MB and 500 products, and duplicate name/category pairs are skipped.

   The product admin panel includes catalogue-readiness counts and bulk status, category, price, and per-product stock controls. Products with verified zero stock may be published but remain unavailable to buy. To upload authorized photos in batches, name each file with the exact product SKU/EAN (for example `6191466400023.jpg`); the image is matched to the product, converted to WebP, uploaded to `marcheo-assets`, and checked through its public URL. Each image upload is limited to 3 MB to fit Vercel's request limit. Google Images search results are not a reuse license.

7. Start the website and API:

   ```powershell
   npm run dev
   ```

   Open `http://localhost:5173`. The API listens on `http://localhost:4000`.

## Validation

```powershell
npm run typecheck:server
npm run build
```

The public catalogue is loaded from published Supabase product records only when the category, price, and image are verified and an image record exists. Admins can manage categories, product details and inventory, and schedule product- or category-targeted promotion campaigns. Only currently active campaigns are shown publicly. Product cards, details, and cart previews use the server's effective price; checkout independently recalculates the non-stacking discount in the `create_customer_order` PostgreSQL function while reserving stock atomically. Zero-stock products display as unavailable and cannot be ordered.

`data/tunisia_products.csv` is the source for a 102-item catalogue. Row-level SKUs, Carrefour Tunisie price references, and source URLs are in `data/tunisia_products_sources.csv` (checked 2026-12-01); prices are time-sensitive and should be rechecked before they are marked verified. The product detail view does not show unverified origin or internal stock/source notes. Every stock quantity is intentionally blank because retailer availability does not establish MARCHÉO's physical count. No product images are bundled or imported: each product remains unavailable publicly until an exact, rights-cleared photo is uploaded and verified.

Admin product, category, and promotion images are converted to WebP and stored in the public Supabase Storage bucket `marcheo-assets`. Only authorized admins can upload through the API. GPS tracking and online payment processing are not integrated.

## Vercel deployment

The Vite storefront is built as a static site. `vercel.json` routes `/api/*` requests through `api/handler.ts`, which restores the original API path before forwarding to Express, and falls back to `index.html` for client-side routes such as `/admin`. Keep the Vercel project root at this repository, with the build command `npm run build` and output directory `dist`.

Configure these variables for the Vercel deployment; `.env` on your computer is not uploaded automatically:

- `SUPABASE_URL` (or `NEXT_PUBLIC_SUPABASE_URL`)
- `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`; used by the server for Supabase Auth)
- `SUPABASE_SECRET_KEY` (server-only; never use a `NEXT_PUBLIC_` prefix)
- `CLIENT_ORIGIN` (optional exact site origin override; Vercel production and deployment URLs are also allowed automatically)

The API uses Supabase Auth sessions and no longer requires a local `JWT_SECRET`. Apply the Supabase Auth identity migration before deploying this version. Set the Supabase Auth Site URL to the deployed storefront URL so confirmation emails return to the correct site. Redeploy after changing environment variables. Apply the `marcheo-assets` Storage migration before uploading product or category images.
