import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { AuthHeading } from "@/components/auth-heading";
import { Text } from "@/components/text";
import { Button, ErrorText, Field, Screen } from "@/components/ui";
import { errorMessage } from "@/lib/errors";
import { spacing, usePalette } from "@/theme";

export default function Login() {
  const { status, login } = useSession();
  const palette = usePalette();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (status === "signedIn") return <Redirect href="/" />;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
    } catch (reason) {
      setError(errorMessage(reason instanceof ApiError ? reason.code : undefined));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen style={styles.screen}>
      <Animated.View entering={FadeIn.duration(300)} style={styles.form}>
        <AuthHeading title="Connexion" subtitle="Le même compte que sur le site MARCHA." />
        <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
        <ErrorText message={error} />
        <Button label="Se connecter" onPress={submit} loading={busy} disabled={!email || !password} />
        <View style={styles.signup}>
          <Text style={[styles.signupText, { color: palette.textMuted }]}>Pas encore de compte ?</Text>
          <Link href="/register" style={[styles.link, { color: palette.primary }]}>Créer un compte</Link>
        </View>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: spacing.xl, paddingHorizontal: spacing.xl - 4 },
  form: { gap: spacing.lg },
  signup: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: spacing.sm },
  signupText: { fontSize: 14 },
  link: { fontSize: 14, fontWeight: "800", paddingVertical: spacing.sm },
});
