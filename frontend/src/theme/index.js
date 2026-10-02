// Design tokens for the EV Charging Locator.
//
// Built from the palette the app already used, so applying it is a consolidation
// rather than a rebrand. The greens below are the values found across the screens
// (most frequently #16814e and #19362c), organised into a proper ramp alongside
// the neutrals and status colours that were previously re-invented per screen.
//
// On the accent: an emerald step is included so the palette is not monochrome
// green. Used sparingly (success states, charging indicators) it gives the
// interface somewhere to go beyond one hue without leaving the family.

export const colors = {
  // Brand ramp, deepest to lightest. The middle steps are the greens the app
  // already used; the extremes fill out the range.
  brand900: "#07231a",
  brand800: "#0e2a22",
  brand700: "#12291f",
  brand600: "#16814e", // primary action
  brand500: "#1a9a5e",
  brand400: "#22b573",
  brand300: "#6fd6a0",
  brand200: "#a8e8c6",
  brand100: "#e3f7ec",
  brand50: "#f1fbf5",

  // Emerald accent, distinct from the brand green so it can signal "charging"
  // or "success" without being mistaken for a button.
  accent: "#0f9d78",
  accentBg: "#e6f7f2",

  // Ink. #19362c was the app's de-facto body colour and is kept as the primary.
  ink: "#19362c",
  inkMuted: "#41544c",
  inkSubtle: "#697a72",
  inkFaint: "#93a49c",

  // Surfaces, warm-tinted rather than pure grey: a blue-grey sits badly beside
  // a green brand ramp.
  surface: "#ffffff",
  surfaceSunken: "#f6f9f7",
  surfaceMuted: "#eef4f0",
  border: "#dfe6e1",
  borderStrong: "#c6d4cb",

  // Status. Success is the accent so it reads as part of the brand family;
  // warning and danger stay clearly distinct.
  success: "#0f9d78",
  successBg: "#e6f7f2",
  warning: "#b26a00",
  warningBg: "#fff6e5",
  danger: "#b43830",
  dangerBg: "#fdf1f0",
  info: "#2563eb",
  infoBg: "#eef4ff",
};

// A 4pt spacing scale. Every margin and padding in the app is a multiple of
// this, which is what keeps unrelated screens feeling like one product.
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
};

export const typography = {
  display: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400" },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  micro: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "500",
    letterSpacing: 0.2,
  },
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
};

// Shadows are intentionally subtle. Heavy drop shadows are the fastest way to
// make an app look dated, so these stay within one or two opacity steps.
export const shadows = {
  card: {
    shadowColor: "#0e2a22",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 2,
  },
  raised: {
    shadowColor: "#0e2a22",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 6,
  },
};

// Timing constants for the press and transition animations. Kept short: long
// easing curves are the usual reason an interface feels sluggish.
export const motion = {
  fast: 120,
  normal: 200,
  slow: 320,
};

export default { colors, spacing, typography, radii, shadows, motion };
