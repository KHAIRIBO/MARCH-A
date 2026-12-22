import { Platform, Text as NativeText, StyleSheet, type TextProps } from "react-native";

/**
 * The website's font, embedded at build time by the expo-font plugin (app.json) with every weight.
 * Android uses the family the plugin builds; iOS uses the family name written inside the font files.
 */
export function fontFamilyFor(os: string): string {
  return os === "ios" ? "Nunito Sans" : "NunitoSans";
}

export const fontFamily = fontFamilyFor(Platform.OS);

/** React Native's Text in the MARCHA font; fontWeight still picks the weight. */
export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[styles.base, style]} />;
}

const styles = StyleSheet.create({ base: { fontFamily } });
