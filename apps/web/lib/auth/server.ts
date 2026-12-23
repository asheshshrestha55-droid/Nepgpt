import { createNeonAuth } from '@neon/auth/next/server';

const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET ||
  (process.env.CI === 'true' ? 'nepgpt-ci-only-placeholder-secret-never-use-in-production' : '');

if (!cookieSecret) {
  throw new Error('NEON_AUTH_COOKIE_SECRET must be configured before serving authenticated requests.');
}

export const auth = createNeonAuth({
  baseUrl: process.env.NEON_AUTH_BASE_URL!,
  cookies: { secret: cookieSecret },
});
