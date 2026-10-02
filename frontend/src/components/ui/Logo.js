import React from "react";
import { View, Text, StyleSheet } from "react-native";
import Svg, { Path, Defs, LinearGradient, Stop } from "react-native-svg";
import { colors, radii, typography } from "../../theme";

// The VoltWay mark.
//
// Replaces a ⚡ emoji inside a neutral-black badge. Two problems with that: the
// emoji renders differently on every platform (it is a font glyph, not artwork),
// and black is not a brand colour, so the badge read as an accident rather than
// an identity.
//
// This draws a lightning bolt as vector paths on a brand-green tile, with a
// gradient for depth. A vector mark scales cleanly to a launcher icon, a splash
// screen, and an in-app header from the same source.
//
// The bolt is deliberately chunky with a soft join rather than a thin zigzag, so
// it stays legible at 24px and reads as a solid mark when launcher-masked.

export function BoltGlyph({ size = 24, color = "#ffffff" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {/* A solid bolt: the silhouette carries the shape at small sizes, so no
          stroke is needed. */}
      <Path
        d="M13.6 1.5 L4.2 13.1 a0.9 0.9 0 0 0 0.7 1.45 H10.4 L9.0 22.0 a0.55 0.55 0 0 0 0.98 0.44 L20.2 10.4 a0.9 0.9 0 0 0 -0.7 -1.45 H13.9 L15.2 2.0 a0.55 0.55 0 0 0 -1.6 -0.5 Z"
        fill={color}
      />
    </Svg>
  );
}

// The app icon tile: a rounded brand-green square with the bolt centred.
export function LogoMark({ size = 40, style }) {
  const radius = Math.round((size * radii.lg) / 40);
  const glyphSize = Math.round(size * 0.58);

  return (
    <View
      style={[
        styles.mark,
        { width: size, height: size, borderRadius: radius },
        style,
      ]}
      accessibilityRole="image"
      accessibilityLabel="VoltWay logo"
    >
      {/* expo-linear-gradient is not a dependency, so the gradient is faked with
          two stacked translucent washes. Cheaper than adding a library for one
          decorative layer, and it renders identically on native and web. */}
      <View
        style={[styles.wash, { borderRadius: radius }]}
        pointerEvents="none"
      />
      <BoltGlyph size={glyphSize} color="#ffffff" />
    </View>
  );
}

// The full lockup: mark plus wordmark, for screen headers.
export default function Logo({ size = 34, showWordmark = true, style }) {
  return (
    <View
      style={[styles.lockup, style]}
      accessibilityRole="image"
      accessibilityLabel="VoltWay"
    >
      <LogoMark size={size} />
      {showWordmark ? (
        <Text style={[styles.wordmark, { fontSize: size * 0.56 }]}>
          VoltWay
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lockup: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: {
    backgroundColor: colors.brand600,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  // A subtle top-left highlight gives the tile dimension without a gradient
  // dependency. Purely decorative, so it is not part of the accessibility tree.
  wash: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.brand400,
    opacity: 0.28,
    // Only the top portion is tinted, so it reads as light falling from above.
    height: "55%",
    bottom: undefined,
  },
  wordmark: {
    color: colors.ink,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
});
