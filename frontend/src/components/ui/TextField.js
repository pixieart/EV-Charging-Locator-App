import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { colors, spacing, typography, radii } from '../../theme';

// A form field with a real focus state.
//
// The previous inputs had no visual response to focus at all, which is a large
// part of why the form felt static. This adds a focus ring, a label that shifts
// colour, and an error state that does not rely on colour alone.

export default function TextField({
  label,
  value,
  onChangeText,
  error,
  hint,
  rightAccessory = null,
  ...inputProps
}) {
  const [focused, setFocused] = useState(false);

  // Error styling takes precedence over focus so a field that is both focused and
  // invalid still shows the error.
  const borderColor = error ? colors.danger : focused ? colors.brand500 : colors.border;
  const labelColor = error ? colors.danger : focused ? colors.brand600 : colors.inkMuted;

  return (
    <View style={styles.wrapper}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
        {rightAccessory}
      </View>

      <TextInput
        {...inputProps}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholderTextColor={colors.inkFaint}
        accessibilityLabel={label}
        // Screen readers announce the error alongside the field rather than
        // leaving the user to find the message below it.
        accessibilityInvalid={Boolean(error)}
        style={[
          styles.input,
          { borderColor },
          focused && styles.inputFocused,
          error && styles.inputError
        ]}
      />

      {/* One line reserved for the message so the layout does not jump when an
          error appears or clears. */}
      <View style={styles.messageSlot}>
        {error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : hint ? (
          <Text style={styles.hintText}>{hint}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { marginBottom: spacing.sm },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm
  },
  label: {
    fontSize: typography.caption.fontSize,
    fontWeight: '700',
    letterSpacing: 0.1
  },
  input: {
    backgroundColor: colors.surfaceSunken,
    // A 1px border in colors.border sat too close to the card's own colour to
    // read as a field. A slightly heavier, darker border gives the input a clear
    // edge without turning it into a boxed form of the 2010 variety.
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    borderRadius: radii.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    fontSize: typography.body.fontSize,
    color: colors.ink,
    // Removes the default web outline; the focus ring below replaces it.
    outlineStyle: 'none'
  },
  inputFocused: {
    backgroundColor: colors.surface,
    borderColor: colors.brand500,
    // A soft ring rather than a hard border, which is the modern convention.
    shadowColor: colors.brand500,
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 }
  },
  inputError: { backgroundColor: colors.dangerBg },
  messageSlot: { minHeight: 18, marginTop: spacing.xs },
  errorText: { color: colors.danger, fontSize: typography.micro.fontSize + 1, fontWeight: '600' },
  hintText: { color: colors.inkSubtle, fontSize: typography.micro.fontSize + 1 }
});