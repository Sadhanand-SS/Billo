import { THEME_CONFIG, type SeedRole, seedRoles } from './config';
import { isValidHex6, normalizeHex } from './engine/color-math';
import {
  type PaletteWarning,
  type ThemeAdjustment,
  generateTheme,
} from './engine/generate-theme';
import { type StoredPalette, normalizePalette } from './engine/normalize-palette';
import {
  BUILTIN_PALETTES,
  DEFAULT_PALETTE,
  type Seed,
} from './palettes/builtins';
import { tokensToCssText, tokensToCssVarRecord } from './tokens/css-vars';

export type PaletteSeedEntry = {
  role: string;
  hex: string;
  origin: 'user' | 'derived';
};

export type PaletteDataView = {
  ref: string;
  kind: 'builtin' | 'custom';
  id: string;
  name: string;
  seeds: PaletteSeedEntry[];
  retiredSeeds: PaletteSeedEntry[];
  configVersion: number;
  updatedAt?: string;
};

export type CustomPaletteInputRecord = {
  id: string;
  name: string;
  seeds: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
  retiredSeeds?: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
  configVersion: number;
  updatedAt?: Date | string;
};

export type ResolvedThemeBundle = {
  activeRef: string;
  fellBackToDefault: boolean;
  palette: PaletteDataView;
  cssText: string;
  lightCssVars: Record<string, string>;
  darkCssVars: Record<string, string>;
  adjustments: ThemeAdjustment[];
  warnings: PaletteWarning[];
  signature: string;
};

function isAllowedRole(role: string): role is SeedRole {
  return (
    role === 'primary' ||
    role === 'neutral' ||
    role === 'secondary' ||
    role === 'tertiary' ||
    role === 'neutralVariant' ||
    /^accent[1-9]\d*$/.test(role)
  );
}

function toInternalSeeds(
  entries: ReadonlyArray<{ role: string; hex: string; origin?: 'user' | 'derived' }>,
): Seed[] {
  const result: Seed[] = [];
  for (const entry of entries) {
    if (!isAllowedRole(entry.role) || !isValidHex6(entry.hex)) continue;
    result.push({
      role: entry.role,
      hex: normalizeHex(entry.hex),
      origin: entry.origin === 'derived' ? 'derived' : 'user',
    });
  }
  return result;
}

function toViewSeeds(seeds: readonly Seed[]): PaletteSeedEntry[] {
  return seeds.map((s) => ({
    role: s.role,
    hex: s.hex,
    origin: s.origin,
  }));
}

let cachedDefaultCss: string | null = null;

export function getDefaultThemeCss(): string {
  if (cachedDefaultCss) return cachedDefaultCss;
  const generated = generateTheme({
    id: DEFAULT_PALETTE.id,
    name: DEFAULT_PALETTE.name,
    seeds: DEFAULT_PALETTE.seeds,
    configVersion: DEFAULT_PALETTE.configVersion,
  });
  cachedDefaultCss = tokensToCssText(generated.light, generated.dark);
  return cachedDefaultCss;
}

export function defaultPaletteRef(): string {
  return DEFAULT_PALETTE.id;
}

export function isBuiltinPaletteRef(ref: string): boolean {
  return BUILTIN_PALETTES.some((p) => p.id === ref);
}

export function listBuiltinPaletteViews(): PaletteDataView[] {
  return BUILTIN_PALETTES.map((p) => {
    const normalized = normalizePalette({
      id: p.id,
      name: p.name,
      seeds: p.seeds,
      configVersion: p.configVersion,
    });
    return {
      ref: p.id,
      kind: 'builtin',
      id: p.id,
      name: p.name,
      seeds: toViewSeeds(normalized.seeds),
      retiredSeeds: toViewSeeds(normalized.retiredSeeds),
      configVersion: THEME_CONFIG.configVersion,
    };
  });
}

export function toCustomPaletteView(record: CustomPaletteInputRecord): PaletteDataView {
  const normalized = normalizePalette({
    id: `custom:${record.id}`,
    name: record.name,
    seeds: toInternalSeeds(record.seeds),
    retiredSeeds: toInternalSeeds(record.retiredSeeds ?? []),
    configVersion: record.configVersion,
  });
  return {
    ref: `custom:${record.id}`,
    kind: 'custom',
    id: record.id,
    name: record.name,
    seeds: toViewSeeds(normalized.seeds),
    retiredSeeds: toViewSeeds(normalized.retiredSeeds),
    configVersion: THEME_CONFIG.configVersion,
    updatedAt:
      record.updatedAt instanceof Date
        ? record.updatedAt.toISOString()
        : typeof record.updatedAt === 'string'
          ? record.updatedAt
          : undefined,
  };
}

