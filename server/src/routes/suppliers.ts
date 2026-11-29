import { randomUUID } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";

const router = Router();

router.post("/apply", async (request, response) => {
  const input = z.object({
    name: z.string().trim().min(2).max(160),
    email: z.string().email().max(254),
    phone: z.string().trim().regex(/^(?:\+216)?[24579]\d{7}$/),
    description: z.string().trim().min(10).max(4000),
    address: z.string().trim().min(3).max(500),
  }).parse(request.body);

  const now = new Date().toISOString();
  const { data: supplier, error } = await supabase.from("Supplier").insert({
    ...input,
    id: randomUUID(),
    slug: `${input.name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "supplier"}-${randomUUID().slice(0, 8)}`,
    status: "pending",
    commissionBps: 0,
    createdAt: now,
    updatedAt: now,
  }).select("id,name,status,createdAt").single();
  if (error) {
    throw new Error(`Could not submit supplier application: ${error.message}`);
  }
  response.status(201).json({
    supplier,
    message: "Your application is awaiting administrator review.",
  });
});

export default router;
