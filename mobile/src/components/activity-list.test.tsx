import { render, screen } from "@testing-library/react-native";
import { ActivityList } from "./activity-list";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

test("an empty history shows Khairi and where the first purchase will appear", async () => {
  await render(<ActivityList items={[]} />);
  expect(screen.getByLabelText("Khairi, la mascotte MARCHA")).toBeTruthy();
  expect(screen.getByText("Ton premier achat apparaîtra ici")).toBeTruthy();
});
