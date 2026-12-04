// Points the hosted project's auth emails at the deployed web app and installs
// the email templates from supabase/templates (link + one-time code).
//
// Supabase builds every email link from the project's Site URL, and only
// honours an app's `emailRedirectTo` when it is on the redirect allow-list.
// Left at the default (http://localhost:3000), every confirmation, sign-in and
// reset email sends people to localhost. These settings live in the Supabase
// platform, not the database, so migrations can't set them.
//
//   SUPABASE_ACCESS_TOKEN=sbp_... node scripts/configure-supabase-auth.mjs [--dry-run]
//
// Token: https://supabase.com/dashboard/account/tokens. The project ref comes
// from SUPABASE_PROJECT_REF or the host of SUPABASE_URL / EXPO_PUBLIC_SUPABASE_URL.
// Optional SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SENDER_EMAIL and
// SMTP_SENDER_NAME switch the project to your own mail provider (e.g. Resend).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dryRun = process.argv.includes('--dry-run');
const token = process.env.SUPABASE_ACCESS_TOKEN;
const supabaseUrl = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const ref = process.env.SUPABASE_PROJECT_REF ?? supabaseUrl.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
const siteUrl = (process.env.EXPO_PUBLIC_SITE_URL || 'https://larpr-app.vercel.app').replace(/\/+$/, '');

if (!token || !ref) {
  console.error('Set SUPABASE_ACCESS_TOKEN and SUPABASE_PROJECT_REF (or SUPABASE_URL).');
  process.exit(1);
}

// Production, Vercel preview deployments of this project, and the native app scheme.
const redirectUrls = [
  `${siteUrl}/**`,
  'https://larping-*-rohan-sonis-projects-5cdc62a2.vercel.app/**',
  'larpr://**',
  ...(process.env.AUTH_EXTRA_REDIRECT_URLS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
];

const template = (name) => readFileSync(fileURLToPath(new URL(`../supabase/templates/${name}.html`, import.meta.url)), 'utf8');

const api = `https://api.supabase.com/v1/projects/${ref}/config/auth`;
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

const current = await fetch(api, { headers });
if (!current.ok) {
  console.error(`Could not read auth config: ${current.status} ${await current.text()}`);
  process.exit(1);
}
const config = await current.json();

// Keep anything already on the allow-list except localhost, which production must not trust.
const existing = (config.uri_allow_list ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => s && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(s));
const allowList = [...new Set([...existing, ...redirectUrls])].join(',');

const patch = {
  site_url: siteUrl,
  uri_allow_list: allowList,
  mailer_subjects_confirmation: 'Confirm your larpr account',
  mailer_templates_confirmation_content: template('confirmation'),
  mailer_subjects_magic_link: 'Your larpr sign-in link',
  mailer_templates_magic_link_content: template('magic_link'),
  mailer_subjects_recovery: 'Reset your larpr password',
  mailer_templates_recovery_content: template('recovery'),
};

if (process.env.SMTP_HOST) {
  Object.assign(patch, {
    smtp_host: process.env.SMTP_HOST,
    smtp_port: process.env.SMTP_PORT ?? '465',
    smtp_user: process.env.SMTP_USER,
    smtp_pass: process.env.SMTP_PASS,
    smtp_admin_email: process.env.SMTP_SENDER_EMAIL,
    smtp_sender_name: process.env.SMTP_SENDER_NAME ?? 'larpr',
  });
}

console.log(`Project ${ref}`);
console.log(`  site_url:       ${config.site_url} → ${patch.site_url}`);
console.log(`  uri_allow_list: ${config.uri_allow_list || '(empty)'} → ${patch.uri_allow_list}`);
console.log(`  email confirmations required: ${!config.mailer_autoconfirm}`);
console.log(`  email OTP length: ${config.mailer_otp_length ?? 'default'}`);
console.log(`  custom SMTP: ${patch.smtp_host ?? config.smtp_host ?? 'none (Supabase built-in mailer)'}`);
if (!patch.smtp_host && !config.smtp_host) {
  console.warn(
    '  ! The built-in mailer only delivers to your Supabase team\'s addresses and a few emails an hour.\n' +
      '    Real users need custom SMTP (set SMTP_* and re-run, or Dashboard → Auth → SMTP).',
  );
}

if (dryRun) {
  console.log('Dry run: nothing changed.');
  process.exit(0);
}

const res = await fetch(api, { method: 'PATCH', headers, body: JSON.stringify(patch) });
if (!res.ok) {
  console.error(`Update failed: ${res.status} ${await res.text()}`);
  process.exit(1);
}
console.log('Auth settings updated.');
