import { Router } from "express";
import { z } from "zod";
import { supabase } from "../database.js";
import { requireUser } from "../middleware/auth.js";

// Each user only ever reads and marks their own notifications (userId comes from the session).
const router = Router();
router.use(requireUser);

function isMissingTable(error: { code?: string } | null): boolean {
  return Boolean(error && (error.code === "PGRST205" || error.code === "42P01"));
}

router.get("/", async (request, response) => {
  const [{ data, error }, { count, error: countError }] = await Promise.all([
    supabase.from("Notification").select("id,type,title,body,link,readAt,createdAt")
      .eq("userId", request.userId).order("createdAt", { ascending: false }).limit(30),
    supabase.from("Notification").select("id", { count: "exact", head: true })
      .eq("userId", request.userId).is("readAt", null),
  ]);
  response.set("Cache-Control", "no-store");
  // Until migration 20261220200000 is applied there is no Notification table: show an empty list.
  if (isMissingTable(error) || isMissingTable(countError)) {
    response.json({ notifications: [], unreadCount: 0 });
    return;
  }
  if (error) throw new Error(`Could not load notifications: ${error.message}`);
  if (countError) throw new Error(`Could not count notifications: ${countError.message}`);
  response.json({ notifications: data ?? [], unreadCount: count ?? 0 });
});

router.post("/read", async (request, response) => {
  const { ids } = z.object({ ids: z.array(z.string().min(1).max(100)).max(100).optional() }).parse(request.body ?? {});
  let query = supabase.from("Notification").update({ readAt: new Date().toISOString() })
    .eq("userId", request.userId).is("readAt", null);
  if (ids?.length) query = query.in("id", ids);
  const { error } = await query;
  if (error && !isMissingTable(error)) throw new Error(`Could not update notifications: ${error.message}`);
  response.json({ ok: true });
});

export default router;
