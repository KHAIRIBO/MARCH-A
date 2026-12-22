import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Text, fontFamily, fontFamilyFor } from "./text";

test("the MARCHA font is named as each system knows it", () => {
  // Android: the family the expo-font plugin builds. iPhone: the family written in the font files.
  expect(fontFamilyFor("android")).toBe("NunitoSans");
  expect(fontFamilyFor("ios")).toBe("Nunito Sans");
});

test("draws text in the MARCHA font", async () => {
  await render(<Text>Bonjour</Text>);
  expect(StyleSheet.flatten(screen.getByText("Bonjour").props.style)).toMatchObject({ fontFamily });
});

test("keeps the weight and colour a screen asks for", async () => {
  await render(<Text style={{ fontWeight: "800", color: "#123D2B" }}>Solde</Text>);
  expect(StyleSheet.flatten(screen.getByText("Solde").props.style)).toMatchObject({
    fontFamily,
    fontWeight: "800",
    color: "#123D2B",
  });
});
