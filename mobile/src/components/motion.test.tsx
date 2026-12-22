import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Text } from "./text";
import { Confetti, CountUpText, Floating, PressableScale } from "./motion";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("react-native-reanimated/mock"),
  useReducedMotion: jest.fn(() => false),
}));

const reduceMotion = (on: boolean) => jest.mocked(useReducedMotion).mockReturnValue(on);
const format = (value: number) => `${value.toFixed(3)} DT`;

afterEach(() => {
  jest.useRealTimers();
  reduceMotion(false);
});

test("with reduce motion the balance shows its final value at once", async () => {
  reduceMotion(true);
  await render(<CountUpText value={12.5} format={format} />);
  expect(screen.getByText("12.500 DT")).toBeTruthy();
});

test("the balance counts up and ends on the exact value", async () => {
  jest.useFakeTimers();
  await render(<CountUpText value={12.5} format={format} />);
  await act(async () => {
    jest.advanceTimersByTime(1000);
  });
  expect(screen.getByText("12.500 DT")).toBeTruthy();
});

test("a hidden balance never shows digits, even while counting", async () => {
  jest.useFakeTimers();
  await render(<CountUpText value={12.5} format={format} hidden mask="•••••• DT" />);
  await act(async () => {
    jest.advanceTimersByTime(200);
  });
  expect(screen.getByText("•••••• DT")).toBeTruthy();
  expect(screen.queryByText(/\d/)).toBeNull();
});

test("the screen reader hears the final amount, not every step", async () => {
  await render(<CountUpText value={12.5} format={format} />);
  expect(screen.getByLabelText("12.500 DT")).toBeTruthy();
});

test("no confetti with reduce motion", async () => {
  reduceMotion(true);
  await render(<Confetti count={12} />);
  expect(screen.queryAllByTestId("confetti-piece")).toHaveLength(0);
});

test("confetti draws its pieces", async () => {
  await render(<Confetti count={12} />);
  expect(screen.getAllByTestId("confetti-piece")).toHaveLength(12);
});

test("a pressable that shrinks still presses", async () => {
  const onPress = jest.fn();
  await render(
    <PressableScale accessibilityRole="button" onPress={onPress}>
      <Text>Payer</Text>
    </PressableScale>,
  );
  await fireEvent.press(screen.getByRole("button"));
  expect(onPress).toHaveBeenCalledTimes(1);
});

test("floating content is shown", async () => {
  await render(
    <Floating>
      <Text>Khairi</Text>
    </Floating>,
  );
  expect(screen.getByText("Khairi")).toBeTruthy();
});
