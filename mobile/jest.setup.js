// Reanimated in tests: its official mock (animations jump straight to their end value).
jest.mock("react-native-reanimated", () => require("react-native-reanimated/mock"));

// Icons are decorative, and lucide ships ESM that Jest does not load: any icon renders an empty view.
jest.mock("lucide-react-native", () => {
  const React = require("react");
  const { View } = require("react-native");
  return new Proxy(
    { __esModule: true },
    { get: (target, name) => (name in target ? target[name] : () => React.createElement(View, { testID: `icon-${String(name)}` })) },
  );
});
