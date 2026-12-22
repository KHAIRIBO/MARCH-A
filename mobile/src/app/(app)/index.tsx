import * as SecureStore from "expo-secure-store";
import { Link, router, type Href } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, Eye, EyeOff, Plus, ScanLine, UserRound, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "@/components/text";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/auth/session";
import { ActivityList } from "@/components/activity-list";
import { ErrorText } from "@/components/ui";
import { useWallet } from "@/hooks/use-wallet";
import { formatTnd } from "@/lib/money";
import { radius, spacing, usePalette } from "@/theme";

const hideKey = "marcha.hideBalance";

const actions: { label: string; href: Href; icon: LucideIcon }[] = [
  { label: "Payer", href: "/pay", icon: ScanLine },
  { label: "Recevoir", href: "/receive", icon: ArrowDownLeft },
  { label: "Envoyer", href: "/send", icon: ArrowUpRight },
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

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: palette.background }]}>
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.primary} />}>
        <View style={styles.header}>
          <View>
            <Text style={[styles.hello, { color: palette.textMuted }]}>Salut</Text>
            <Text style={[styles.name, { color: palette.text }]}>{user?.firstName ?? "à vous"} 👋</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Mon profil" onPress={() => router.push("/profile")}
            style={[styles.avatar, { backgroundColor: palette.surfaceAlt }]}>
            <UserRound size={22} color={palette.text} />
          </Pressable>
        </View>

        <View style={[styles.card, { backgroundColor: palette.hero }]}>
          <View style={styles.cardTop}>
            <Text style={[styles.cardLabel, { color: palette.onHero }]}>Solde MARCHA</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "Afficher le solde" : "Masquer le solde"} onPress={toggleHidden} hitSlop={12}>
              {hidden ? <Eye size={20} color={palette.onHero} /> : <EyeOff size={20} color={palette.onHero} />}
            </Pressable>
          </View>
          <Text style={[styles.balance, { color: palette.onHero }]} accessibilityLiveRegion="polite">
            {wallet ? (hidden ? "•••••• DT" : formatTnd(wallet.balanceTnd)) : "…"}
          </Text>
          <View style={[styles.cardAccent, { backgroundColor: palette.accent }]} />
        </View>

        <View style={styles.actions}>
          {actions.map(({ label, href, icon: Icon }) => (
            <Pressable key={label} accessibilityRole="button" onPress={() => router.push(href)} style={styles.action}>
              {({ pressed }) => (
                <>
                  <View style={[styles.actionIcon, { backgroundColor: pressed ? palette.primary : palette.surface, borderColor: palette.border }]}>
                    <Icon size={24} color={pressed ? palette.onPrimary : palette.primary} />
                  </View>
                  <Text style={[styles.actionLabel, { color: palette.text }]}>{label}</Text>
                </>
              )}
            </Pressable>
          ))}
        </View>

        <View style={[styles.section, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Activité</Text>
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
  content: { padding: spacing.lg, gap: spacing.xl },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  hello: { fontSize: 15 },
  name: { fontSize: 24, fontWeight: "800" },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: radius.lg, padding: spacing.xl, gap: spacing.md, overflow: "hidden" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardLabel: { fontSize: 14, fontWeight: "600", opacity: 0.85 },
  balance: { fontSize: 38, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  cardAccent: { position: "absolute", right: -40, bottom: -40, width: 140, height: 140, borderRadius: 70, opacity: 0.25 },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  action: { alignItems: "center", gap: spacing.sm, flex: 1 },
  actionIcon: { width: 62, height: 62, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  actionLabel: { fontSize: 13, fontWeight: "700" },
  section: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  more: { fontSize: 14, fontWeight: "700" },
});
