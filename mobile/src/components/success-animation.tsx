import { Check } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import Animated, { ZoomIn } from "react-native-reanimated";
import { Khairi } from "@/components/khairi";
import { Confetti } from "@/components/motion";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** Green check that springs in, Khairi hopping next to it, confetti, then the amount and a short line. */
export function SuccessAnimation({ title, amount, detail }: { title: string; amount: string; detail?: string | null }) {
  const palette = usePalette();
  return (
    <View style={styles.wrap} accessibilityLiveRegion="assertive">
      <Confetti count={22} height={360} />
      <View style={styles.row}>
        <Animated.View entering={ZoomIn.springify().damping(12)} style={[styles.circle, { backgroundColor: palette.primary }]}>
          <Check size={52} color={palette.onPrimary} strokeWidth={3} />
        </Animated.View>
        <Khairi pose="bust" height={120} motion="jump" />
      </View>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.amount, { color: palette.text }]}>{amount}</Text>
      {detail ? <Text style={[styles.detail, { color: palette.textMuted }]}>{detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "flex-end", gap: spacing.md, marginBottom: spacing.md },
  circle: { width: 104, height: 104, borderRadius: 52, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 18, fontWeight: "700" },
  amount: { fontSize: 36, fontWeight: "800", fontVariant: ["tabular-nums"] },
  detail: { fontSize: 15, textAlign: "center" },
});
