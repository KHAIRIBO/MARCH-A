import { render, screen } from "@testing-library/react-native";
import { Khairi } from "./khairi";

test("Khairi is described to screen readers", async () => {
  await render(<Khairi pose="full" height={180} motion="none" />);
  expect(screen.getByLabelText("Khairi, la mascotte MARCHA")).toBeTruthy();
});

test("a message shows in Khairi's speech bubble", async () => {
  await render(<Khairi pose="bust" height={90} motion="float" message="Salut !" />);
  expect(screen.getByText("Salut !")).toBeTruthy();
  expect(screen.getByTestId("khairi-bubble")).toBeTruthy();
});

test("no message, no bubble", async () => {
  await render(<Khairi pose="bust" height={90} motion="jump" />);
  expect(screen.queryByTestId("khairi-bubble")).toBeNull();
});
