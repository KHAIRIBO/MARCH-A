import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppLock } from "@/auth/lock";
import { SessionProvider, useSession } from "@/auth/session";
import { usePayBadge } from "@/caisse/use-pay-badge";
import { UpdateProvider, useAppUpdate } from "@/updates/update-context";
import { UpdateScreen } from "@/updates/update-screen";

function Navigator() {
  // Signing in with the password unlocks the app; a resumed session asks for the fingerprint.
  const { status, signedInByPassword } = useSession();
  const update = useAppUpdate();
  // An employee’s phone is also their NFC pay badge, even while they use the website.
  usePayBadge();
  // A version below the published minimum must update before anything else.
  if (update.status === "required") return <UpdateScreen required />;
  const stack = <Stack screenOptions={{ headerShown: false }} />;
  if (status !== "signedIn") return stack;
  return <AppLock startUnlocked={signedInByPassword}>{stack}</AppLock>;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <UpdateProvider>
          <StatusBar style="auto" />
          <Navigator />
        </UpdateProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
