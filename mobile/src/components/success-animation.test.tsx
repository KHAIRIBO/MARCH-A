import { render, screen } from "@testing-library/react-native";
import { SuccessAnimation } from "./success-animation";

test("a success shows its title, its amount, a small Khairi and a thank-you", async () => {
  await render(<SuccessAnimation title="Paiement effectué" amount="12,500 DT" detail="MARCHA Boutique" />);
  expect(screen.getByText("Paiement effectué")).toBeTruthy();
  expect(screen.getByText("12,500 DT")).toBeTruthy();
  expect(screen.getByText("MARCHA Boutique")).toBeTruthy();
  expect(screen.getByLabelText("Khairi, la mascotte MARCHA")).toBeTruthy();
  expect(screen.getByText("Merci !")).toBeTruthy();
});

test("a success is calm: no confetti", async () => {
  await render(<SuccessAnimation title="Paiement effectué" amount="12,500 DT" />);
  expect(screen.queryAllByTestId("confetti-piece")).toHaveLength(0);
});
