import { describe, expect, it } from 'vitest';
import { ROLE_PRIORITY, THEME_CONFIG, seedRoles } from './config';
import { BUILTIN_PALETTES, DEFAULT_PALETTE } from './palettes/builtins';
import { BILLO_STATIC_TOKENS } from './palettes/static-billo';
import { tokensToCssText } from './tokens/css-vars';

describe('Theme config and static token contract', () => {
  it('configures 5 seed roles in v1 (T-1)', () => {
    expect(THEME_CONFIG.seedColorCount).toBe(5);
    expect(THEME_CONFIG.seedColorCount).toBeGreaterThanOrEqual(3);
    expect(THEME_CONFIG.seedColorCount).toBeLessThanOrEqual(ROLE_PRIORITY.length);
    expect(seedRoles()).toEqual([
      'primary',
      'neutral',
      'secondary',
      'tertiary',
      'neutralVariant',
    ]);
  });

  it('every built-in palette matches seedRoles() in order', () => {
    const expected = seedRoles();
    expect(DEFAULT_PALETTE.id).toBe('builtin:billo');
    for (const palette of BUILTIN_PALETTES) {
      expect(palette.seeds.map((s) => s.role)).toEqual(expected);
      for (const seed of palette.seeds) {
        expect(seed.hex).toMatch(/^#[0-9A-F]{6}$/);
      }
    }
  });

  it('generates light, dark, and system media CSS variables', () => {
    const css = tokensToCssText(BILLO_STATIC_TOKENS.light, BILLO_STATIC_TOKENS.dark);
    expect(css).toContain('--billo-color-primary-main');
    expect(css).toContain(':root[data-billo-scheme="dark"]');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
  });
});
