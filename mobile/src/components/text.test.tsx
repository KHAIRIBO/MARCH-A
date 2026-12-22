import { render, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { Text, fontFamily } from "./text";

test("draws text in the MARCHA font", async () => {
  await render(<Text>Bonjour</Text>);
  expect(fontFamily).toBe("NunitoSans");
  expect(StyleSheet.flatten(screen.getByText("Bonjour").props.style)).toMatchObject({ fontFamily: "NunitoSans" });
});

test("keeps the weight and colour a screen asks for", async () => {
  await render(<Text style={{ fontWeight: "800", color: "#123D2B" }}>Solde</Text>);
  expect(StyleSheet.flatten(screen.getByText("Solde").props.style)).toMatchObject({
    fontFamily: "NunitoSans",
    fontWeight: "800",
    color: "#123D2B",
  });
});
