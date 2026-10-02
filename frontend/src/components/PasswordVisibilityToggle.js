import React from "react";
import { Pressable, Text } from "react-native";

// Reveal control shared by the login and registration password fields. Letting a
// driver check what they typed prevents avoidable failed sign-ins caused by a
// mistyped password they cannot see.
export default function PasswordVisibilityToggle({
  visible,
  onToggle,
  style,
  textStyle,
  showLabel = "Show",
  hideLabel = "Hide",
}) {
  return (
    <Pressable
      style={style}
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={visible ? "Hide password" : "Show password"}
      hitSlop={8}
    >
      <Text style={textStyle}>{visible ? hideLabel : showLabel}</Text>
    </Pressable>
  );
}
