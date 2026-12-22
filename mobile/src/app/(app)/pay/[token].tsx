import * as Haptics from "expo-haptics";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { ApiError } from "@/api/client";
import type { WalletResponse } from "@/api/types";
import { confirmWithDevice } from "@/auth/lock";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { SuccessAnimation } from "@/components/success-animation";
import { Body, Button, Card, ErrorText, Screen } from "@/components/ui";
import { useWallet } from "@/hooks/use-wallet";
import { errorMessage } from "@/lib/errors";
import { formatTnd } from "@/lib/money";
import { holdReaderMode } from "@/nfc/nfc";
import { spacing, usePalette } from "@/theme";

type PayItem = { id: string; productName: string; unit: string; quantity: number; lineTotalTnd: number };
type PayPoint = {
  employeeFirstName: string | null;
  request: { id: string; amountTnd: number; description: string | null; expiresAt: string; items: PayItem[] } | null;
};
type PayResult = { amountTnd: number; balanceTnd: number; requestId: string; reference: string; replayed?: boolean };

const quantity = (value: number) => (Number.isInteger(value) ? String(value) : value.toLocaleString("fr-FR", { maximumFractionDigits: 3 }));

export default function PayRequest() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { api } = useSession();
  const palette = usePalette();
  const { wallet } = useWallet(30000, 1);
  const [point, setPoint] = useState<PayPoint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [paid, setPaid] = useState<{ result: PayResult; transactionId: string | null } | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    try {
      setPoint(await api.get<PayPoint>(`/api/pay/employee/${encodeURIComponent(token)}`));
      setError(null);
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    }
  }, [api, token]);

  // Poll while waiting: the employee may still be typing the amount, or may cancel it.
  useFocusEffect(useCallback(() => {
    if (paid) return;
    void load();
    const timer = setInterval(() => { if (!busy.current) void load(); }, 2500);
    return () => clearInterval(timer);
  }, [load, paid]));

  // The badge may still be next to the phone: keep reader mode on so Android does not open the browser.
  useFocusEffect(useCallback(() => holdReaderMode(), []));

  const request = point?.request ?? null;

  const pay = async () => {
    if (!request || busy.current) return;
    busy.current = true;
    setPaying(true);
    setError(null);
    try {
      if (!(await confirmWithDevice(`Payer ${formatTnd(request.amountTnd)}`))) return;
      const result = await api.post<PayResult>(`/api/pay/employee/${encodeURIComponent(token)}/requests/${encodeURIComponent(request.id)}/wallet`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      // The receipt is opened by wallet movement id: the newest payment of this amount.
      const latest = await api.get<WalletResponse>("/api/customer/wallet?limit=5").catch(() => null);
      const movement = latest?.transactions.find((row) =>
        (row.type === "pos_payment" || row.type === "order_payment") && Math.abs(Math.abs(row.amountTnd) - result.amountTnd) < 0.0005);
      setPaid({ result, transactionId: movement?.id ?? null });
    } catch (reason) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
      void load();
    } finally {
      busy.current = false;
      setPaying(false);
    }
  };

  if (paid) {
    const receiptId = paid.transactionId;
    return (
      <Screen>
        <SuccessAnimation title="Paiement effectué" amount={formatTnd(paid.result.amountTnd)}
          detail={`Nouveau solde : ${formatTnd(paid.result.balanceTnd)}`} />
        {receiptId && <Button label="Voir le reçu" variant="secondary" onPress={() => router.replace({ pathname: "/receipt/[id]", params: { id: receiptId } })} />}
        <Button label="Terminé" onPress={() => router.replace("/")} />
      </Screen>
    );
  }

  const short = wallet && request ? wallet.balanceTnd < request.amountTnd : false;

  return (
    <Screen>
      <Header title="Payer" />
      <ErrorText message={error} />
      {!point && !error && <ActivityIndicator color={palette.primary} />}
      {point && !request && (
        <Card style={styles.waiting}>
          <ActivityIndicator color={palette.primary} />
          <Body>En attente du montant…</Body>
          <Body muted>{point.employeeFirstName ? `${point.employeeFirstName} saisit le montant sur sa caisse.` : "Le vendeur saisit le montant."}</Body>
        </Card>
      )}
      {request && (
        <>
          <Card style={styles.summary}>
            <Text style={[styles.to, { color: palette.textMuted }]}>
              {point?.employeeFirstName ? `Payer ${point.employeeFirstName} · MARCHA` : "Payer MARCHA"}
            </Text>
            <Text style={[styles.amount, { color: palette.text }]}>{formatTnd(request.amountTnd)}</Text>
            {request.description ? <Text style={[styles.description, { color: palette.textMuted }]}>{request.description}</Text> : null}
          </Card>
          {request.items.length > 0 && (
            <Card>
              {request.items.map((item) => (
                <View key={item.id} style={styles.item}>
                  <Text style={[styles.itemName, { color: palette.text }]} numberOfLines={2}>
                    {quantity(item.quantity)} {item.unit} · {item.productName}
                  </Text>
                  <Text style={[styles.itemTotal, { color: palette.text }]}>{formatTnd(item.lineTotalTnd)}</Text>
                </View>
              ))}
            </Card>
          )}
          {wallet && (
            <Body muted>Solde disponible : {formatTnd(wallet.balanceTnd)}</Body>
          )}
          {short && <ErrorText message="Crédit insuffisant. Rechargez votre compte ou payez autrement." />}
          <Button label={`Payer ${formatTnd(request.amountTnd)}`} onPress={() => void pay()} loading={paying} disabled={short} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  waiting: { alignItems: "center", gap: spacing.sm },
  summary: { alignItems: "center", gap: spacing.xs },
  to: { fontSize: 15, fontWeight: "600" },
  amount: { fontSize: 40, fontWeight: "800", fontVariant: ["tabular-nums"] },
  description: { fontSize: 15, textAlign: "center" },
  item: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.xs },
  itemName: { flex: 1, fontSize: 15 },
  itemTotal: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
