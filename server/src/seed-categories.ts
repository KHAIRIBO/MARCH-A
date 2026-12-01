import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { supabase } from "./database.js";

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  parentId: string | null;
  isVisible: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

type ImageSource = {
  title: string;
  creator: string;
  license: "CC0";
  sourceUrl: string;
  sourcePage: string;
};

type CategorySeed = {
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  image?: ImageSource;
  legacyParentSlug?: string;
  isVisible?: boolean;
};

const categories: CategorySeed[] = [
  {
    name: "Fruits & Légumes",
    slug: "fruits-legumes",
    description: "Fruits de saison, légumes frais et produits du maraîchage.",
    sortOrder: 1,
    image: {
      title: "Colorful fruit vegetables market stall",
      creator: "Non attribué",
      license: "CC0",
      sourceUrl: "https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvdXB3azYxNzk2MjQyLXdpa2ltZWRpYS1pbWFnZS1rb3dib2JtZS5qcGc.jpg",
      sourcePage: "https://www.rawpixel.com/image/3284018/free-photo-image-farmers-market-vegetables-store-fruit-shop",
    },
  },
  {
    name: "Épicerie",
    slug: "epicerie",
    description: "Produits d'épicerie, ingrédients et essentiels du quotidien.",
    sortOrder: 2,
    image: {
      title: "Kitchen ingredients",
      creator: "rdelblanco",
      license: "CC0",
      sourceUrl: "https://pd.w.org/2023/06/3064961e674fe064.34860712-2048x1536.jpg",
      sourcePage: "https://wordpress.org/photos/photo/3064961e67/",
    },
  },
  {
    name: "Produits Laitiers & Fromages",
    slug: "produits-laitiers",
    description: "Lait, yaourts, beurre, fromages et spécialités laitières.",
    sortOrder: 3,
    image: {
      title: "Closeup goat cheese cutting board",
      creator: "Non attribué",
      license: "CC0",
      sourceUrl: "https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvZnJjaGVlc2VfZ29hdF9mb29kX3doaXRlLWltYWdlLWt5YmUxNDZ4LmpwZw.jpg",
      sourcePage: "https://www.rawpixel.com/image/6039755/photo-image-public-domain-food-free",
    },
  },
  {
    name: "Viandes & Poissons",
    slug: "viandes-poissons",
    description: "Viandes, volailles, poissons et produits de la mer.",
    sortOrder: 4,
    image: {
      title: "Fish on ice",
      creator: "Bernard Spragg",
      license: "CC0",
      sourceUrl: "https://live.staticflickr.com/2949/15490845981_515d589a1d_b.jpg",
      sourcePage: "https://www.flickr.com/photos/88123769@N02/15490845981",
    },
  },
  {
    name: "Boissons",
    slug: "boissons",
    description: "Eaux, jus, boissons chaudes et boissons rafraîchissantes.",
    sortOrder: 5,
    image: {
      title: "Orange lemonade",
      creator: "Non attribué",
      license: "CC0",
      sourceUrl: "https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA1L2ZmNzI1Mi1pbWFnZS1rd3Z5azI2ci5qcGc.jpg",
      sourcePage: "https://www.rawpixel.com/image/5927643/photo-image-background-public-domain-fruit",
    },
  },
  {
    name: "Boulangerie & Pâtisserie",
    slug: "boulangerie-patisserie",
    description: "Pains, viennoiseries, pâtisseries et douceurs de boulangerie.",
    sortOrder: 6,
    image: {
      title: "Bread Bakery",
      creator: "Drew Coffman",
      license: "CC0",
      sourceUrl: "https://cdn.stocksnap.io/img-thumbs/960w/EA1243E167.jpg",
      sourcePage: "https://stocksnap.io/photo/bread-bakery-EA1243E167",
    },
  },
  {
    name: "Produits Tunisiens & Traditionnels",
    slug: "produits-tunisiens-traditionnels",
    description: "Produits tunisiens, spécialités régionales et savoir-faire artisanal.",
    sortOrder: 7,
    image: {
      title: "Hot Tunisian Olives",
      creator: "roland",
      license: "CC0",
      sourceUrl: "https://live.staticflickr.com/96/245037456_9a8f4cb5cd_b.jpg",
      sourcePage: "https://www.flickr.com/photos/35034347371@N01/245037456",
    },
  },
  {
    name: "Hygiène & Beauté",
    slug: "hygiene-beaute",
    description: "Soins, hygiène personnelle et produits de beauté.",
    sortOrder: 8,
    image: {
      title: "Moisture lotion and shampoo",
      creator: "roland",
      license: "CC0",
      sourceUrl: "https://live.staticflickr.com/35/70226254_52a76c74cd_b.jpg",
      sourcePage: "https://www.flickr.com/photos/35034347371@N01/70226254",
    },
  },
  {
    name: "Entretien & Maison",
    slug: "entretien-maison",
    description: "Lessive, vaisselle, entretien de la maison et accessoires.",
    sortOrder: 9,
    image: {
      title: "Cleaning products",
      creator: "Non attribué",
      license: "CC0",
      sourceUrl: "https://images.rawpixel.com/editor_1024/cHJpdmF0ZS9sci9pbWFnZXMvd2Vic2l0ZS8yMDIyLTA1L3B4OTg3ODcwLWltYWdlLWt3dnVwZnM1LmpwZw.jpg",
      sourcePage: "https://www.rawpixel.com/image/5903626/cleaning-products-free-public-domain-cc0-photo",
    },
  },
  {
    name: "Bébé & Enfants",
    slug: "bebe-enfants",
    description: "Produits du quotidien pour les bébés et les enfants.",
    sortOrder: 10,
    image: {
      title: "Pumped breastmilk and baby bottle",
      creator: "Alabama Extension",
      license: "CC0",
      sourceUrl: "https://live.staticflickr.com/65535/51330190831_c27b1e62a5_b.jpg",
      sourcePage: "https://www.flickr.com/photos/184594136@N08/51330190831",
    },
  },
  {
    name: "Surgelés",
    slug: "surgeles",
    description: "Légumes, plats préparés et autres produits surgelés.",
    sortOrder: 11,
    image: {
      title: "Frozen peas in a supermarket",
      creator: "Jakub Kapusnak",
      license: "CC0",
      sourceUrl: "https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvYTAxOS1qYWt1YmstMDI5OS1mcm96ZW4tcGVhcy5qcGc.jpg",
      sourcePage: "https://www.rawpixel.com/image/447821/free-photo-image-frozen-vegetables-healthy-peas",
    },
  },
  {
    name: "Snacks & Confiseries",
    slug: "snacks-confiseries",
    description: "Biscuits, confiseries, fruits secs et petites gourmandises.",
    sortOrder: 12,
    image: {
      title: "Cookies Dessert",
      creator: "Foodie Girl",
      license: "CC0",
      sourceUrl: "https://cdn.stocksnap.io/img-thumbs/960w/SOYZBHL7J3.jpg",
      sourcePage: "https://stocksnap.io/photo/cookies-dessert-SOYZBHL7J3",
    },
  },
  {
    name: "Viandes & volailles",
    slug: "viandes-volailles",
    description: "Viandes et volailles.",
    sortOrder: 1,
    legacyParentSlug: "viandes-poissons",
  },
  {
    name: "Poissons & fruits de mer",
    slug: "poissons-fruits-de-mer",
    description: "Poissons et fruits de mer.",
    sortOrder: 2,
    legacyParentSlug: "viandes-poissons",
  },
  {
    name: "Artisanat local",
    slug: "artisanat-local",
    description: "Produits locaux et artisanaux.",
    sortOrder: 1,
    legacyParentSlug: "produits-tunisiens-traditionnels",
  },
  {
    name: "Autres produits",
    slug: "autres-produits",
    description: "Autres produits alimentaires.",
    sortOrder: 1,
    legacyParentSlug: "epicerie",
  },
];

