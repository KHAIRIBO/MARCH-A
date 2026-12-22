import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { StyleSheet } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { ApiError } from "@/api/client";
import { useSession } from "@/auth/session";
import { LogoCard } from "@/components/brand";
import { Khairi } from "@/components/khairi";
import { Body, Button, ErrorText, Field, Screen } from "@/components/ui";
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
      <Animated.View entering={FadeInDown.duration(450)}>
        <LogoCard height={132} />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(90).duration(450)}>
        <Khairi pose="full" height={150} motion="float" message="Salut ! Connecte-toi avec ton compte MARCHA" />
      </Animated.View>
      <Animated.View entering={FadeInDown.delay(180).duration(450)} style={styles.form}>
        <Body muted>Le même compte que sur le site MARCHA.</Body>
        <Field label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="emailAddress" />
        <Field label="Mot de passe" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={submit} />
        <ErrorText message={error} />
        <Button label="Se connecter" onPress={submit} loading={busy} disabled={!email || !password} />
        <Link href="/register" style={[styles.link, { color: palette.primary }]}>Créer un compte</Link>
      </Animated.View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { paddingTop: spacing.xl },
  form: { gap: spacing.lg },
  link: { textAlign: "center", fontSize: 15, fontWeight: "700", paddingVertical: spacing.sm },
});
