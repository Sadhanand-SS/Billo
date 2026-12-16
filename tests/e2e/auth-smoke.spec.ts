import { expect, test } from '@playwright/test';

test.describe('Phase 2 Auth smoke checks (FR-AUTH-4)', () => {
  test('unauthenticated request to /dashboard redirects to /sign-in', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/sign-in/);
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('public auth screens render at mobile (360px) and desktop (1440px)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/sign-up');
    await expect(page.getByRole('heading', { name: 'Create account' })).toBeVisible();

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { name: 'Reset password' })).toBeVisible();
  });
});