const imageBucket = "marcheo-assets";
const apply = process.argv.includes("--apply");

async function uploadCategoryImage(slug: string, image: ImageSource): Promise<string> {
  const response = await fetch(image.sourceUrl, {
    headers: { "User-Agent": "MARCHEO category media importer" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`Image download failed for ${slug}: HTTP ${response.status}`);
  const source = Buffer.from(await response.arrayBuffer());
  if (source.length === 0 || source.length > 8 * 1024 * 1024) {
    throw new Error(`Image size is invalid for ${slug}: ${source.length} bytes`);
  }
  const webp = await sharp(source)
    .rotate()
    .resize(1200, 800, { fit: "cover", position: "attention", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
  const path = `categories/${slug}.webp`;
  const { error } = await supabase.storage.from(imageBucket).upload(path, webp, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: true,
  });
  if (error) throw new Error(`Image upload failed for ${slug}: ${error.message}`);
  return supabase.storage.from(imageBucket).getPublicUrl(path).data.publicUrl;
}

async function seedCategories() {
  const { data: current, error: currentError } = await supabase.from("Category")
    .select("id,name,slug,description,imageUrl,parentId,isVisible,sortOrder,createdAt,updatedAt");
  if (currentError) throw new Error(`Could not read existing categories: ${currentError.message}`);
  const existingBySlug = new Map(((current ?? []) as CategoryRow[]).map((category) => [category.slug, category]));
  const idsBySlug = new Map<string, string>();
  for (const category of categories) {
    idsBySlug.set(category.slug, existingBySlug.get(category.slug)?.id ?? randomUUID());
  }

  const rows: CategoryRow[] = [];
  const imageUrls = new Map<string, string>();
  let uploadedImages = 0;
  for (const category of categories) {
    const previous = existingBySlug.get(category.slug);
    let imageUrl = previous?.imageUrl ?? null;
    if (category.image && !imageUrl) {
      if (!apply) {
        imageUrl = `[uploaded to ${imageBucket}/categories/${category.slug}.webp when applied]`;
      } else {
        imageUrl = await uploadCategoryImage(category.slug, category.image);
        uploadedImages += 1;
        console.info(`Uploaded ${category.slug}: ${category.image.license} image by ${category.image.creator}`);
      }
    }
    if (imageUrl) imageUrls.set(category.slug, imageUrl);
    const now = new Date().toISOString();
    rows.push({
      id: idsBySlug.get(category.slug)!,
      name: category.name,
      slug: category.slug,
      description: category.description,
      imageUrl,
      parentId: category.legacyParentSlug ? idsBySlug.get(category.legacyParentSlug)! : null,
      isVisible: category.isVisible ?? true,
      sortOrder: category.sortOrder,
      createdAt: previous?.createdAt ?? now,
      updatedAt: now,
    });
  }

  if (apply) {
    const { error } = await supabase.from("Category").upsert(rows, { onConflict: "slug" });
    if (error) throw new Error(`Could not save categories: ${error.message}`);
  }

  const rootCount = categories.filter((category) => !category.legacyParentSlug).length;
  const createdCount = categories.filter((category) => !existingBySlug.has(category.slug)).length;
  const updatedCount = categories.length - createdCount;
  console.info(JSON.stringify({
    mode: apply ? "apply" : "dry-run",
    requestedRootCategories: rootCount,
    legacySubcategoriesPreserved: categories.length - rootCount,
    categoriesCreated: createdCount,
    categoriesUpdated: updatedCount,
    imagesUploaded: uploadedImages,
    existingCategoriesNotInSeed: ((current ?? []) as CategoryRow[]).filter(
      (category) => !categories.some((seed) => seed.slug === category.slug),
    ).length,
    imageUrls: apply ? Object.fromEntries(imageUrls) : undefined,
    imageSources: categories.filter((category) => category.image).map((category) => ({
      slug: category.slug,
      title: category.image!.title,
      creator: category.image!.creator,
      license: category.image!.license,
      sourcePage: category.image!.sourcePage,
    })),
  }, null, 2));
}

seedCategories().catch((error: unknown) => {
  console.error("Category import failed:", error);
  process.exitCode = 1;
});
