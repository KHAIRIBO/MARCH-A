import { render, screen } from "@testing-library/react-native";
import { ActivityList } from "./activity-list";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

test("an empty history says where the first purchase will appear, without the mascot", async () => {
  await render(<ActivityList items={[]} />);
  expect(screen.getByText("Ton premier achat apparaîtra ici")).toBeTruthy();
  expect(screen.queryByLabelText("Khairi, la mascotte MARCHA")).toBeNull();
  expect(screen.getByTestId("icon-ReceiptText")).toBeTruthy();
});
