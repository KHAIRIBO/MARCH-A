import { randomUUID } from "node:crypto";
import { supabase } from "./database.js";

const now = new Date().toISOString();
const roles = ["admin", "supplier", "customer", "employee"].map((name) => ({
  id: randomUUID(),
  name,
  createdAt: now,
  updatedAt: now,
}));

const categories = [
  "Fruits & légumes",
  "Viandes & volailles",
  "Poissons & fruits de mer",
  "Produits laitiers",
  "Épicerie",
  "Artisanat local",
  "Boissons",
  "Surgelés",
  "Autres produits",
].map((name, index) => ({
  id: randomUUID(),
  name,
  slug: [
    "fruits-legumes",
    "viandes-volailles",
    "poissons-fruits-de-mer",
    "produits-laitiers",
    "epicerie",
    "artisanat-local",
    "boissons",
    "surgeles",
    "autres-produits",
  ][index],
  isVisible: true,
  sortOrder: index + 1,
  createdAt: now,
  updatedAt: now,
}));

async function seed() {
  const { error: roleError } = await supabase.from("Role").upsert(roles, {
    onConflict: "name",
    ignoreDuplicates: true,
  });
  if (roleError) throw new Error(`Could not seed roles: ${roleError.message}`);

  const { error: categoryError } = await supabase.from("Category").upsert(categories, {
    onConflict: "slug",
    ignoreDuplicates: true,
  });
  if (categoryError) throw new Error(`Could not seed categories: ${categoryError.message}`);

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) {
    const { data: user, error: userError } = await supabase.from("User")
      .select("id").eq("email", adminEmail).maybeSingle();
    if (userError) throw new Error(`Could not find configured admin account: ${userError.message}`);
    if (!user) throw new Error("ADMIN_EMAIL must match an existing registered account; no user was created.");
    const { data: adminRole, error: adminRoleError } = await supabase.from("Role")
      .select("id").eq("name", "admin").single();
    if (adminRoleError) throw new Error(`Could not find admin role: ${adminRoleError.message}`);
    const { error: assignmentError } = await supabase.from("UserRole").upsert({
      userId: user.id,
      roleId: adminRole.id,
    }, { onConflict: "userId,roleId", ignoreDuplicates: true });
    if (assignmentError) throw new Error(`Could not grant admin access: ${assignmentError.message}`);
    console.info("Admin role granted to the configured existing account.");
  } else {
    console.info("Set ADMIN_EMAIL to an existing account email and rerun the seed to grant admin access.");
  }
  console.info("Seeded missing marketplace roles and categories. No sample products or orders were created.");
}

seed().catch((error: unknown) => {
  console.error("Supabase seed failed:", error);
  process.exitCode = 1;
});
