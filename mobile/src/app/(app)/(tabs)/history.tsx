import { useState } from "react";
import { ApiError } from "@/api/client";
import type { WalletResponse, WalletTransaction } from "@/api/types";
import { useSession } from "@/auth/session";
import { ActivityList } from "@/components/activity-list";
import { Header } from "@/components/header";
import { Button, Card, ErrorText, Screen } from "@/components/ui";
import { useWallet } from "@/hooks/use-wallet";
import { errorMessage } from "@/lib/errors";

export default function History() {
  const { api } = useSession();
  const { wallet, error } = useWallet(60000, 20);
  const [older, setOlder] = useState<WalletTransaction[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  // The first page refreshes by itself; older pages are added below it.
  const nextBefore = cursor === undefined ? wallet?.nextBefore ?? null : cursor;
  const loadMore = async () => {
    if (!nextBefore) return;
    setLoadingMore(true);
    try {
      const page = await api.get<WalletResponse>(`/api/customer/wallet?limit=20&before=${encodeURIComponent(nextBefore)}`);
      setOlder((current) => [...current, ...page.transactions]);
      setCursor(page.nextBefore);
      setMoreError(null);
    } catch (reason) {
      setMoreError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      setLoadingMore(false);
    }
  };

  const seen = new Set((wallet?.transactions ?? []).map((item) => item.id));
  const items = [...(wallet?.transactions ?? []), ...older.filter((item) => !seen.has(item.id))];

  return (
    <Screen>
      <Header title="Historique" back={false} />
      <ErrorText message={error} />
      <Card>{wallet ? <ActivityList items={items} /> : null}</Card>
      <ErrorText message={moreError} />
      {nextBefore ? <Button label="Charger plus" variant="secondary" onPress={loadMore} loading={loadingMore} /> : null}
    </Screen>
  );
}
