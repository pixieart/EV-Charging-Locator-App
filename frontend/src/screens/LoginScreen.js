import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { login } from '../api';
import { saveSession } from '../session';
import { colors, spacing, typography, radii, shadows } from '../theme';
import Button from '../components/ui/Button';
import TextField from '../components/ui/TextField';
import Logo from '../components/ui/Logo';
import PasswordVisibilityToggle from '../components/PasswordVisibilityToggle';

export default function LoginScreen({ navigation, onLogin }) {
  // Fields start empty. The demo shortcut below is only shown while running the
  // development build, so a shipped app never opens holding credentials.
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});

  // Development-only convenience: fills the seeded demo account. Stripped from
  // production builds because __DEV__ is false there.
  const showDemoShortcut = typeof __DEV__ !== 'undefined' && __DEV__;
  const fillDemoCredentials = () => {
    setEmail('demo@ev.app');
    setPassword('password123');
    setFieldErrors({ email: '', password: '' });
  };

  // Authenticate the user, persist the token, and move into the main app.
  const handleLogin = async () => {
    setErrorMessage('');
    const errors = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) errors.email = 'Enter a valid email address.';
    if (!password) errors.password = 'Enter your password.';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;
    setLoading(true);
    try {
      const result = await login(email, password);
      // A rejected sign-in throws from the API layer rather than returning a
      // message, so reaching here means the credentials were accepted.
      if (result?.token) {
        // Both tokens are persisted: the access token for requests, the refresh
        // token so the session can renew itself without signing the user out.
        await saveSession({ accessToken: result.accessToken || result.token, refreshToken: result.refreshToken });
        onLogin?.(result.token);
        navigation.replace('Home');
        return;
      }
      setErrorMessage('The service did not return a session. Please try again.');
    } catch (error) {
      setErrorMessage(error?.message || 'Unable to reach the backend service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* Content is capped and centred. Stretching the form to the full window
          width is what made this screen read as a desktop page. */}
      <View style={styles.content}>
        <Logo size={38} style={styles.brandRow} />

        <View style={styles.intro}>
          <Text style={styles.title}>Welcome back</Text>
          <Text style={styles.subtitle}>Sign in to find chargers, reserve a slot, and hit the road.</Text>
        </View>

        <View style={styles.formCard}>
          {errorMessage ? (
            <View style={styles.formError} accessibilityRole="alert">
              <Text style={styles.formErrorText}>{errorMessage}</Text>
            </View>
          ) : null}

          <TextField
            label="Email address"
            value={email}
            onChangeText={(value) => { setEmail(value); setFieldErrors((current) => ({ ...current, email: '' })); }}
            error={fieldErrors.email}
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            editable={!loading}
          />

          <TextField
            label="Password"
            value={password}
            onChangeText={(value) => { setPassword(value); setFieldErrors((current) => ({ ...current, password: '' })); }}
            error={fieldErrors.password}
            placeholder="Enter your password"
            secureTextEntry={!showPassword}
            autoComplete="password"
            textContentType="password"
            editable={!loading}
            rightAccessory={(
              <PasswordVisibilityToggle
                visible={showPassword}
                onToggle={() => setShowPassword((current) => !current)}
                textStyle={styles.toggleText}
              />
            )}
          />

          <Button
            label="Sign in"
            onPress={handleLogin}
            loading={loading}
            accessibilityHint="Signs you in and opens the charging map"
            style={styles.submitButton}
          />

          {showDemoShortcut ? (
            <Button
              label="Use demo account"
              variant="ghost"
              size="sm"
              onPress={fillDemoCredentials}
              disabled={loading}
              accessibilityHint="Fills the seeded demonstration credentials. Development builds only."
              style={styles.demoButton}
            />
          ) : null}
        </View>

        {/* A ghost button rather than an underlined text link, which was the
            strongest 2000s-web tell on this screen. */}
        <View style={styles.registerRow}>
          <Text style={styles.registerPrompt}>New to VoltWay?</Text>
          <Button
            label="Create an account"
            variant="ghost"
            size="sm"
            fullWidth={false}
            onPress={() => navigation.navigate('Register')}
            style={styles.registerButton}
          />
        </View>

        <Text style={styles.footer}>Built for Kenya's growing EV community.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.surfaceSunken },
  // Centre the column and cap its width. On a phone this is simply full width;
  // on web or tablet it stops the form stretching across the window.
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xxl
  },
  content: {
    width: '100%',
    maxWidth: 420,
    paddingHorizontal: spacing.xl
  },

  brandRow: { marginBottom: spacing.xs },

  intro: { marginTop: spacing.xxl, marginBottom: spacing.xl },
  title: { ...typography.title, color: colors.ink },
  subtitle: { ...typography.body, color: colors.inkSubtle, marginTop: spacing.xs + 2 },

  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    padding: spacing.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.card
  },

  // Surfaced above the fields, so a failed sign-in is visible without scrolling.
  formError: {
    backgroundColor: colors.dangerBg,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radii.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.lg
  },
  formErrorText: { ...typography.caption, color: colors.danger },

  toggleText: { ...typography.caption, color: colors.brand600 },
  submitButton: { marginTop: spacing.sm },
  demoButton: { marginTop: spacing.sm },

  registerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.lg
  },
  registerPrompt: { ...typography.body, color: colors.inkSubtle },
  registerButton: { marginLeft: spacing.xs },

  footer: {
    ...typography.micro,
    color: colors.inkFaint,
    textAlign: 'center',
    marginTop: spacing.xl
  }
});
