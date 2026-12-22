import * as SecureStore from "expo-secure-store";
import { Link, router, type Href } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Eye, EyeOff, Plus, ScanLine, Store, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/auth/session";
import { isCashier } from "@/caisse/keypad";
import { ActivityList } from "@/components/activity-list";
import { MarchaMark } from "@/components/brand";
import { CountUpText, PressableScale } from "@/components/motion";
import { Text } from "@/components/text";
import { ErrorText } from "@/components/ui";
import { useWallet } from "@/hooks/use-wallet";
import { maskedAccountNumber } from "@/lib/account-number";
import { formatTnd } from "@/lib/money";
import { canActAsBadge } from "@/nfc/nfc";
import { radius, spacing, usePalette } from "@/theme";
import { UpdateBanner } from "@/updates/update-banner";

const hideKey = "marcha.hideBalance";

const actions: { label: string; href: Href; icon: LucideIcon }[] = [
  { label: "Payer", href: "/pay", icon: ScanLine },
  { label: "Envoyer", href: "/send", icon: ArrowUpRight },
  { label: "Recevoir", href: "/receive", icon: ArrowDownLeft },
  { label: "Recharger", href: "/recharge", icon: Plus },
];

export default function Home() {
  const palette = usePalette();
  const { user } = useSession();
  const { wallet, error, refreshing, refresh } = useWallet(20000, 8);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(hideKey).then((value) => setHidden(value === "1")).catch(() => undefined);
  }, []);
  const toggleHidden = () => {
    setHidden((value) => {
      void SecureStore.setItemAsync(hideKey, value ? "0" : "1");
      return !value;
    });
  };

  const firstName = user?.firstName ?? "";
  return (
    <SafeAreaView edges={["top"]} style={[styles.fill, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.primary} />}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Mon profil" onPress={() => router.push("/profile")} style={styles.who}>
            <View style={[styles.avatar, { backgroundColor: palette.tint }]}>
              <Text style={[styles.initial, { color: palette.primary }]}>{(firstName[0] ?? "M").toUpperCase()}</Text>
            </View>
            <View style={styles.whoText}>
              <Text style={[styles.hello, { color: palette.textMuted }]}>Bonjour</Text>
              <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>{firstName || "à vous"}</Text>
            </View>
          </Pressable>
          <MarchaMark height={26} />
        </View>

        <Animated.View entering={FadeIn.duration(300)}>
          <View style={styles.balanceTop}>
            <Text style={[styles.balanceLabel, { color: palette.textMuted }]}>Solde disponible</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "Afficher le solde" : "Masquer le solde"} onPress={toggleHidden} hitSlop={12}>
              {hidden ? <EyeOff size={18} color={palette.textMuted} /> : <Eye size={18} color={palette.textMuted} />}
            </Pressable>
          </View>
          {wallet ? (
            <CountUpText value={wallet.balanceTnd} format={formatTnd} hidden={hidden} mask="•••••• DT"
              style={[styles.balance, { color: palette.text }]} numberOfLines={1} adjustsFontSizeToFit />
          ) : (
            <Text style={[styles.balance, { color: palette.text }]}>…</Text>
          )}
          {wallet?.accountNumber ? (
            <Text style={[styles.account, { color: palette.textMuted }]}>{`Compte MARCHA ${maskedAccountNumber(wallet.accountNumber)}`}</Text>
          ) : null}
        </Animated.View>

        <View style={styles.actions}>
          {actions.map(({ label, href, icon: Icon }, index) => {
            const main = index === 0;
            return (
              <PressableScale key={label} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(href)} style={styles.action}>
                <View style={[styles.actionIcon, { backgroundColor: main ? palette.primary : palette.tint }]}>
                  <Icon size={24} color={main ? palette.onPrimary : palette.primary} />
                </View>
                <Text style={[styles.actionLabel, { color: palette.text }]}>{label}</Text>
              </PressableScale>
            );
          })}
        </View>

        <UpdateBanner />

        {isCashier(user?.roles ?? []) && (
          <PressableScale accessibilityRole="button" accessibilityLabel="Mode caisse, encaisser par NFC" onPress={() => router.push("/caisse")}
            style={[styles.till, { backgroundColor: palette.surface, borderColor: palette.border }]}>
            <View style={[styles.tillIcon, { backgroundColor: palette.tint }]}>
              <Store size={20} color={palette.primary} />
            </View>
            <View style={styles.tillText}>
              <Text style={[styles.tillTitle, { color: palette.text }]}>Mode caisse</Text>
              <Text style={[styles.tillSubtitle, { color: palette.textMuted }]}>{canActAsBadge() ? "Votre téléphone sert aussi de badge NFC, même sur le site." : "Encaissez avec le QR code de la caisse."}</Text>
            </View>
            <ChevronRight size={20} color={palette.textMuted} />
          </PressableScale>
        )}

        <View>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={[styles.sectionTitle, { color: palette.text }]}>Activité récente</Text>
            <Link href="/history" style={[styles.more, { color: palette.primary }]}>Tout voir</Link>
          </View>
          <ErrorText message={error} />
          {wallet ? <ActivityList items={wallet.transactions} /> : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.xl - 4, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.xl },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  who: { flexDirection: "row", alignItems: "center", gap: spacing.md - 2, flexShrink: 1 },
  whoText: { flexShrink: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  initial: { fontSize: 16, fontWeight: "800" },
  hello: { fontSize: 12 },
  name: { fontSize: 16, fontWeight: "800" },
  balanceTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  balanceLabel: { fontSize: 13, fontWeight: "600" },
  balance: { fontSize: 38, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"], marginTop: 4 },
  account: { fontSize: 12, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  action: { alignItems: "center", gap: spacing.sm, width: 72 },
  actionIcon: { width: 56, height: 56, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  actionLabel: { fontSize: 13, fontWeight: "700" },
  till: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.lg, borderWidth: 1, padding: 14 },
  tillIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  tillText: { flex: 1, gap: 2 },
  tillTitle: { fontSize: 14, fontWeight: "800" },
  tillSubtitle: { fontSize: 12 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  more: { fontSize: 13, fontWeight: "700" },
});
