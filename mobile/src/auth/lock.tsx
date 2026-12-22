import * as LocalAuthentication from "expo-local-authentication";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react-native";
import { AppState, StyleSheet, View } from "react-native";
import { MarchaMark } from "@/components/brand";
import { Text } from "@/components/text";
import { Button } from "@/components/ui";
import { spacing, usePalette } from "@/theme";

const relockAfterMs = 5 * 60 * 1000;

/**
 * Asks for the phone's fingerprint, face or screen-lock code.
 * Returns true when the phone has no lock at all: the app cannot ask for more than the phone has.
 */
export async function confirmWithDevice(reason: string): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({ promptMessage: reason, cancelLabel: "Annuler" });
  if (result.success) return true;
  return result.error === "not_enrolled" || result.error === "passcode_not_set" || result.error === "not_available";
}

/**
 * Covers the app on start and after 5 minutes in the background. Mount it only while signed in:
 * it starts locked, unless startUnlocked (the user just typed their password).
 * The screens stay mounted underneath, so unlocking returns to where the user was.
 */
export function AppLock({ startUnlocked, children }: { startUnlocked: boolean; children: ReactNode }) {
  const palette = usePalette();
  const [locked, setLocked] = useState(!startUnlocked);
  const [busy, setBusy] = useState(false);
  const backgroundSince = useRef<number | null>(null);

  const unlock = async () => {
    setBusy(true);
    try {
      if (await confirmWithDevice("Déverrouiller MARCHA Wallet")) setLocked(false);
    } finally {
      setBusy(false);
    }
  };

  // Ask once when the lock appears on start.
  useEffect(() => {
    if (startUnlocked) return;
    let cancelled = false;
    confirmWithDevice("Déverrouiller MARCHA Wallet").then((ok) => { if (ok && !cancelled) setLocked(false); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [startUnlocked]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") backgroundSince.current = Date.now();
      if (state === "active" && backgroundSince.current !== null) {
        if (Date.now() - backgroundSince.current > relockAfterMs) setLocked(true);
        backgroundSince.current = null;
      }
    });
    return () => subscription.remove();
  }, []);

  return (
    <View style={styles.fill}>
      {children}
      {locked && (
        <View style={[StyleSheet.absoluteFill, styles.lock, { backgroundColor: palette.background }]} accessibilityViewIsModal>
          <MarchaMark height={44} />
          <View style={[styles.badge, { backgroundColor: palette.tint }]}>
            <LockKeyhole size={28} color={palette.primary} />
          </View>
          <Text style={[styles.brand, { color: palette.text }]}>MARCHA Wallet</Text>
          <Text style={[styles.text, { color: palette.textMuted }]}>Votre portefeuille est verrouillé.</Text>
          <View style={styles.action}>
            <Button label="Déverrouiller" onPress={unlock} loading={busy} />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lock: { alignItems: "center", justifyContent: "center", gap: spacing.lg, padding: spacing.xl },
  badge: { width: 64, height: 64, borderRadius: 32, alignItems: "center", justifyContent: "center", marginTop: spacing.lg },
  brand: { fontSize: 22, fontWeight: "800" },
  text: { fontSize: 15 },
  action: { alignSelf: "stretch" },
});
