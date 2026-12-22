// Khairi, the MARCHA mascot, with an optional speech bubble.
import { useEffect, type ReactNode } from "react";
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { radius, spacing, usePalette } from "@/theme";
import { Floating } from "./motion";
import { Text } from "./text";

const images = {
  full: { source: require("../../assets/images/khairi.png"), ratio: 251 / 698 },
  bust: { source: require("../../assets/images/khairi-bust.png"), ratio: 251 / 391 },
};

type KhairiProps = {
  pose: "full" | "bust";
  height: number;
  /** float: drifts gently (waiting screens). jump: one hop when shown (success). */
  motion: "float" | "jump" | "none";
  message?: string;
  style?: StyleProp<ViewStyle>;
};

export function Khairi({ pose, height, motion, message, style }: KhairiProps) {
  const palette = usePalette();
  const { source, ratio } = images[pose];
  const figure = (
    <Image
      source={source}
      style={{ height, width: Math.round(height * ratio) }}
      resizeMode="contain"
      accessible
      accessibilityRole="image"
      accessibilityLabel="Khairi, la mascotte MARCHA"
    />
  );

  return (
    <View style={[styles.row, style]}>
      {motion === "float" ? <Floating>{figure}</Floating> : motion === "jump" ? <Hop>{figure}</Hop> : figure}
      {message ? (
        <View testID="khairi-bubble" style={[styles.bubble, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={[styles.tail, { backgroundColor: palette.surface, borderColor: palette.border }]} />
          <Text style={[styles.message, { color: palette.text }]}>{message}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** One happy hop, a moment after appearing. Still with reduced motion. */
function Hop({ children }: { children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const lift = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) return;
    lift.set(withDelay(250, withSequence(withTiming(-22, { duration: 170 }), withSpring(0, { damping: 6, stiffness: 220 }))));
  }, [reduceMotion, lift]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  return <Animated.View style={animated}>{children}</Animated.View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  bubble: {
    flexShrink: 1,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  // A small rotated square on the bubble's left edge, pointing at Khairi.
  tail: {
    position: "absolute",
    left: -6,
    top: 14,
    width: 12,
    height: 12,
    transform: [{ rotate: "45deg" }],
    borderLeftWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  message: { fontSize: 15, fontWeight: "700", lineHeight: 21 },
});
