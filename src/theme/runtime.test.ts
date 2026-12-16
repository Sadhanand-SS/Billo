import { describe, expect, it } from 'vitest';
import { BUILTIN_PALETTES } from './palettes/builtins';
import {
  getDefaultThemeCss,
  listBuiltinPaletteViews,
  resolveThemeBundle,
  validateAndNormalizePaletteInput,
} from './runtime';

describe('theme runtime SSR/CSR resolution (T-14)', () => {
  it('lists all built-in palettes and injects both light and dark CSS variables', () => {
    const builtins = listBuiltinPaletteViews();
    expect(builtins.map((b) => b.id)).toEqual(BUILTIN_PALETTES.map((b) => b.id));

    const defaultCss = getDefaultThemeCss();
    expect(defaultCss).toContain(':root[data-billo-scheme="light"]');
    expect(defaultCss).toContain(':root[data-billo-scheme="dark"]');
    expect(defaultCss).toContain('--billo-color-primary-main');
    expect(defaultCss).toContain('--billo-color-glass-fill');
  });

  it('resolves a custom palette and falls back cleanly to builtin:billo when deleted', () => {
    const customId = '11111111-1111-4111-8111-111111111111';
    const customBundle = resolveThemeBundle(`custom:${customId}`, [
      {
        id: customId,
        name: 'Monsoon Teal',
        seeds: [
          { role: 'primary', hex: '#0E7490', origin: 'user' },
          { role: 'neutral', hex: '#F1F5F9', origin: 'user' },
        ],
        retiredSeeds: [],
        configVersion: 1,
      },
    ]);

    expect(customBundle.activeRef).toBe(`custom:${customId}`);
    expect(customBundle.fellBackToDefault).toBe(false);
    expect(customBundle.lightCssVars['--billo-color-primary-main']).toBeDefined();
    expect(customBundle.darkCssVars['--billo-color-primary-main']).toBeDefined();

    const missingFallback = resolveThemeBundle(`custom:${customId}`, []);
    expect(missingFallback.activeRef).toBe('builtin:billo');
    expect(missingFallback.fellBackToDefault).toBe(true);
  });

  it('rejects malformed hex values in palette seed validation', () => {
    const invalid = validateAndNormalizePaletteInput({
      name: 'Invalid',
      seeds: [{ role: 'primary', hex: '#ZZZZZZ' }],
    });
    expect(invalid.ok).toBe(false);
  });
});
