import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { ApiError } from "@/api/client";
import type { Receipt } from "@/api/types";
import { useSession } from "@/auth/session";
import { Header } from "@/components/header";
import { Card, ErrorText, Screen } from "@/components/ui";
import { formatDateTime } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";
import { formatTnd } from "@/lib/money";
import { spacing, usePalette } from "@/theme";

export default function ReceiptScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api } = useSession();
  const palette = usePalette();
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.get<{ receipt: Receipt }>(`/api/customer/wallet/transactions/${encodeURIComponent(id)}/receipt`)
      .then((result) => setReceipt(result.receipt))
      .catch((reason) => setError(errorMessage(reason instanceof ApiError ? reason.code : undefined)));
  }, [api, id]);

  const row = (label: string, value: string | null | undefined) => value ? (
    <View style={styles.row} key={label}>
      <Text style={[styles.label, { color: palette.textMuted }]}>{label}</Text>
      <Text style={[styles.value, { color: palette.text }]}>{value}</Text>
    </View>
  ) : null;

  return (
    <Screen>
      <Header title="Reçu" />
      <ErrorText message={error} />
      {receipt && (
        <Card>
          <Text style={[styles.title, { color: palette.textMuted }]}>{receipt.title}</Text>
          <Text style={[styles.amount, { color: receipt.amountTnd >= 0 ? palette.credit : palette.text }]}>
            {receipt.amountTnd >= 0 ? "+" : "−"}{formatTnd(Math.abs(receipt.amountTnd))}
          </Text>
          {row("Référence", receipt.reference)}
          {row("Date", formatDateTime(receipt.date))}
          {row("Détail", receipt.description)}
          {row("Commande", receipt.orderNumber)}
          {row("Servi par", receipt.employeeFirstName)}
          {row("Solde après", receipt.balanceAfterTnd === null ? null : formatTnd(receipt.balanceAfterTnd))}
          {row("Remboursé le", receipt.refundedAt ? formatDateTime(receipt.refundedAt) : null)}
          {receipt.items.length > 0 && (
            <View style={[styles.items, { borderColor: palette.border }]}>
              {receipt.items.map((item, index) => (
                <View style={styles.row} key={`${item.productName}-${index}`}>
                  <Text style={[styles.value, { color: palette.text, flex: 1 }]}>{item.quantity} × {item.productName}</Text>
                  <Text style={[styles.value, { color: palette.text }]}>{formatTnd(item.lineTotalTnd)}</Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 14, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 },
  amount: { fontSize: 34, fontWeight: "800", marginBottom: spacing.sm, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: 4 },
  label: { fontSize: 14 },
  value: { fontSize: 14, fontWeight: "600", flexShrink: 1, textAlign: "right" },
  items: { borderTopWidth: 1, marginTop: spacing.sm, paddingTop: spacing.sm },
});
