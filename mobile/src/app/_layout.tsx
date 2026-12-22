import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppLock } from "@/auth/lock";
import { SessionProvider, useSession } from "@/auth/session";

function Navigator() {
  // Signing in with the password unlocks the app; a resumed session asks for the fingerprint.
  const { status, signedInByPassword } = useSession();
  const stack = <Stack screenOptions={{ headerShown: false }} />;
  if (status !== "signedIn") return stack;
  return <AppLock startUnlocked={signedInByPassword}>{stack}</AppLock>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="auto" />
        <Navigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
