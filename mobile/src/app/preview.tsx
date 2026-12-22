// TEMPORARY visual check (not committed): real screens with sample data. /preview?s=login|register|home|empty|success|caisse
import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { SessionContext } from "@/auth/session";
import { CaisseScreen } from "@/caisse/caisse-screen";
import { SuccessAnimation } from "@/components/success-animation";
import { Button, Screen } from "@/components/ui";
import Login from "./login";
import Register from "./register";
import Home from "./(app)/index";

const now = Date.now();
const tx = (id: string, type: string, amountTnd: number, minutes: number, counterpartName: string | null = null) => ({
  id, type, amountTnd, balanceAfterTnd: 0, reference: null, createdAt: new Date(now - minutes * 60000).toISOString(), counterpartName, description: null,
});

export default function Preview() {
  const { s = "home" } = useLocalSearchParams<{ s?: string }>();
  const empty = s === "empty";
  const api = {
    get: async (path: string) => {
      if (path.startsWith("/api/customer/wallet")) {
        return { balanceTnd: empty ? 20 : 1284.75, accountNumber: "7012345678", nextBefore: null, transactions: empty ? [] : [
          tx("1", "pos_payment", -18.5, 12), tx("2", "transfer_in", 25, 95, "Sana"), tx("3", "recharge_code", 50, 600), tx("4", "signup_bonus", 20, 3000),
        ] };
      }
      if (path === "/api/employee/pay-point") return { token: "payPointToken_abcdefghijklmnop", path: "/payer/e/payPointToken_abcdefghijklmnop" };
      throw new Error(path);
    },
    post: async () => { throw new Error("preview"); },
  };
  const session = {
    status: s === "login" || s === "register" ? "signedOut" : "signedIn",
    user: { id: "u", email: "amel@example.com", firstName: "Amel", lastName: "B", roles: ["customer", "employee"] },
    signedInByPassword: true, api, login: async () => undefined, register: async () => ({ confirmationRequired: true }), logout: async () => undefined, retry: () => undefined,
  } as never;
  let screen;
  if (s === "login") screen = <Login />;
  else if (s === "register") screen = <Register />;
  else if (s === "caisse") screen = <CaisseScreen />;
  else if (s === "success") screen = (
    <Screen>
      <SuccessAnimation title="Paiement effectué" amount="18,500 DT" detail="MARCHA Boutique · Amel" />
      <Button label="Voir le reçu" onPress={() => undefined} />
    </Screen>
  );
  else screen = <Home />;
  // A phone-sized frame: Edge on Windows will not make a window narrower than about 500 px.
  return <View style={{ width: 390, height: 844, overflow: "hidden" }}><SessionContext.Provider value={session}>{screen}</SessionContext.Provider></View>;
}
