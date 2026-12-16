import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const MATRIX_WIDTHS = [360, 390, 768, 1024, 1440, 1920] as const;
const runDbE2E = process.env.RUN_DB_E2E === '1';

test.describe('Phase 10 responsive matrix & WCAG AA accessibility (§9.6, §9.8)', () => {
  test('public auth routes pass 360-1920px overflow and WCAG AA Axe checks in light and dark mode', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const publicRoutes = [
      { path: '/sign-in', heading: /^Sign in$/i },
      { path: '/sign-up', heading: /^Create your account$/i },
      { path: '/reset-password', heading: /reset password/i },
    ];

    for (const width of MATRIX_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of publicRoutes) {
        await page.goto(route.path);
        const overflowPx = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflowPx, `Horizontal overflow on ${route.path} at ${width}px`).toBeLessThanOrEqual(2);
      }
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const route of publicRoutes) {
      await page.goto(route.path);
      await expect(page.getByRole('heading').first()).toBeVisible();

      const lightAxe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const lightBlocking = lightAxe.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(lightBlocking, `Light mode Axe violations on ${route.path}`).toEqual([]);

      // Cycle theme button until dark mode is active (up to 3 clicks) and re-audit
      const themeBtn = page.locator('button[aria-label^="Theme:"]').first();
      if (await themeBtn.isVisible()) {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const cur = await page.locator('html').getAttribute('data-billo-scheme');
          if (cur === 'dark') break;
          await themeBtn.click();
          await page.waitForTimeout(150);
        }
        await page.mouse.move(0, 0);
        await page.waitForTimeout(300);
        await expect(page.locator('html')).toHaveAttribute('data-billo-scheme', 'dark');
        const darkAxe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa'])
          .analyze();
        const darkBlocking = darkAxe.violations.filter(
          (v) => v.impact === 'critical' || v.impact === 'serious',
        );
        expect(darkBlocking, `Dark mode Axe violations on ${route.path}`).toEqual([]);

        // Cycle back to light mode so next route starts in light mode cleanly
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const cur = await page.locator('html').getAttribute('data-billo-scheme');
          if (cur === 'light') break;
          await themeBtn.click();
          await page.waitForTimeout(100);
        }
      }
    }
  });

  test('authenticated routes pass 360-1920px overflow, palette switch, and WCAG AA Axe checks', async ({
    page,
  }) => {
    test.skip(!runDbE2E, 'Requires RUN_DB_E2E=1 when creating a live test account in DB');

    const email = `axe-e2e-${Date.now()}@example.com`;
    const password = 'CorrectHorseBattery99!';

    await page.goto('/sign-up');
    await page.getByLabel('Your name').fill('Long Name Friend Verification');
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel(/^Password/).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 20000 });

    const protectedRoutes = ['/dashboard', '/groups', '/analytics', '/activity', '/profile'];

    for (const width of MATRIX_WIDTHS) {
      await page.setViewportSize({ width, height: 844 });
      for (const route of ['/dashboard', '/profile']) {
        await page.goto(route);
        const overflowPx = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflowPx, `Horizontal overflow on ${route} at ${width}px`).toBeLessThanOrEqual(2);
      }
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/profile');

    const masalaApply = page.getByRole('button', { name: 'Apply' }).first();
    if (await masalaApply.isVisible()) {
      await masalaApply.click();
    }

    for (const route of protectedRoutes) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa'])
        .analyze();
      const blocking = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(blocking, `Axe violations on ${route}`).toEqual([]);
    }
  });
});
