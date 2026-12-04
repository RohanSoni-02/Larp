import * as AppleAuthentication from 'expo-apple-authentication';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { isAuthError, type EmailOtpType } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { env, siteLink } from '@/src/lib/env';
import { supabase } from '@/src/lib/supabase';

/**
 * Where sign-up confirmation and sign-in links land. The welcome page picks up
 * the session from the URL and the root layout routes on to onboarding or home.
 * Supabase only honours URLs on the project's redirect allow-list (see
 * `scripts/configure-supabase-auth.mjs`); anything else falls back to its Site URL.
 */
const AUTH_LANDING = '/welcome';

/** Codes in auth emails are 6 digits by default; projects can raise it to 10. */
export function isEmailCode(code: string): boolean {
  return /^\d{6,10}$/.test(code.trim());
}

/** Turns Supabase auth errors into copy a person can act on. */
export function authErrorMessage(error: unknown, fallback: string): string {
  if (!isAuthError(error)) return error instanceof Error ? error.message : fallback;
  switch (error.code) {
    case 'invalid_credentials':
      return 'That email and password don’t match. Check them, or reset your password.';
    case 'email_not_confirmed':
      return 'Confirm your email first. Open the link we sent you, or resend it below.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many emails in a short time. Wait a few minutes, then try again.';
    case 'otp_expired':
      return 'That code has expired or was already used. Ask for a new one.';
    case 'email_address_invalid':
      return 'That email address can’t receive mail. Check it and try again.';
    case 'email_address_not_authorized':
      return 'We couldn’t send email to that address right now. Please try again later.';
    case 'weak_password':
      return 'Choose a stronger password: at least 8 characters, mixing letters and numbers.';
    case 'user_already_exists':
    case 'email_exists':
      return 'An account with this email already exists. Sign in instead.';
    default:
      return error.message || fallback;
  }
}

export function isEmailNotConfirmed(error: unknown): boolean {
  return isAuthError(error) && error.code === 'email_not_confirmed';
}

/** Step 1 of passwordless sign-in: email a sign-in link plus a one-time code. */
export async function sendEmailCode(email: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true, emailRedirectTo: siteLink(AUTH_LANDING) },
  });
  if (error) throw error;
}

/**
 * Verify a one-time code from an auth email. `email` covers sign-in codes,
 * `signup` confirms a new account and `recovery` starts a password reset.
 */
export async function verifyEmailCode(email: string, code: string, type: EmailOtpType = 'email'): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: code.trim(),
    type,
  });
  if (error) throw error;
}

/** Send the sign-up confirmation email again (the first one expired or never arrived). */
export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase(),
    options: { emailRedirectTo: siteLink(AUTH_LANDING) },
  });
  if (error) throw error;
}

/** Email + password sign-in (seed users locally; real accounts in production). */
export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
}

/**
 * Email + password sign-up. The profile row is created by the auth.users trigger.
 * `needsConfirmation` is true when the project requires a confirmed email first.
 */
export async function signUpWithPassword(
  email: string,
  password: string,
): Promise<{ needsConfirmation: boolean }> {
  const { data, error } = await supabase.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: { emailRedirectTo: siteLink(AUTH_LANDING) },
  });
  if (error) throw error;
  // With confirmations on, Supabase answers an already-registered address with
  // an obfuscated user that has no identities instead of an error.
  if (data.user && data.user.identities?.length === 0) {
    throw new Error('An account with this email already exists. Sign in instead.');
  }
  return { needsConfirmation: !data.session };
}

/**
 * Forgot password: email a link that signs the user in with a short-lived
 * recovery session on the web app's reset page. Supabase reports success even
 * for unknown addresses, so this never reveals who has an account.
 */
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: siteLink('/reset-password'),
  });
  if (error) throw error;
}

/** Set a new password for the signed-in (or recovering) user. */
export async function updatePassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
}

export async function isAppleSignInAvailable(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/** Native Sign in with Apple → Supabase idToken exchange. */
export async function signInWithApple(): Promise<void> {
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  if (!credential.identityToken) throw new Error('Apple sign-in did not return an identity token.');

  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
  });
  if (error) throw error;

  // Apple only sends the name on the FIRST sign-in; persist it if we got one.
  const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
    .filter(Boolean)
    .join(' ');
  if (fullName) {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      await supabase.from('profiles').update({ display_name: fullName }).eq('id', data.user.id);
    }
  }
}

/** Native Google sign-in → Supabase idToken exchange. */
export async function signInWithGoogle(): Promise<void> {
  if (!env.googleWebClientId) {
    throw new Error('Google sign-in is not configured (EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID).');
  }
  GoogleSignin.configure({ webClientId: env.googleWebClientId });
  if (Platform.OS === 'android') {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  }
  const response = await GoogleSignin.signIn();
  // Tolerate API shape differences across library versions.
  const idToken: string | undefined =
    (response as { data?: { idToken?: string | null } }).data?.idToken ??
    (response as { idToken?: string | null }).idToken ??
    undefined;
  if (!idToken) throw new Error('Google sign-in did not return an ID token.');

  const { error } = await supabase.auth.signInWithIdToken({ provider: 'google', token: idToken });
  if (error) throw error;
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

/** Apple App Store requirement: full account deletion inside the app. */
export async function deleteAccount(): Promise<void> {
  const { error } = await supabase.rpc('delete_account');
  if (error) throw error;
  // Server-side sessions went with the user; a global sign-out would 403.
  await supabase.auth.signOut({ scope: 'local' });
}