export function validateAndNormalizePaletteInput(input: {
  name: string;
  seeds: ReadonlyArray<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
  retiredSeeds?: ReadonlyArray<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
}):
  | {
      ok: true;
      seeds: PaletteSeedEntry[];
      retiredSeeds: PaletteSeedEntry[];
      configVersion: number;
    }
  | { ok: false; message: string; fieldErrors?: Record<string, string> } {
  const activeRoles = seedRoles(THEME_CONFIG);
  const byRole = new Map<string, { role: string; hex: string; origin: 'user' | 'derived' }>();
  const fieldErrors: Record<string, string> = {};

  for (const s of input.seeds) {
    if (!isAllowedRole(s.role)) {
      return { ok: false, message: `Unsupported seed role "${s.role}".` };
    }
    if (!isValidHex6(s.hex)) {
      fieldErrors[s.role] = 'Enter a valid 6-digit hex colour (for example #5B4BDB).';
      continue;
    }
    byRole.set(s.role, {
      role: s.role,
      hex: normalizeHex(s.hex),
      origin: s.origin === 'derived' ? 'derived' : 'user',
    });
  }

  for (const requiredRole of activeRoles) {
    if (!byRole.has(requiredRole) && !fieldErrors[requiredRole]) {
      // Missing active roles can be derived if at least primary or neutral exist; require explicit hex only if empty seeds
      if (byRole.size === 0) {
        fieldErrors[requiredRole] = 'Provide a 6-digit hex colour.';
      }
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      ok: false,
      message: 'Check the highlighted colour values.',
      fieldErrors,
    };
  }

  const normalized = normalizePalette({
    id: 'draft',
    name: input.name,
    seeds: toInternalSeeds(Array.from(byRole.values())),
    retiredSeeds: toInternalSeeds(input.retiredSeeds ?? []),
    configVersion: THEME_CONFIG.configVersion,
  });

  return {
    ok: true,
    seeds: toViewSeeds(normalized.seeds),
    retiredSeeds: toViewSeeds(normalized.retiredSeeds),
    configVersion: THEME_CONFIG.configVersion,
  };
}

export function resolveThemeBundle(
  activePaletteRef: string,
  customPalettes: readonly CustomPaletteInputRecord[],
): ResolvedThemeBundle {
  let target: StoredPalette | null = null;
  let view: PaletteDataView | null = null;
  let resolvedRef = activePaletteRef;
  let fellBackToDefault = false;

  if (activePaletteRef.startsWith('builtin:')) {
    const builtin = BUILTIN_PALETTES.find((p) => p.id === activePaletteRef);
    if (builtin) {
      target = {
        id: builtin.id,
        name: builtin.name,
        seeds: builtin.seeds,
        configVersion: builtin.configVersion,
      };
      view = {
        ref: builtin.id,
        kind: 'builtin',
        id: builtin.id,
        name: builtin.name,
        seeds: toViewSeeds(builtin.seeds),
        retiredSeeds: [],
        configVersion: builtin.configVersion,
      };
    }
  } else if (activePaletteRef.startsWith('custom:')) {
    const customId = activePaletteRef.slice('custom:'.length);
    const found = customPalettes.find((p) => p.id === customId);
    if (found) {
      const seeds = toInternalSeeds(found.seeds);
      const retired = toInternalSeeds(found.retiredSeeds ?? []);
      target = {
        id: `custom:${found.id}`,
        name: found.name,
        seeds,
        retiredSeeds: retired,
        configVersion: found.configVersion,
      };
      view = toCustomPaletteView(found);
    }
  }

  if (!target || !view) {
    fellBackToDefault = activePaletteRef !== DEFAULT_PALETTE.id;
    resolvedRef = DEFAULT_PALETTE.id;
    target = {
      id: DEFAULT_PALETTE.id,
      name: DEFAULT_PALETTE.name,
      seeds: DEFAULT_PALETTE.seeds,
      configVersion: DEFAULT_PALETTE.configVersion,
    };
    view = {
      ref: DEFAULT_PALETTE.id,
      kind: 'builtin',
      id: DEFAULT_PALETTE.id,
      name: DEFAULT_PALETTE.name,
      seeds: toViewSeeds(DEFAULT_PALETTE.seeds),
      retiredSeeds: [],
      configVersion: DEFAULT_PALETTE.configVersion,
    };
  }

  const generated = generateTheme(target);
  return {
    activeRef: resolvedRef,
    fellBackToDefault,
    palette: view,
    cssText: tokensToCssText(generated.light, generated.dark),
    lightCssVars: tokensToCssVarRecord(generated.light),
    darkCssVars: tokensToCssVarRecord(generated.dark),
    adjustments: generated.adjustments,
    warnings: generated.warnings,
    signature: generated.signature,
  };
}
