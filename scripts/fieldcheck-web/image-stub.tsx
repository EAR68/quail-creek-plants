import { Image as RNImage, type ImageStyle, type StyleProp } from "react-native";

/** Stand-in for expo-image in the Field check web harness. */
export function Image(props: { source?: { uri?: string }; style?: StyleProp<ImageStyle>; onError?: () => void }) {
  return <RNImage source={props.source} style={props.style} />;
}
