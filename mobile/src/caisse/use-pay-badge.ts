import { useEffect } from "react";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { apiUrl } from "@/config";
import { useAppActive } from "@/hooks/use-app-active";
import { setPayBadge } from "@/nfc/nfc";
import { isCashier } from "./keypad";

/**
 * An employee's phone answers NFC with their pay link (/payer/e/<token>) even in the background, so a customer's
 * app can pay while the employee enters the amount on the website. Refreshed on each return to the app.
 */
export function usePayBadge(): void {
  const { status, user, api } = useSession();
  const active = useAppActive();
  const cashier = status === "signedIn" && isCashier(user?.roles ?? []);

  useEffect(() => {
    if (status === "signedOut" || (status === "signedIn" && !cashier)) {
      setPayBadge(null);
      return;
    }
    // Loading or offline: the last link stays.
    if (!cashier || !active) return;
    let cancelled = false;
    api.get<{ token: string; path: string }>("/api/employee/pay-point")
      .then(({ path }) => { if (!cancelled) setPayBadge(`${apiUrl}${path}`); })
      .catch((reason: unknown) => {
        if (!cancelled && reason instanceof ApiError && (reason.status === 401 || reason.status === 403)) setPayBadge(null);
      });
    return () => { cancelled = true; };
  }, [status, cashier, active, api]);
}
