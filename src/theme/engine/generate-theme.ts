import { type SeedRole, THEME_CONFIG, type ThemeConfiguration } from '../config';
import type { AccentRoleTokens, StatusRoleTokens, ThemeTokens } from '../tokens/types';
import {
  type HexColor,
  alphaComposite,
  contrastRatio,
  enforceContrast,
  hctToHex,
  hexToHct,
  hexToRgbaString,
  interpolateOklabHex,
  oklabDistance,
} from './color-math';
import { type StoredPalette, deriveSeedForRole, normalizePalette } from './normalize-palette';

export const ENGINE_VERSION = 1;

export type ThemeAdjustment = {
  token: string;
  scheme: 'light' | 'dark' | 'both';
  requested: string;
  used: string;
  reason: string;
};

export type PaletteWarning = {
  kind: 'SIMILAR_SEEDS' | 'STATUS_CONFLICT' | 'MIGRATION_DERIVED';
  message: string;
};

export type GeneratedThemeResult = {
  light: ThemeTokens;
  dark: ThemeTokens;
  adjustments: ThemeAdjustment[];
  warnings: PaletteWarning[];
  signature: string;
};

const ROLE_LABELS: Record<string, string> = {
  primary: 'Primary',
  neutral: 'Base (neutral)',
  secondary: 'Secondary',
  tertiary: 'Accent (tertiary)',
  neutralVariant: 'Ink & outlines',
};

function labelForRole(role: SeedRole): string {
  if (ROLE_LABELS[role]) return ROLE_LABELS[role];
  if (role.startsWith('accent')) return `Extra accent ${role.slice('accent'.length)}`;
  return role;
}

const FIXED_STATUS_SPECS: Record<
  'success' | 'warning' | 'error' | 'info',
  { hue: number; chroma: number; label: string }
> = {
  success: { hue: 145, chroma: 48, label: 'success green' },
  warning: { hue: 75, chroma: 60, label: 'warning amber' },
  error: { hue: 25, chroma: 70, label: 'error red' },
  info: { hue: 255, chroma: 44, label: 'info blue' },
};

function buildAccentRole(
  hue: number,
  chroma: number,
  seedHex: HexColor,
  scheme: 'light' | 'dark',
  surfaceContrastTargets: readonly HexColor[],
  tokenPrefix: string,
  adjustments: ThemeAdjustment[],
): AccentRoleTokens {
  const rawMain = hctToHex(hue, chroma, scheme === 'light' ? 40 : 80);
  const rawOn = hctToHex(hue, chroma, scheme === 'light' ? 100 : 20);
  const rawContainer = hctToHex(hue, chroma, scheme === 'light' ? 90 : 30);
  const rawOnContainer = hctToHex(hue, chroma, scheme === 'light' ? 10 : 90);

  const mainChecked = enforceContrast({
    fgHex: rawMain,
    backgrounds: surfaceContrastTargets,
    minRatio: 3.0,
  });
  if (mainChecked.adjusted) {
    adjustments.push({
      token: `${tokenPrefix}.main`,
      scheme,
      requested: rawMain,
      used: mainChecked.hex,
      reason: 'Adjusted lightness to keep accent legible against app surfaces.',
    });
  }

  const onChecked = enforceContrast({
    fgHex: rawOn,
    backgrounds: [mainChecked.hex],
    minRatio: 4.5,
  });
  if (onChecked.adjusted) {
    adjustments.push({
      token: `${tokenPrefix}.on`,
      scheme,
      requested: rawOn,
      used: onChecked.hex,
      reason: 'Adjusted text tone over accent fill to pass 4.5:1 WCAG contrast.',
    });
  }

  const onContainerChecked = enforceContrast({
    fgHex: rawOnContainer,
    backgrounds: [rawContainer],
    minRatio: 4.5,
  });
  if (onContainerChecked.adjusted) {
    adjustments.push({
      token: `${tokenPrefix}.onContainer`,
      scheme,
      requested: rawOnContainer,
      used: onContainerChecked.hex,
      reason: 'Adjusted text tone inside accent container to pass 4.5:1 WCAG contrast.',
    });
  }

  return {
    main: mainChecked.hex,
    on: onChecked.hex,
    container: rawContainer,
    onContainer: onContainerChecked.hex,
    seed: seedHex,
  };
}

