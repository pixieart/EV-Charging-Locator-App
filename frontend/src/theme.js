// Design tokens for the whole app.
//
// Before this existed, every screen invented its own values: three different
// "dark" colours (#0e2a22, #0f172a, #19362c), two button colours, and radii
// ranging from 8 to 20. That inconsistency is what makes an app feel dated —
// not any single screen, but the absence of a shared visual language.
//
// Screens should import from here rather than hard-coding values, so a change to
// the palette or spacing propagates everywhere.

// ---------------------------------------------------------------------------
// Colour
// ---------------------------------------------------------------------------
// A single green ramp anchors the brand; neutrals are warm-tinted rather than
// pure grey so they sit well beside it.
export const colors = {
  // Brand ramp, darkest to lightest.
  brand900: "#07241a",
  brand800: "#0e2a22",
  brand700: "#134232",
  brand600: "#16814e",
  brand500: "#1ca85e",
  brand400: "#3fca7f",
  brand300: "#7fe0ab",
  brand200: "#b8f0d0",
  brand100: "#e3f9ec",

  // Neutrals.
  ink: "#0d1f19",
  inkMuted: "#41544c",
  inkSubtle: "#6b8078",
  inkFaint: "#9aada5",

  surface: "#ffffff",
  surfaceSunken: "#f6f9f7",
  surfaceRaised: "#ffffff",

  border: "#e2eae5",
  borderStrong: "#cfdcd5",

  // Status. Kept distinct from the brand green so success reads as its own
  // signal rather than blending into the primary action colour.
  success: "#15803d",
  successBg: "#eefbf3",
  successBorder: "#b7e4c7",

  warning: "#92600e",
  warningBg: "#fff8e8",
  warningBorder: "#f0d69a",

  danger: "#b3261e",
  dangerBg: "#fdf0ef",
  dangerBorder: "#f2c0bc",

  info: "#1e5fa8",
  infoBg: "#eef4fd",
  infoBorder: "#bcd4f0",

  // Overlays.
  scrim: "rgba(7, 36, 26, 0.45)",
  skeleton: "#eef3f0",
};

// ---------------------------------------------------------------------------
// Spacing
// ---------------------------------------------------------------------------
// A 4-point scale. Using named steps rather than arbitrary numbers is what keeps
// vertical rhythm consistent between screens.
export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 44,
};

// ---------------------------------------------------------------------------
// Typography
// ---------------------------------------------------------------------------
// Sizes paired with line heights and weights so text blocks compose predictably.
// The scale is deliberately compact: four sizes cover almost every case.
export const typography = {
  display: {
    fontSize: 32,
    lineHeight: 38,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  heading: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    letterSpacing: -0.1,
  },
  body: { fontSize: 15, lineHeight: 22, fontWeight: "400" },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
  micro: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
};

// ---------------------------------------------------------------------------
// Radii
// ---------------------------------------------------------------------------
export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
};

// ---------------------------------------------------------------------------
// Elevation
// ---------------------------------------------------------------------------
// Two levels only. Modern interfaces use shadow to suggest layering, not
// decoration, so a card is either resting on the page or lifted above it.
export const shadows = {
  // Resting card.
  card: {
    shadowColor: "#0a2a1e",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  // Lifted: modals, pressed states, floating actions.
  lifted: {
    shadowColor: "#0a2a1e",
    shadowOpacity: 0.12,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
};

// ---------------------------------------------------------------------------
// Motion
// ---------------------------------------------------------------------------
// Short durations with a natural ease. Anything longer feels sluggish on a
// phone; anything linear feels mechanical.
export const motion = {
  fast: 120,
  normal: 200,
  slow: 320,
  easing: "cubic-bezier(0.32, 0.72, 0, 1)",
};

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
// The app is mobile-first. On a wide screen (web, tablet) content is centred and
// capped rather than stretched edge to edge, which is what made the original
// login form read as a desktop page.
export const layout = {
  contentMaxWidth: 420,
  screenPadding: spacing.xl,
};

export default { colors, spacing, typography, radii, shadows, motion, layout };
