// The MARCHA cart mark.
import { Image } from "react-native";

const mark = { source: require("../../assets/images/marcha-mark.png"), ratio: 908 / 487 };

/** The cart alone (transparent), for headers. */
export function MarchaMark({ height }: { height: number }) {
  return <Image source={mark.source} style={{ height, width: Math.round(height * mark.ratio) }} resizeMode="contain"
    accessible accessibilityRole="image" accessibilityLabel="MARCHA" />;
}
