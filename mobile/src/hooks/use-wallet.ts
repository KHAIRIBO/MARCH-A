import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ApiError } from "@/api/client";
import type { WalletResponse } from "@/api/types";
import { useSession } from "@/auth/session";
import { errorMessage } from "@/lib/errors";

/** Balance and latest movements, refreshed on focus and every intervalMs while the screen is focused. */
export function useWallet(intervalMs = 20000, limit = 10) {
  const { api } = useSession();
  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      setWallet(await api.get<WalletResponse>(`/api/customer/wallet?limit=${limit}`));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      inFlight.current = false;
    }
  }, [api, limit]);

  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => void load(), intervalMs);
    return () => clearInterval(timer);
  }, [load, intervalMs]));

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { wallet, error, refreshing, refresh, reload: load };
}
