import { Text as NativeText, StyleSheet, type TextProps } from "react-native";

/** The website's font, embedded at build time by the expo-font plugin (app.json) as one family with every weight. */
export const fontFamily = "NunitoSans";

/** React Native's Text in the MARCHA font; fontWeight still picks the weight. */
export function Text({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[styles.base, style]} />;
}

const styles = StyleSheet.create({ base: { fontFamily } });
