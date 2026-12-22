// Animated building blocks. Every one of them goes still when the phone asks for reduced motion.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { confettiPieces, countUpValue, type ConfettiColor } from "@/lib/motion";
import { brand } from "@/theme";
import { Text } from "./text";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const pressSpring = { damping: 18, stiffness: 320, mass: 0.6 };

type PressableScaleProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** A Pressable that shrinks a little under the finger. Layout styles (flex, width) apply to the touch target. */
export function PressableScale({ style, children, onPressIn, onPressOut, ...props }: PressableScaleProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...props}
      style={[style, animated]}
      onPressIn={(event) => {
        if (!reduceMotion) scale.set(withSpring(0.96, pressSpring));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        scale.set(withSpring(1, pressSpring));
        onPressOut?.(event);
      }}>
      {children}
    </AnimatedPressable>
  );
}

/** Drifts its content gently up and down (Khairi). Still with reduced motion. */
export function Floating({ children, style, distance = 6, duration = 1600 }: { children: ReactNode; style?: StyleProp<ViewStyle>; distance?: number; duration?: number }) {
  const reduceMotion = useReducedMotion();
  const offset = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      offset.set(0);
      return;
    }
    offset.set(withRepeat(withTiming(-distance, { duration, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(offset);
  }, [reduceMotion, distance, duration, offset]);
  const animated = useAnimatedStyle(() => ({ transform: [{ translateY: offset.value }] }));
  return <Animated.View style={[style, animated]}>{children}</Animated.View>;
}

type CountUpTextProps = Omit<TextProps, "children" | "accessibilityLabel"> & {
  value: number;
  format: (value: number) => string;
  /** Show only `mask`: no digit, not even mid-count. */
  hidden?: boolean;
  mask?: string;
  duration?: number;
};

/**
 * An amount that counts up to its value (and from the old value to a new one).
 * Screen readers hear the final amount once; with reduced motion the final amount shows at once.
 */
export function CountUpText({ value, format, hidden = false, mask = "••••••", duration = 700, ...props }: CountUpTextProps) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(0);
  // The amount on screen, for the next count to start from. Only written by the frame loop.
  const shownRef = useRef(0);

  useEffect(() => {
    // Hidden: nothing to count (revealing counts up). Reduced motion: the final value is shown directly.
    if (reduceMotion || hidden) return;
    const from = shownRef.current;
    if (from === value) return;
    const start = Date.now();
    let frame = 0;
    const step = () => {
      const progress = (Date.now() - start) / duration;
      const next = countUpValue(value, progress, from);
      shownRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, hidden, reduceMotion, duration]);

  const label = hidden ? mask : format(value);
  return (
    <Text {...props} accessibilityLabel={label}>
      {hidden ? mask : format(reduceMotion ? value : shown)}
    </Text>
  );
}

const confettiColors: Record<ConfettiColor, string> = { green: brand.green, orange: brand.orange, lime: brand.lime };

/** A short burst of MARCHA-coloured confetti over its parent. Nothing with reduced motion. */
export function Confetti({ count = 18, seed = 7, height = 320 }: { count?: number; seed?: number; height?: number }) {
  const reduceMotion = useReducedMotion();
  const pieces = useMemo(() => confettiPieces(count, seed), [count, seed]);
  if (reduceMotion) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((piece, index) => (
        <ConfettiBit key={index} piece={piece} height={height} />
      ))}
    </View>
  );
}

function ConfettiBit({ piece, height }: { piece: ReturnType<typeof confettiPieces>[number]; height: number }) {
  const fall = useSharedValue(0);
  useEffect(() => {
    fall.value = withDelay(piece.delay, withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }));
  }, [fall, piece.delay]);
  const animated = useAnimatedStyle(() => ({
    opacity: 1 - fall.value * fall.value,
    transform: [
      { translateY: fall.value * height },
      { translateX: fall.value * piece.drift * 40 },
      { rotate: `${fall.value * piece.spin * 360}deg` },
    ],
  }));
  return (
    <Animated.View
      testID="confetti-piece"
      style={[
        styles.bit,
        { left: `${piece.x * 100}%`, width: piece.size, height: piece.size * 0.5, backgroundColor: confettiColors[piece.color] },
        animated,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  bit: { position: "absolute", top: -8, borderRadius: 2 },
});
