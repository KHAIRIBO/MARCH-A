import * as SecureStore from "expo-secure-store";
import { Link, router, type Href } from "expo-router";
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Eye, EyeOff, Plus, ScanLine, Store, UserRound, type LucideIcon } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { useSession } from "@/auth/session";
import { isCashier } from "@/caisse/keypad";
import { ActivityList } from "@/components/activity-list";
import { MarchaMark } from "@/components/brand";
import { CountUpText, PressableScale } from "@/components/motion";
import { Text } from "@/components/text";
import { ErrorText } from "@/components/ui";
import { useWallet } from "@/hooks/use-wallet";
import { formatTnd } from "@/lib/money";
import { radius, spacing, usePalette } from "@/theme";
import { UpdateBanner } from "@/updates/update-banner";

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
        <Animated.View entering={FadeInDown.duration(400)} style={styles.header}>
          <View style={styles.headerLeft}>
            <MarchaMark height={34} />
            <View>
              <Text style={[styles.hello, { color: palette.textMuted }]}>Salut</Text>
              <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>{user?.firstName ?? "à vous"} 👋</Text>
            </View>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Mon profil" onPress={() => router.push("/profile")}
            style={[styles.avatar, { backgroundColor: palette.surfaceAlt }]}>
            <UserRound size={22} color={palette.text} />
          </Pressable>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(80).duration(450)} style={[styles.card, { backgroundColor: palette.hero }]}>
          <View style={[styles.cardAccent, { backgroundColor: palette.accent }]} />
          {/* The logo's orange swoosh, behind the text. */}
          <Svg style={styles.swoosh} viewBox="0 0 300 70" preserveAspectRatio="none" pointerEvents="none">
            <Path d="M-10 62 C 70 30, 150 74, 310 14" stroke={palette.warm} strokeWidth={7} strokeLinecap="round" fill="none" />
          </Svg>
          <View style={styles.cardTop}>
            <Text style={[styles.cardLabel, { color: palette.onHero }]}>Solde MARCHA</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={hidden ? "Afficher le solde" : "Masquer le solde"} onPress={toggleHidden} hitSlop={12}>
              {hidden ? <Eye size={20} color={palette.onHero} /> : <EyeOff size={20} color={palette.onHero} />}
            </Pressable>
          </View>
          {wallet ? (
            <CountUpText value={wallet.balanceTnd} format={formatTnd} hidden={hidden} mask="•••••• DT"
              style={[styles.balance, { color: palette.onHero }]} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit />
          ) : (
            <Text style={[styles.balance, { color: palette.onHero }]}>…</Text>
          )}
        </Animated.View>

        <View style={styles.actions}>
          {actions.map(({ label, href, icon: Icon }, index) => {
            const main = index === 0;
            return (
              <Animated.View key={label} entering={FadeInDown.delay(160 + index * 70).duration(400)} style={styles.actionCell}>
                <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(href)} style={styles.action}>
                  <View style={[styles.actionIcon, { backgroundColor: main ? palette.primary : palette.surface, borderColor: main ? palette.primary : palette.border }]}>
                    <Icon size={24} color={main ? palette.onPrimary : palette.primary} />
                  </View>
                  <Text style={[styles.actionLabel, { color: palette.text }]}>{label}</Text>
                </PressableScale>
              </Animated.View>
            );
          })}
        </View>

        <Animated.View entering={FadeInDown.delay(400).duration(400)}>
          <UpdateBanner />
        </Animated.View>

        {isCashier(user?.roles ?? []) && (
          <Animated.View entering={FadeInDown.delay(420).duration(400)}>
            <PressableScale accessibilityRole="button" accessibilityLabel="Mode caisse, encaisser par NFC" onPress={() => router.push("/caisse")}
              style={[styles.till, { backgroundColor: palette.surface, borderColor: palette.warm }]}>
              <View style={[styles.tillIcon, { backgroundColor: palette.warm }]}>
                <Store size={22} color={palette.onPrimary} />
              </View>
              <View style={styles.tillText}>
                <Text style={[styles.tillTitle, { color: palette.text }]}>Mode caisse</Text>
                <Text style={[styles.tillSubtitle, { color: palette.textMuted }]}>Encaisser par NFC. Votre téléphone sert aussi de badge, même sur le site.</Text>
              </View>
              <ChevronRight size={20} color={palette.textMuted} />
            </PressableScale>
          </Animated.View>
        )}

        <Animated.View entering={FadeInDown.delay(440).duration(450)} style={[styles.section, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: palette.text }]}>Activité</Text>
            <Link href="/history" style={[styles.more, { color: palette.primary }]}>Tout voir</Link>
          </View>
          <ErrorText message={error} />
          {wallet ? <ActivityList items={wallet.transactions} /> : null}
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { padding: spacing.lg, gap: spacing.xl },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.md },
  headerLeft: { flexDirection: "row", alignItems: "center", gap: spacing.md, flexShrink: 1 },
  hello: { fontSize: 15 },
  name: { fontSize: 24, fontWeight: "800" },
  avatar: { width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" },
  card: { borderRadius: radius.lg, padding: spacing.xl, paddingBottom: 56, gap: spacing.md, overflow: "hidden" },
  swoosh: { position: "absolute", left: 0, right: 0, bottom: 0, height: 64 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardLabel: { fontSize: 14, fontWeight: "600", opacity: 0.85 },
  balance: { fontSize: 38, fontWeight: "800", letterSpacing: -0.5, fontVariant: ["tabular-nums"] },
  cardAccent: { position: "absolute", right: -40, bottom: -40, width: 140, height: 140, borderRadius: 70, opacity: 0.25 },
  actions: { flexDirection: "row", justifyContent: "space-between" },
  actionCell: { flex: 1 },
  action: { alignItems: "center", gap: spacing.sm },
  actionIcon: { width: 62, height: 62, borderRadius: 20, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  actionLabel: { fontSize: 13, fontWeight: "700" },
  till: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radius.lg, borderWidth: 1.5, padding: spacing.lg },
  tillIcon: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  tillText: { flex: 1, gap: 2 },
  tillTitle: { fontSize: 16, fontWeight: "800" },
  tillSubtitle: { fontSize: 13 },
  section: { borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 18, fontWeight: "800" },
  more: { fontSize: 14, fontWeight: "700" },
});
