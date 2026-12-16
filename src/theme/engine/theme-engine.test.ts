import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { THEME_CONFIG, type ThemeConfiguration, seedRoles } from '../config';
import { BUILTIN_PALETTES, type Seed } from '../palettes/builtins';
import type { ThemeTokens } from '../tokens/types';
import { contrastRatio, hctToHex, hexToHct } from './color-math';
import { generateTheme } from './generate-theme';
import { normalizePalette, suggestSeedArrangement } from './normalize-palette';

function assertContrastContract(tokens: ThemeTokens, label: string) {
  const surfaces = [
    tokens.color.surface.base,
    tokens.color.surface.sunken,
    tokens.color.surface.raised,
    tokens.color.surface.overlay,
  ];
  for (const bg of surfaces) {
    expect(contrastRatio(tokens.color.text.primary, bg), `${label} text.primary vs ${bg}`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(tokens.color.text.secondary, bg), `${label} text.secondary vs ${bg}`).toBeGreaterThanOrEqual(4.5);
  }

  for (const roleName of ['primary', 'secondary', 'tertiary'] as const) {
    const role = tokens.color[roleName];
    expect(contrastRatio(role.on, role.main), `${label} ${roleName}.on`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(role.onContainer, role.container), `${label} ${roleName}.onContainer`).toBeGreaterThanOrEqual(4.5);
  }

  for (const stName of ['success', 'warning', 'error', 'info'] as const) {
    const st = tokens.color.status[stName];
    expect(contrastRatio(st.on, st.main), `${label} status.${stName}.on`).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(st.onContainer, st.container), `${label} status.${stName}.onContainer`).toBeGreaterThanOrEqual(4.5);
  }

  expect(contrastRatio(tokens.color.finance.owed, tokens.color.surface.raised)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(tokens.color.finance.owes, tokens.color.surface.raised)).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(tokens.color.border.strong, tokens.color.surface.base)).toBeGreaterThanOrEqual(3.0);
  expect(contrastRatio(tokens.color.action.focusRing, tokens.color.surface.raised)).toBeGreaterThanOrEqual(3.0);

  for (const seriesHex of tokens.color.chart.series) {
    expect(contrastRatio(seriesHex, tokens.color.surface.raised)).toBeGreaterThanOrEqual(3.0);
  }
}

