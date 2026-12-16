import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';

const runDbE2E = process.env.RUN_DB_E2E === '1';

test.describe('Full browser auth flow against Neon', () => {
  test.skip(!runDbE2E, 'Requires RUN_DB_E2E=1 with live database');

  test('register, persist session across refresh, reject duplicate email, logout, reject bad login, login', async ({
    page,
  }) => {
    const suffix = crypto.randomBytes(6).toString('hex');
    const email = `e2e-auth-${suffix}@example.com`;
    const password = 'e2e-strong-password-123';

    // 1. Unauthenticated access redirects to /sign-in
    for (const protectedRoute of ['/dashboard', '/groups', '/profile']) {
      await page.goto(protectedRoute);
      await expect(page).toHaveURL(/\/sign-in/);
    }

    // 2. Invalid sign-up validation (short password)
    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('E2E Friend');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel(/^Password/).fill('short');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByText(/at least 10 characters/i)).toBeVisible();

    // 3. Valid registration -> redirects to /dashboard and accesses protected routes
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    await expect(page.getByRole('heading', { name: /Welcome, E2E Friend/i })).toBeVisible();

    // 4. Session persists after page refresh
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('heading', { name: /Welcome, E2E Friend/i })).toBeVisible();

    // Visit /profile while authenticated and sign out
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: /Profile & security/i })).toBeVisible();
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page).toHaveURL(/\/sign-in/, { timeout: 15000 });

    // 5. Session invalidated after logout
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/sign-in/);

    // 6. Duplicate email rejection
    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('Duplicate User');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.locator('.MuiAlert-root')).toContainText(/already exists/i, { timeout: 15000 });

    // 7. Incorrect credentials rejected
    await page.goto('/sign-in');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel(/^Password/).fill('wrong-password-123');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.locator('.MuiAlert-root')).toContainText(/incorrect/i, { timeout: 15000 });

    // 8. Correct credentials succeed & persist across refresh
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });
    await page.reload();
    await expect(page).toHaveURL(/\/dashboard/);
  });
});
