import { router } from "expo-router";
import { Download } from "lucide-react-native";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { Body, Button, ErrorText, Screen, Title } from "@/components/ui";
import { radius, spacing, usePalette } from "@/theme";
import { installApk, UpdateFileError, type InstallerDeps } from "./installer";
import { nativeInstallerDeps } from "./installer-native";
import { useAppUpdate } from "./update-context";

type Phase = { name: "idle" } | { name: "downloading"; progress: number } | { name: "installing" } | { name: "error"; message: string };

const megabytes = (bytes: number) => `${(bytes / 1_048_576).toFixed(1).replace(".", ",")} Mo`;

function leave() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

/** Downloads the new APK, checks it and opens Android's installer. A required update has no way out. */
export function UpdateScreen({ required = false, installerDeps = nativeInstallerDeps }: { required?: boolean; installerDeps?: InstallerDeps }) {
  const palette = usePalette();
  const { release, apk } = useAppUpdate();
  const [phase, setPhase] = useState<Phase>({ name: "idle" });

  if (!release || !apk) {
    return (
      <Screen scroll={false} style={styles.center}>
        <Title>MARCHA Wallet est à jour</Title>
        <Button label="Retour" variant="secondary" onPress={leave} />
      </Screen>
    );
  }

  const start = async () => {
    setPhase({ name: "downloading", progress: 0 });
    try {
      await installApk(apk, (progress) => setPhase({ name: "downloading", progress }), installerDeps);
      setPhase({ name: "installing" });
    } catch (error) {
      setPhase({
        name: "error",
        message: error instanceof UpdateFileError
          ? "Le fichier reçu ne correspond pas à la version publiée. Réessayez."
          : "Le téléchargement a échoué. Vérifiez votre connexion et réessayez.",
      });
    }
  };

  const percent = phase.name === "downloading" ? Math.round(phase.progress * 100) : 0;

  return (
    <Screen style={styles.center}>
      <View style={[styles.badge, { backgroundColor: palette.tint }]}>
        <Download size={34} color={palette.primary} />
      </View>
      <Title style={styles.text}>{required ? "Mise à jour nécessaire" : "Nouvelle version"}</Title>
      <Body style={styles.text}>{`MARCHA Wallet ${release.versionName} est disponible (${megabytes(apk.sizeBytes)}).`}</Body>
      {required && <Body muted style={styles.text}>Cette version de l’app n’est plus prise en charge. Installez la nouvelle pour continuer.</Body>}
      {release.notes && <Body muted style={styles.text}>{release.notes}</Body>}

      {phase.name === "downloading" ? (
        <View style={styles.progressBlock}>
          <View
            accessibilityRole="progressbar"
            accessibilityValue={{ min: 0, max: 100, now: percent }}
            style={[styles.track, { backgroundColor: palette.surfaceAlt }]}
          >
            <View style={[styles.fill, { width: `${percent}%`, backgroundColor: palette.primary }]} />
          </View>
          <Text style={[styles.progressLabel, { color: palette.textMuted }]}>{`Téléchargement… ${percent} %`}</Text>
        </View>
      ) : phase.name === "installing" ? (
        <>
          <Body style={styles.text}>Android vous demande de confirmer l’installation. Si c’est la première fois, autorisez MARCHA Wallet à installer des applications, puis revenez ici.</Body>
          <Button label="Relancer l’installation" variant="secondary" onPress={() => { void start(); }} />
        </>
      ) : (
        <>
          {phase.name === "error" && <ErrorText message={phase.message} />}
          <Button label="Télécharger et installer" onPress={() => { void start(); }} />
        </>
      )}

      {!required && phase.name !== "downloading" && <Button label="Plus tard" variant="ghost" onPress={leave} />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: "center", gap: spacing.md },
  text: { textAlign: "center" },
  badge: { width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: spacing.sm },
  progressBlock: { gap: spacing.sm },
  track: { height: 10, borderRadius: radius.pill, overflow: "hidden" },
  fill: { height: "100%", borderRadius: radius.pill },
  progressLabel: { textAlign: "center", fontSize: 14 },
});
