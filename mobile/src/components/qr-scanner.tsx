import { CameraView, useCameraPermissions } from "expo-camera";
import { useRef, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { Body, Button } from "@/components/ui";
import { linkHosts } from "@/config";
import { parseMarchaLink, type MarchaLink } from "@/lib/links";
import { radius, spacing, usePalette } from "@/theme";

/** Camera that reports the first MARCHA QR code (badge or receive screen). */
export function QrScanner({ onLink }: { onLink: (link: MarchaLink) => void }) {
  const palette = usePalette();
  const [permission, requestPermission] = useCameraPermissions();
  const [hint, setHint] = useState<string | null>(null);
  const handled = useRef(false);

  if (!permission) return <ActivityIndicator color={palette.primary} />;
  if (!permission.granted) {
    return (
      <View style={styles.permission}>
        <Body muted>Autorisez la caméra pour scanner un QR code MARCHA.</Body>
        {permission.canAskAgain
          ? <Button label="Autoriser la caméra" onPress={() => void requestPermission()} />
          : <Button label="Ouvrir les réglages" variant="secondary" onPress={() => void Linking.openSettings()} />}
      </View>
    );
  }

  return (
    <View>
      <View style={[styles.frame, { borderColor: palette.border }]}>
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={({ data }) => {
            if (handled.current) return;
            const link = parseMarchaLink(data, linkHosts);
            if (!link) {
              setHint("Ce QR code n'est pas un QR code MARCHA.");
              return;
            }
            handled.current = true;
            onLink(link);
          }}
        />
        <View style={[styles.viewfinder, { borderColor: palette.onHero }]} />
      </View>
      <Text style={[styles.hint, { color: hint ? palette.danger : palette.textMuted }]} accessibilityLiveRegion="polite">
        {hint ?? "Placez le QR code dans le cadre."}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  permission: { gap: spacing.md },
  frame: { aspectRatio: 1, borderRadius: radius.lg, overflow: "hidden", borderWidth: 1, alignItems: "center", justifyContent: "center" },
  viewfinder: { width: "62%", aspectRatio: 1, borderWidth: 3, borderRadius: radius.md },
  hint: { marginTop: spacing.sm, textAlign: "center", fontSize: 14 },
});
