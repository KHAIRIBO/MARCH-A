import { Check } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** Green check that springs in, with the amount and a short line under it. */
export function SuccessAnimation({ title, amount, detail }: { title: string; amount: string; detail?: string | null }) {
  const palette = usePalette();
  const [scale] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled) return;
      if (reduce) scale.setValue(1);
      else Animated.spring(scale, { toValue: 1, friction: 5, tension: 80, useNativeDriver: true }).start();
    });
    return () => { cancelled = true; };
  }, [scale]);

  return (
    <View style={styles.wrap} accessibilityLiveRegion="assertive">
      <Animated.View style={[styles.circle, { backgroundColor: palette.primary, transform: [{ scale }] }]}>
        <Check size={56} color={palette.onPrimary} strokeWidth={3} />
      </Animated.View>
      <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
      <Text style={[styles.amount, { color: palette.text }]}>{amount}</Text>
      {detail ? <Text style={[styles.detail, { color: palette.textMuted }]}>{detail}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  circle: { width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center", marginBottom: spacing.md },
  title: { fontSize: 18, fontWeight: "700" },
  amount: { fontSize: 36, fontWeight: "800", fontVariant: ["tabular-nums"] },
  detail: { fontSize: 15, textAlign: "center" },
});
