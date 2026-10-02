import React from "react";
import {
  Pressable,
  Text,
  ActivityIndicator,
  StyleSheet,
  View,
} from "react-native";
import { colors, spacing, typography, radii, shadows, motion } from "../../theme";

// The app's primary action control.
//
// Why this is a component rather than styles repeated per screen: the original
// buttons had no focus state, no consistent disabled treatment, and used an
// underline for secondary actions. Centralising it means every button in the app
// gains a press animation, an accessible label, and a spinner in one place.

export default function Button({
  label,
  onPress,
  variant = "primary",
  size = "large",
  loading = false,
  disabled = false,
  icon = null,
  fullWidth = true,
  accessibilityHint,
  style,
}) {
  const isDisabled = disabled || loading;

  // Styles per variant. Secondary and ghost exist so a screen never needs an
  // underlined text link as its only alternative to a filled button.
  const variantStyle =
    {
      primary: styles.primary,
      secondary: styles.secondary,
      ghost: styles.ghost,
      danger: styles.danger,
    }[variant] || styles.primary;

  const variantTextStyle =
    {
      primary: styles.primaryText,
      secondary: styles.secondaryText,
      ghost: styles.ghostText,
      danger: styles.dangerText,
    }[variant] || styles.primaryText;

  const sizeStyle = size === "small" ? styles.small : styles.large;
  const sizeTextStyle = size === "small" ? styles.smallText : styles.largeText;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      style={({ pressed, hovered, focused }) => [
        styles.base,
        sizeStyle,
        variantStyle,
        fullWidth && styles.fullWidth,
        hovered && !isDisabled && styles.hovered,
        focused && !isDisabled && styles.focused,
        pressed && !isDisabled && styles.pressed,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === "primary" || variant === "danger"
              ? "#fff"
              : colors.brand600
          }
        />
      ) : (
        <View style={styles.content}>
          {icon ? (
            <Text style={[styles.icon, sizeTextStyle, variantTextStyle]}>
              {icon}
            </Text>
          ) : null}
          <Text
            style={[styles.label, sizeTextStyle, variantTextStyle]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radii.md,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    // A hairline lift on press reads as physical feedback.
    transform: [{ translateY: 0 }],
  },
  fullWidth: { alignSelf: "stretch" },
  large: { paddingVertical: 15, paddingHorizontal: spacing.xl, minHeight: 52 },
  small: { paddingVertical: 10, paddingHorizontal: spacing.lg, minHeight: 40 },

  content: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  label: { fontWeight: "700" },
  largeText: { fontSize: typography.bodyStrong.fontSize },
  smallText: { fontSize: typography.caption.fontSize },
  icon: { fontWeight: "700" },

  primary: { backgroundColor: colors.brand600, ...shadows.card },
  primaryText: { color: "#ffffff" },

  secondary: {
    backgroundColor: colors.brand100,
    borderWidth: 1,
    borderColor: colors.brand200,
  },
  secondaryText: { color: colors.brand700 },

  ghost: { backgroundColor: "transparent" },
  ghostText: { color: colors.brand600 },

  danger: { backgroundColor: colors.danger },
  dangerText: { color: "#ffffff" },

  hovered: { opacity: 0.92, transform: [{ translateY: -1 }] },
  pressed: { opacity: 0.85, transform: [{ translateY: 0 }, { scale: 0.985 }] },
  focused: {
    // A visible focus ring matters for keyboard and accessibility users, and was
    // missing entirely before.
    borderWidth: 2,
    borderColor: colors.brand400,
  },
  disabled: { opacity: 0.5 },
});