function buildStatusRole(
  hue: number,
  chroma: number,
  scheme: 'light' | 'dark',
  surfaceTargets: readonly HexColor[],
): StatusRoleTokens {
  const rawMain = hctToHex(hue, chroma, scheme === 'light' ? 40 : 80);
  const mainChecked = enforceContrast({
    fgHex: rawMain,
    backgrounds: surfaceTargets,
    minRatio: 4.5,
  });
  const onChecked = enforceContrast({
    fgHex: hctToHex(hue, chroma, scheme === 'light' ? 100 : 20),
    backgrounds: [mainChecked.hex],
    minRatio: 4.5,
  });
  const container = hctToHex(hue, chroma, scheme === 'light' ? 90 : 30);
  const onContainerChecked = enforceContrast({
    fgHex: hctToHex(hue, chroma, scheme === 'light' ? 10 : 90),
    backgrounds: [container],
    minRatio: 4.5,
  });
  return {
    main: mainChecked.hex,
    on: onChecked.hex,
    container,
    onContainer: onContainerChecked.hex,
  };
}

function buildSchemeTokens(params: {
  scheme: 'light' | 'dark';
  coreSeeds: Record<'primary' | 'secondary' | 'tertiary' | 'neutral' | 'neutralVariant', HexColor>;
  allActiveSeeds: Array<{ role: SeedRole; hex: HexColor }>;
  cfg: ThemeConfiguration;
  adjustments: ThemeAdjustment[];
}): ThemeTokens {
  const { scheme, coreSeeds, allActiveSeeds, cfg, adjustments } = params;
  const isLight = scheme === 'light';

  const primaryHct = hexToHct(coreSeeds.primary);
  const secondaryHct = hexToHct(coreSeeds.secondary);
  const tertiaryHct = hexToHct(coreSeeds.tertiary);
  const rawNeutralHct = hexToHct(coreSeeds.neutral);
  const rawNeutralVarHct = hexToHct(coreSeeds.neutralVariant);

  // §10.7.2 Neutral chroma caps
  const neutralCap = isLight ? 16 : 10;
  const neutralChroma = Math.min(rawNeutralHct.chroma, neutralCap);
  if (rawNeutralHct.chroma > neutralCap) {
    adjustments.push({
      token: 'color.surface',
      scheme,
      requested: coreSeeds.neutral,
      used: hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 98 : 6),
      reason: 'Backgrounds use a softened version of your Base colour so content stays calm.',
    });
  }

  const nvCap = 24;
  const nvChroma = Math.min(rawNeutralVarHct.chroma, nvCap);
  if (rawNeutralVarHct.chroma > nvCap) {
    adjustments.push({
      token: 'color.border',
      scheme,
      requested: coreSeeds.neutralVariant,
      used: hctToHex(rawNeutralVarHct.hue, nvChroma, isLight ? 50 : 60),
      reason: 'Muted ink and borders soften vivid Ink seeds for cleaner readability.',
    });
  }

  // §10.7.3 Neutral surface tone table
  const surfaceBase = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 98 : 6);
  const surfaceSunken = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 94 : 4);
  const surfaceRaised = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 100 : 12);
  const surfaceOverlay = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 100 : 17);
  const surfaceInverse = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 20 : 90);

  const surfacesForText = [surfaceBase, surfaceSunken, surfaceRaised, surfaceOverlay] as const;

  const rawTextPrimary = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 10 : 90);
  const textPrimaryChecked = enforceContrast({
    fgHex: rawTextPrimary,
    backgrounds: surfacesForText,
    minRatio: 4.5,
  });
  if (textPrimaryChecked.adjusted) {
    adjustments.push({
      token: 'color.text.primary',
      scheme,
      requested: rawTextPrimary,
      used: textPrimaryChecked.hex,
      reason: 'Adjusted primary text tone to satisfy 4.5:1 contrast across surfaces.',
    });
  }

  const rawTextSecondary = hctToHex(rawNeutralVarHct.hue, nvChroma, isLight ? 30 : 80);
  const textSecondaryChecked = enforceContrast({
    fgHex: rawTextSecondary,
    backgrounds: surfacesForText,
    minRatio: 4.5,
  });
  if (textSecondaryChecked.adjusted) {
    adjustments.push({
      token: 'color.text.secondary',
      scheme,
      requested: rawTextSecondary,
      used: textSecondaryChecked.hex,
      reason: 'Adjusted secondary text tone to satisfy 4.5:1 contrast across surfaces.',
    });
  }

  const textInverseChecked = enforceContrast({
    fgHex: hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 95 : 20),
    backgrounds: [surfaceInverse],
    minRatio: 4.5,
  });

  const borderSubtle = hctToHex(rawNeutralVarHct.hue, nvChroma, isLight ? 90 : 25);
  const borderDefault = hctToHex(rawNeutralVarHct.hue, nvChroma, isLight ? 80 : 30);
  const rawBorderStrong = hctToHex(rawNeutralVarHct.hue, nvChroma, isLight ? 50 : 60);
  const borderStrongChecked = enforceContrast({
    fgHex: rawBorderStrong,
    backgrounds: [surfaceBase, surfaceRaised],
    minRatio: 3.0,
  });
  if (borderStrongChecked.adjusted) {
    adjustments.push({
      token: 'color.border.strong',
      scheme,
      requested: rawBorderStrong,
      used: borderStrongChecked.hex,
      reason: 'Adjusted input border tone to satisfy 3:1 UI boundary contrast.',
    });
  }

  // Accent roles
  const primary = buildAccentRole(
    primaryHct.hue,
    primaryHct.chroma,
    coreSeeds.primary,
    scheme,
    [surfaceBase, surfaceRaised],
    'color.primary',
    adjustments,
  );
  const secondary = buildAccentRole(
    secondaryHct.hue,
    secondaryHct.chroma,
    coreSeeds.secondary,
    scheme,
    [surfaceBase, surfaceRaised],
    'color.secondary',
    adjustments,
  );
  const tertiary = buildAccentRole(
    tertiaryHct.hue,
    tertiaryHct.chroma,
    coreSeeds.tertiary,
    scheme,
    [surfaceBase, surfaceRaised],
    'color.tertiary',
    adjustments,
  );

  const focusRingChecked = enforceContrast({
    fgHex: primary.main as HexColor,
    backgrounds: [surfaceBase, surfaceRaised],
    minRatio: 3.0,
  });

  // Fixed status colours (§10.7.5)
  const statusSurfaces = [surfaceBase, surfaceRaised] as const;
  const status = {
    success: buildStatusRole(FIXED_STATUS_SPECS.success.hue, FIXED_STATUS_SPECS.success.chroma, scheme, statusSurfaces),
    warning: buildStatusRole(FIXED_STATUS_SPECS.warning.hue, FIXED_STATUS_SPECS.warning.chroma, scheme, statusSurfaces),
    error: buildStatusRole(FIXED_STATUS_SPECS.error.hue, FIXED_STATUS_SPECS.error.chroma, scheme, statusSurfaces),
    info: buildStatusRole(FIXED_STATUS_SPECS.info.hue, FIXED_STATUS_SPECS.info.chroma, scheme, statusSurfaces),
  };

  // §10.7.7 Chart series (K = cfg.chartSeriesCount)
  const orderedSeedRoles: SeedRole[] = ['primary', 'secondary', 'tertiary'];
  for (const s of allActiveSeeds) {
    if (s.role.startsWith('accent')) orderedSeedRoles.push(s.role);
  }
  orderedSeedRoles.push('neutralVariant', 'neutral');

  const seedLookup = new Map(allActiveSeeds.map((s) => [s.role, s.hex]));
  const chartBaseTone = isLight ? 50 : 75;
  const chartSeries: HexColor[] = [];

  for (let i = 0; i < cfg.chartSeriesCount; i += 1) {
    const role = orderedSeedRoles[i];
    let rawHue: number;
    let rawChroma: number;

    if (role && seedLookup.has(role)) {
      const hct = hexToHct(seedLookup.get(role)!);
      rawHue = hct.hue;
      rawChroma = hct.chroma;
    } else if (role) {
      const hct = hexToHct(coreSeeds[role as keyof typeof coreSeeds] ?? coreSeeds.primary);
      rawHue = hct.hue;
      rawChroma = hct.chroma;
    } else {
      const extraIndex = i - orderedSeedRoles.length + 1;
      rawHue = primaryHct.hue + extraIndex * 137.5;
      rawChroma = Math.max(primaryHct.chroma, 42);
    }

    const boostedChroma = Math.max(rawChroma, 36);
    if (rawChroma < 36 && role) {
      adjustments.push({
        token: `color.chart.series.${i + 1}`,
        scheme,
        requested: seedLookup.get(role) ?? coreSeeds.primary,
        used: hctToHex(rawHue, boostedChroma, chartBaseTone),
        reason: `Boosted chroma for ${labelForRole(role)} chart series so lines and bars stay vivid.`,
      });
    }

    let candidateTone = chartBaseTone;
    let candidateHue = rawHue;
    let candidateHex = hctToHex(candidateHue, boostedChroma, candidateTone);

    // Distinctness pass against already-chosen series (OKLab ΔE >= 0.10)
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const tooClose = chartSeries.some((prev) => oklabDistance(prev, candidateHex) < 0.1);
      if (!tooClose) break;
      if (attempt < 2) {
        candidateTone = chartBaseTone + (attempt % 2 === 0 ? (isLight ? -12 : 12) : isLight ? 12 : -12);
      } else {
        candidateHue += 47;
      }
      candidateHex = hctToHex(candidateHue, boostedChroma, candidateTone);
    }

    const contrastChecked = enforceContrast({
      fgHex: candidateHex,
      backgrounds: [surfaceRaised],
      minRatio: 3.0,
    });
    chartSeries.push(contrastChecked.hex);
  }

  // §10.7.8 OKLab-interpolated ambient gradients + glass
  const gradStop1 = interpolateOklabHex(primary.container, primary.main, isLight ? 0.24 : 0.36);
  const gradStop2 = interpolateOklabHex(tertiary.container, tertiary.main, isLight ? 0.26 : 0.38);
  const gradStop3 = interpolateOklabHex(secondary.container, tertiary.main, isLight ? 0.22 : 0.34);
  const gradAlpha = isLight ? 0.56 : 0.44;

  const backgroundGradient = [
    `radial-gradient(circle at 10% 6%, ${hexToRgbaString(gradStop1, gradAlpha)}, transparent 54%)`,
    `radial-gradient(circle at 90% 14%, ${hexToRgbaString(gradStop2, gradAlpha * 0.92)}, transparent 50%)`,
    `radial-gradient(circle at 72% 86%, ${hexToRgbaString(gradStop3, gradAlpha * 0.88)}, transparent 54%)`,
  ].join(', ');

  const accentGradient = `linear-gradient(135deg, ${primary.main} 0%, ${tertiary.main} 100%)`;

  const glassBaseHex = hctToHex(rawNeutralHct.hue, neutralChroma, isLight ? 99 : 10);
  const glassAlpha = isLight ? 0.54 : 0.48;
  const glassFill = hexToRgbaString(glassBaseHex, glassAlpha);
  const glassBorder = isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.18)';
  const glassHighlight = isLight ? 'rgba(255, 255, 255, 0.96)' : 'rgba(255, 255, 255, 0.28)';

  // §10.7.4 Verify text.primary over glass.fill composited onto lightest & darkest gradient stops
  const compositedLightest = alphaComposite(
    glassBaseHex,
    glassAlpha,
    alphaComposite(gradStop1, gradAlpha, surfaceBase),
  );
  const compositedDarkest = alphaComposite(
    glassBaseHex,
    glassAlpha,
    alphaComposite(gradStop3, gradAlpha, surfaceBase),
  );
  const textOverGlass = enforceContrast({
    fgHex: textPrimaryChecked.hex,
    backgrounds: [compositedLightest, compositedDarkest, surfaceRaised],
    minRatio: 4.5,
  });

  const finalTextPrimary =
    contrastRatio(textOverGlass.hex, surfaceRaised) >= 4.5
      ? textOverGlass.hex
      : textPrimaryChecked.hex;

  return {
    color: {
      primary,
      secondary,
      tertiary,
      surface: {
        base: surfaceBase,
        sunken: surfaceSunken,
        raised: surfaceRaised,
        overlay: surfaceOverlay,
        inverse: surfaceInverse,
      },
      text: {
        primary: finalTextPrimary,
        secondary: textSecondaryChecked.hex,
        disabled: isLight ? 'rgba(28, 26, 23, 0.38)' : 'rgba(240, 237, 232, 0.38)',
        inverse: textInverseChecked.hex,
      },
      border: {
        subtle: borderSubtle,
        default: borderDefault,
        strong: borderStrongChecked.hex,
      },
      action: {
        hover: hexToRgbaString(primary.main, isLight ? 0.08 : 0.12),
        pressed: hexToRgbaString(primary.main, isLight ? 0.12 : 0.18),
        selected: secondary.container,
        disabled: isLight ? 'rgba(28, 26, 23, 0.38)' : 'rgba(240, 237, 232, 0.38)',
        disabledBg: isLight ? 'rgba(28, 26, 23, 0.10)' : 'rgba(240, 237, 232, 0.12)',
        focusRing: focusRingChecked.hex,
      },
      status,
      finance: {
        owed: status.success.main,
        owes: status.error.main,
        settled: textSecondaryChecked.hex,
      },
      chart: {
        series: chartSeries,
        grid: borderSubtle,
        axis: textSecondaryChecked.hex,
        tooltipBg: surfaceOverlay,
      },
      glass: {
        fill: glassFill,
        border: glassBorder,
        highlight: glassHighlight,
      },
      overlay: {
        scrim: isLight ? 'rgba(20, 18, 28, 0.42)' : 'rgba(6, 5, 10, 0.65)',
      },
    },
    effect: {
      glass: {
        blur: '16px',
      },
    },
    gradient: {
      background: backgroundGradient,
      accent: accentGradient,
    },
    shadow: isLight
      ? {
          1: '0 1px 3px rgba(28, 26, 23, 0.08), 0 1px 2px rgba(28, 26, 23, 0.05)',
          2: '0 6px 18px rgba(28, 26, 23, 0.09), 0 2px 6px rgba(28, 26, 23, 0.05)',
          3: '0 16px 40px rgba(28, 26, 23, 0.14), 0 4px 12px rgba(28, 26, 23, 0.08)',
        }
      : {
          1: '0 1px 3px rgba(0, 0, 0, 0.45)',
          2: '0 8px 24px rgba(0, 0, 0, 0.50)',
          3: '0 18px 44px rgba(0, 0, 0, 0.65)',
        },
    brand: isLight
      ? {
          ink: '#1C1A17',
          paper: '#FAF8F4',
          accent: '#4C3BCF',
          surface: '#FFFFFF',
          border: '#DDD6CA',
          muted: '#575262',
        }
      : {
          ink: '#F0EDE8',
          paper: '#131217',
          accent: '#C3BCFF',
          surface: '#1D1B22',
          border: '#34303D',
          muted: '#BDB6C9',
        },
  };
}

