import type { ReactNode } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { PressableScale } from "@/components/motion";
import { Text, fontFamily } from "@/components/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { radius, spacing, usePalette } from "@/theme";

export function Screen({ children, scroll = true, style }: { children: ReactNode; scroll?: boolean; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  const content = scroll
    ? <ScrollView contentContainerStyle={[styles.content, style]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
    : <View style={[styles.content, styles.fill, style]}>{children}</View>;
  return <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]}>{content}</SafeAreaView>;
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const palette = usePalette();
  return <Text accessibilityRole="header" style={[styles.title, { color: palette.text }, style]}>{children}</Text>;
}

export function Body({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: StyleProp<TextStyle> }) {
  const palette = usePalette();
  return <Text style={[styles.body, { color: muted ? palette.textMuted : palette.text }, style]}>{children}</Text>;
}

export function Button({ label, onPress, variant = "primary", loading, disabled, icon }: {
  label: string; onPress: () => void; variant?: "primary" | "secondary" | "ghost"; loading?: boolean; disabled?: boolean; icon?: ReactNode;
}) {
  const palette = usePalette();
  const background = variant === "primary" ? palette.primary : variant === "secondary" ? palette.surface : "transparent";
  const color = variant === "primary" ? palette.onPrimary : variant === "ghost" ? palette.primary : palette.text;
  const border = variant === "secondary" ? palette.border : "transparent";
  const inactive = disabled || loading;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={[styles.button, { backgroundColor: background, borderColor: border, opacity: inactive ? 0.5 : 1 }]}
    >
      {loading ? <ActivityIndicator color={color} /> : (
        <View style={styles.buttonRow}>
          {icon}
          <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
        </View>
      )}
    </PressableScale>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string }) {
  const palette = usePalette();
  return (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: palette.text }]}>{label}</Text>
      <TextInput
        placeholderTextColor={palette.textMuted}
        {...props}
        style={[styles.input, { backgroundColor: palette.surface, color: palette.text, borderColor: error ? palette.danger : palette.border }, props.style]}
      />
      {error ? <Text style={[styles.fieldError, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const palette = usePalette();
  return <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }, style]}>{children}</View>;
}

export function ErrorText({ message }: { message: string | null | undefined }) {
  const palette = usePalette();
  if (!message) return null;
  return <Text accessibilityLiveRegion="polite" style={[styles.body, { color: palette.danger }]}>{message}</Text>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.lg },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22 },
  button: { minHeight: 52, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.lg },
  buttonRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  buttonLabel: { fontSize: 16, fontWeight: "800" },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: "700" },
  fieldError: { fontSize: 13 },
  input: { minHeight: 52, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16, fontFamily },
  card: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
});