describe('Phase 9 HCT Theme Engine (T-1, T-3, T-4, T-9, T-11, T-12, T-13)', () => {
  it('T-1 & T-4: generates deterministic light and dark themes for all 4 built-in palettes', () => {
    for (const builtin of BUILTIN_PALETTES) {
      expect(builtin.seeds).toHaveLength(THEME_CONFIG.seedColorCount);
      const generated = generateTheme(builtin);
      assertContrastContract(generated.light, `${builtin.slug}:light`);
      assertContrastContract(generated.dark, `${builtin.slug}:dark`);
      expect(generated.light.color.chart.series).toHaveLength(THEME_CONFIG.chartSeriesCount);
      expect(generated.dark.color.chart.series).toHaveLength(THEME_CONFIG.chartSeriesCount);
    }
  });

  it('T-13: status colours stay fixed across palettes and Masala fires an error conflict warning', () => {
    const billo = generateTheme(BUILTIN_PALETTES[0]!);
    const masala = generateTheme(BUILTIN_PALETTES[1]!);

    expect(billo.light.color.status).toEqual(masala.light.color.status);
    expect(billo.dark.color.status).toEqual(masala.dark.color.status);
    expect(masala.warnings.some((w) => w.kind === 'STATUS_CONFLICT')).toBe(true);
  });

  it('T-3: rotating each of the 5 seed hues by 40° influences core UI and chart/gradient tokens in both schemes', () => {
    const base = BUILTIN_PALETTES[0]!;
    const baseTheme = generateTheme(base);

    for (const role of seedRoles(THEME_CONFIG)) {
      const mutatedSeeds: Seed[] = base.seeds.map((s) => {
        if (s.role !== role) return s;
        const hct = hexToHct(s.hex);
        return {
          ...s,
          hex: hctToHex(hct.hue + 40, Math.max(hct.chroma, 20), hct.tone),
        };
      });

      const mutated = generateTheme({ ...base, seeds: mutatedSeeds });

      for (const scheme of ['light', 'dark'] as const) {
        const a = baseTheme[scheme];
        const b = mutated[scheme];

        const coreChanged =
          a.color.primary.main !== b.color.primary.main ||
          a.color.secondary.main !== b.color.secondary.main ||
          a.color.tertiary.main !== b.color.tertiary.main ||
          a.color.surface.base !== b.color.surface.base ||
          a.color.border.subtle !== b.color.border.subtle;

        const visualChanged =
          JSON.stringify(a.color.chart.series) !== JSON.stringify(b.color.chart.series) ||
          a.gradient.background !== b.gradient.background ||
          a.gradient.accent !== b.gradient.accent;

        expect(coreChanged, `role ${role} (${scheme}) core change`).toBe(true);
        expect(visualChanged, `role ${role} (${scheme}) chart/gradient change`).toBe(true);
      }
    }
  });

  it('T-9 & T-11: normalizePalette handles 5->3->5 lossless round-trip and 5->10 expansion cleanly', () => {
    const billo = BUILTIN_PALETTES[0]!;
    const cfg3: ThemeConfiguration = { seedColorCount: 3, configVersion: 2, chartSeriesCount: 8 };
    const cfg5: ThemeConfiguration = { seedColorCount: 5, configVersion: 3, chartSeriesCount: 8 };
    const cfg10: ThemeConfiguration = { seedColorCount: 10, configVersion: 4, chartSeriesCount: 8 };

    const narrowed = normalizePalette(billo, cfg3);
    expect(narrowed.seeds.map((s) => s.role)).toEqual(['primary', 'neutral', 'secondary']);
    expect(narrowed.retiredSeeds.map((s) => s.role)).toEqual(['tertiary', 'neutralVariant']);

    const restored = normalizePalette(
      { id: billo.id, name: billo.name, seeds: narrowed.seeds, retiredSeeds: narrowed.retiredSeeds, configVersion: 2 },
      cfg5,
    );
    expect(restored.seeds).toEqual(billo.seeds);
    expect(restored.retiredSeeds).toEqual([]);

    // Engine renders cleanly with N=3 and N=10
    const theme3 = generateTheme(billo, cfg3);
    assertContrastContract(theme3.light, 'n3:light');
    assertContrastContract(theme3.dark, 'n3:dark');

    const expanded = normalizePalette(billo, cfg10);
    expect(expanded.seeds).toHaveLength(10);
    expect(expanded.derivedCount).toBe(5);
    expect(expanded.seeds.slice(5).every((s) => s.origin === 'derived')).toBe(true);

    const theme10 = generateTheme(billo, cfg10);
    assertContrastContract(theme10.light, 'n10:light');
    assertContrastContract(theme10.dark, 'n10:dark');

    // Arrangement suggestion keeps exact count
    expect(suggestSeedArrangement(billo.seeds)).toHaveLength(5);
  });

  it('T-12 property: any random 5-seed hex palette passes the full WCAG contrast contract in both schemes', () => {
    const hexArb = fc
      .integer({ min: 0, max: 0xffffff })
      .map((n) => `#${n.toString(16).padStart(6, '0').toUpperCase()}` as `#${string}`);

    fc.assert(
      fc.property(fc.tuple(hexArb, hexArb, hexArb, hexArb, hexArb), ([p, n, s, t, nv]) => {
        const roles = seedRoles(THEME_CONFIG);
        const hexes = [p, n, s, t, nv];
        const generated = generateTheme({
          id: 'custom:prop',
          name: 'Property',
          configVersion: 1,
          seeds: roles.map((role, idx) => ({ role, hex: hexes[idx]!, origin: 'user' as const })),
        });
        assertContrastContract(generated.light, 'prop:light');
        assertContrastContract(generated.dark, 'prop:dark');
      }),
      { numRuns: 20 },
    );
  });
});
