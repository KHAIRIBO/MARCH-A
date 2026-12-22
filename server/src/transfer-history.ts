import { supabase } from "./database.js";
import { shortName, transferCounterpartId } from "./transfers-core.js";

export type TransferDetail = { counterpartName: string; note: string | null };

/** For the given transfers seen by userId: the other person's short name and the note. Two queries, whatever the count. */
export async function transferDetails(transferIds: (string | null | undefined)[], userId: string): Promise<Map<string, TransferDetail>> {
  const ids = [...new Set(transferIds.filter((id): id is string => Boolean(id)))];
  const details = new Map<string, TransferDetail>();
  if (!ids.length) return details;
  const { data: transfers, error } = await supabase.from("WalletTransfer")
    .select("id,senderUserId,recipientUserId,note").in("id", ids);
  if (error) throw new Error(`Could not load transfers: ${error.message}`);
  const otherIds = [...new Set((transfers ?? []).map((transfer) => transferCounterpartId(transfer, userId)))];
  const { data: users, error: userError } = otherIds.length
    ? await supabase.from("User").select("id,firstName,lastName").in("id", otherIds)
    : { data: [], error: null };
  if (userError) throw new Error(`Could not load transfer names: ${userError.message}`);
  const names = new Map((users ?? []).map((user) => [user.id, shortName(user.firstName, user.lastName)]));
  for (const transfer of transfers ?? []) {
    details.set(transfer.id, {
      counterpartName: names.get(transferCounterpartId(transfer, userId)) ?? "Client MARCHA",
      note: transfer.note ?? null,
    });
  }
  return details;
}