const MEMO_LIMIT = 40;
const themeMemo = new Map<string, GeneratedThemeResult>();

export function generateTheme(
  palette: StoredPalette,
  cfg: ThemeConfiguration = THEME_CONFIG,
): GeneratedThemeResult {
  const normalized = normalizePalette(palette, cfg);
  const signature = [
    ENGINE_VERSION,
    cfg.seedColorCount,
    cfg.configVersion,
    normalized.seeds.map((s) => `${s.role}:${s.hex}`).join('|'),
  ].join('::');

  const cached = themeMemo.get(signature);
  if (cached) {
    return cached;
  }

  const adjustments: ThemeAdjustment[] = [];
  const warnings: PaletteWarning[] = [];

  if (normalized.derivedCount > 0) {
    warnings.push({
      kind: 'MIGRATION_DERIVED',
      message: `${normalized.derivedCount} colour ${normalized.derivedCount === 1 ? 'slot was' : 'slots were'} derived for the current palette configuration. Review them before saving.`,
    });
  }

  const pool = new Map(normalized.seeds.map((s) => [s.role, s]));
  const coreSeeds = {
    primary: pool.get('primary')?.hex ?? deriveSeedForRole('primary', pool),
    neutral: pool.get('neutral')?.hex ?? deriveSeedForRole('neutral', pool),
    secondary: pool.get('secondary')?.hex ?? deriveSeedForRole('secondary', pool),
    tertiary: pool.get('tertiary')?.hex ?? deriveSeedForRole('tertiary', pool),
    neutralVariant: pool.get('neutralVariant')?.hex ?? deriveSeedForRole('neutralVariant', pool),
  };

  // §10.7.6 Similar seed warning (OKLab ΔE < 0.06)
  for (let i = 0; i < normalized.seeds.length; i += 1) {
    for (let j = i + 1; j < normalized.seeds.length; j += 1) {
      const a = normalized.seeds[i]!;
      const b = normalized.seeds[j]!;
      if (oklabDistance(a.hex, b.hex) < 0.06) {
        warnings.push({
          kind: 'SIMILAR_SEEDS',
          message: `${labelForRole(a.role)} and ${labelForRole(b.role)} look very similar. Charts will use stronger tone variations to tell them apart.`,
        });
      }
    }
  }

  // §10.7.5 Status colour conflict warning (OKLab ΔE < 0.08 against light T40 status mains)
  const accentSeeds = normalized.seeds.filter(
    (s) => s.role !== 'neutral' && s.role !== 'neutralVariant',
  );
  for (const s of accentSeeds) {
    const hct = hexToHct(s.hex);
    const seedMainLight = hctToHex(hct.hue, hct.chroma, 40);
    for (const [, spec] of Object.entries(FIXED_STATUS_SPECS)) {
      const statusMainLight = hctToHex(spec.hue, spec.chroma, 40);
      if (oklabDistance(seedMainLight, statusMainLight) < 0.08) {
        warnings.push({
          kind: 'STATUS_CONFLICT',
          message: `Your ${labelForRole(s.role)} colour sits close to Billo's ${spec.label}. Status badges and errors will always include icons and text labels.`,
        });
      }
    }
  }

  const allActiveSeeds = normalized.seeds.map((s) => ({
    role: s.role,
    hex: s.hex as HexColor,
  }));

  const light = buildSchemeTokens({
    scheme: 'light',
    coreSeeds,
    allActiveSeeds,
    cfg,
    adjustments,
  });
  const dark = buildSchemeTokens({
    scheme: 'dark',
    coreSeeds,
    allActiveSeeds,
    cfg,
    adjustments,
  });

  const result: GeneratedThemeResult = {
    light,
    dark,
    adjustments,
    warnings,
    signature,
  };

  if (themeMemo.size >= MEMO_LIMIT) {
    const firstKey = themeMemo.keys().next().value;
    if (firstKey) themeMemo.delete(firstKey);
  }
  themeMemo.set(signature, result);

  return result;
}
