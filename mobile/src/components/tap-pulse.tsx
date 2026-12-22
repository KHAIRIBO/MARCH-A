import { SmartphoneNfc } from "lucide-react-native";
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { spacing, usePalette } from "@/theme";

/** Phone icon with rings that pulse outward: "hold the phones together". */
export function TapPulse({ label }: { label: string }) {
  const palette = usePalette();
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (cancelled || reduce) return;
      loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
      loop.start();
    });
    return () => { cancelled = true; loop?.stop(); };
  }, [progress]);

  const ring = (delay: number) => {
    const value = progress.interpolate({ inputRange: [0, 1], outputRange: [delay, 1 + delay] });
    return {
      opacity: value.interpolate({ inputRange: [0, 0.2, 1, 2], outputRange: [0, 0.5, 0, 0], extrapolate: "clamp" }),
      transform: [{ scale: value.interpolate({ inputRange: [0, 1, 2], outputRange: [0.6, 1.6, 1.6], extrapolate: "clamp" }) }],
    };
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.stage}>
        <Animated.View style={[styles.ring, { borderColor: palette.primary }, ring(0)]} />
        <Animated.View style={[styles.ring, { borderColor: palette.primary }, ring(-0.4)]} />
        <View style={[styles.core, { backgroundColor: palette.primary }]}>
          <SmartphoneNfc size={44} color={palette.onPrimary} />
        </View>
      </View>
      <Text style={[styles.label, { color: palette.text }]} accessibilityLiveRegion="polite">{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: spacing.lg, paddingVertical: spacing.xl },
  stage: { width: 200, height: 200, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 140, height: 140, borderRadius: 70, borderWidth: 3 },
  core: { width: 104, height: 104, borderRadius: 52, alignItems: "center", justifyContent: "center" },
  label: { fontSize: 18, fontWeight: "700", textAlign: "center" },
});
