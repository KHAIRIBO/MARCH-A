import { SmartphoneNfc } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** A green phone tile with pale rings that pulse outward: "hold the phones together". */
export function TapPulse({ label, hint }: { label: string; hint?: string }) {
  const palette = usePalette();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 2000, easing: Easing.out(Easing.quad), useNativeDriver: true }));
      loop.start();
    });
    return () => { cancelled = true; loop?.stop(); };
  }, [progress]);

  const ring = (delay: number) => {
    const value = progress.interpolate({ inputRange: [0, 1], outputRange: [delay, 1 + delay] });
    return {
      opacity: value.interpolate({ inputRange: [0, 0.15, 1, 2], outputRange: [0, 1, 0, 0], extrapolate: "clamp" }),
      transform: [{ scale: value.interpolate({ inputRange: [0, 1, 2], outputRange: [0.7, 1.5, 1.5], extrapolate: "clamp" }) }],
    };
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stage}>
        <View style={[styles.base, { backgroundColor: palette.tint }]} />
        <Animated.View style={[styles.ring, { backgroundColor: palette.tint }, ring(0)]} />
        <Animated.View style={[styles.ring, { backgroundColor: palette.tint }, ring(-0.5)]} />
        <View style={[styles.core, { backgroundColor: palette.primary }]}>
          <SmartphoneNfc size={38} color={palette.onPrimary} />
        </View>
      </View>
      <View style={styles.text} accessibilityLiveRegion="polite">
        <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
        {hint ? <Text style={[styles.hint, { color: palette.textMuted }]}>{hint}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.lg, paddingVertical: spacing.xl },
  stage: { width: 200, height: 200, alignItems: "center", justifyContent: "center" },
  base: { position: "absolute", width: 150, height: 150, borderRadius: 75 },
  ring: { position: "absolute", width: 130, height: 130, borderRadius: 65 },
  core: { width: 88, height: 88, borderRadius: 26, alignItems: "center", justifyContent: "center" },
  text: { alignItems: "center", gap: 4, paddingHorizontal: spacing.lg },
  label: { fontSize: 18, fontWeight: "800", textAlign: "center" },
  hint: { fontSize: 14, textAlign: "center", lineHeight: 20 },
});
