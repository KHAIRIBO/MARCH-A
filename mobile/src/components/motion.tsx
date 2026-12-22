// Animated building blocks. Every one of them goes still when the phone asks for reduced motion.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type TextProps, type ViewStyle } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { countUpValue } from "@/lib/motion";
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
