import { Check } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn, ZoomIn } from "react-native-reanimated";
import { Khairi } from "@/components/khairi";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** A calm receipt: a green check that springs in, the amount, a short line, then a small Khairi saying thanks. */
export function SuccessAnimation({ title, amount, detail }: { title: string; amount: string; detail?: string | null }) {
  const palette = usePalette();
  return (
    <View style={styles.wrap} accessibilityLiveRegion="assertive">
      <Animated.View entering={ZoomIn.springify().damping(14)} style={[styles.halo, { backgroundColor: palette.tint }]}>
        <View style={[styles.circle, { backgroundColor: palette.primary }]}>
          <Check size={44} color={palette.onPrimary} strokeWidth={3} />
        </View>
      </Animated.View>
      <Text style={[styles.title, { color: palette.textMuted }]}>{title}</Text>
      <Text style={[styles.amount, { color: palette.text }]}>{amount}</Text>
      {detail ? <Text style={[styles.detail, { color: palette.textMuted }]}>{detail}</Text> : null}
      <Animated.View entering={FadeIn.delay(350).duration(400)} style={[styles.thanks, { borderColor: palette.border }]}>
        <Khairi pose="bust" height={56} motion="none" />
        <Text style={[styles.thanksText, { color: palette.text }]}>Merci !</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  halo: { width: 120, height: 120, borderRadius: 60, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  circle: { width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center" },
  title: { fontSize: 15, fontWeight: "700" },
  amount: { fontSize: 36, fontWeight: "800", fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
  detail: { fontSize: 15, textAlign: "center" },
  thanks: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.lg, paddingVertical: 6, paddingLeft: 6, paddingRight: spacing.lg, borderWidth: 1, borderRadius: 999 },
  thanksText: { fontSize: 15, fontWeight: "800" },
});
