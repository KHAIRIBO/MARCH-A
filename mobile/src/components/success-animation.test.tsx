import { render, screen } from "@testing-library/react-native";
import { SuccessAnimation } from "./success-animation";

test("a success shows its title, its amount and Khairi", async () => {
  await render(<SuccessAnimation title="Paiement effectué" amount="12,500 DT" detail="MARCHA Boutique" />);
  expect(screen.getByText("Paiement effectué")).toBeTruthy();
  expect(screen.getByText("12,500 DT")).toBeTruthy();
  expect(screen.getByText("MARCHA Boutique")).toBeTruthy();
  expect(screen.getByLabelText("Khairi, la mascotte MARCHA")).toBeTruthy();
});
