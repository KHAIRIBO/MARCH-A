import { router } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, Gift, ReceiptText, RotateCcw, ShoppingBag, Store, Ticket, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import type { WalletTransaction } from "@/api/types";
import { describeTransaction } from "@/lib/activity";
import { formatDateTime } from "@/lib/dates";
import { formatTnd } from "@/lib/money";
import { radius, spacing, usePalette } from "@/theme";

const icons: Record<string, LucideIcon> = {
  signup_bonus: Gift,
  recharge_code: Ticket,
  order_payment: ShoppingBag,
  order_refund: RotateCcw,
  pos_payment: Store,
  pos_refund: RotateCcw,
  transfer_in: ArrowDownLeft,
  transfer_out: ArrowUpRight,
};

export function ActivityList({ items, empty = "Ton premier achat apparaîtra ici" }: { items: WalletTransaction[]; empty?: string }) {
  const palette = usePalette();
  if (!items.length) {
    return (
      <View style={styles.emptyWrap}>
        <View style={[styles.emptyIcon, { backgroundColor: palette.tint }]}>
          <ReceiptText size={22} color={palette.primary} />
        </View>
        <Text style={[styles.empty, { color: palette.textMuted }]}>{empty}</Text>
      </View>
    );
  }
  return (
    <View style={styles.list}>
      {items.map((item) => {
        const line = describeTransaction(item);
        const Icon = icons[item.type] ?? ReceiptText;
        return (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={`${line.title}, ${formatTnd(item.amountTnd)}`}
            onPress={() => router.push({ pathname: "/receipt/[id]", params: { id: item.id } })}
            style={({ pressed }) => [styles.row, { backgroundColor: pressed ? palette.surfaceAlt : "transparent" }]}
          >
            <View style={[styles.icon, { backgroundColor: line.credit ? palette.accent : palette.surfaceAlt }]}>
              <Icon size={18} color={line.credit ? palette.primary : palette.text} />
            </View>
            <View style={styles.main}>
              <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>{line.title}</Text>
              <Text style={[styles.subtitle, { color: palette.textMuted }]} numberOfLines={1}>
                {line.subtitle ? `${line.subtitle} · ` : ""}{formatDateTime(item.createdAt)}
              </Text>
            </View>
            <Text style={[styles.amount, { color: line.credit ? palette.credit : palette.debit }]}>
              {line.credit ? "+" : "−"}{formatTnd(Math.abs(item.amountTnd))}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 2 },
  emptyWrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  emptyIcon: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs, borderRadius: radius.sm },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  main: { flex: 1, gap: 2 },
  title: { fontSize: 15, fontWeight: "700" },
  subtitle: { fontSize: 13 },
  amount: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  empty: { fontSize: 14, textAlign: "center" },
});
