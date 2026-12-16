import {
  ROLE_PRIORITY,
  type SeedRole,
  THEME_CONFIG,
  type ThemeConfiguration,
  seedRoles,
} from '../config';
import type { Seed } from '../palettes/builtins';
import { type HexColor, hctToHex, hexToHct, normalizeHex } from './color-math';

export type StoredPalette = {
  id: string;
  name: string;
  seeds: readonly Seed[];
  retiredSeeds?: readonly Seed[];
  configVersion: number;
};

export type NormalizedPalette = {
  id: string;
  name: string;
  seeds: Seed[];
  retiredSeeds: Seed[];
  configVersion: number;
  derivedCount: number;
};

/**
 * §10.5 Rule-based derivation for missing core roles or newly expanded accentK slots.
 */
export function deriveSeedForRole(
  role: SeedRole,
  pool: ReadonlyMap<SeedRole, Seed>,
): HexColor {
  const primaryHex = pool.get('primary')?.hex ?? '#5B4BDB';
  const neutralHex = pool.get('neutral')?.hex ?? '#F4F1EA';
  const primary = hexToHct(primaryHex);
  const neutral = hexToHct(neutralHex);

  if (role === 'primary') {
    return normalizeHex(primaryHex);
  }
  if (role === 'neutral') {
    return normalizeHex(neutralHex);
  }
  if (role === 'secondary') {
    return hctToHex(primary.hue, primary.chroma / 3, primary.tone);
  }
  if (role === 'tertiary') {
    return hctToHex(primary.hue + 60, primary.chroma * 0.8, primary.tone);
  }
  if (role === 'neutralVariant') {
    return hctToHex(neutral.hue, Math.min(neutral.chroma + 8, 24), neutral.tone);
  }
  if (role.startsWith('accent')) {
    const k = Number.parseInt(role.slice('accent'.length), 10) || 1;
    return hctToHex(primary.hue + k * 137.5, Math.max(primary.chroma, 36), 50);
  }
  return normalizeHex(primaryHex);
}

/**
 * §10.11 Normalizes a stored palette against the current THEME_CONFIG.
 * Seeds are keyed by role so 5 -> 3 -> 5 round-trips restore user colors losslessly via retiredSeeds.
 */
export function normalizePalette(
  stored: StoredPalette,
  cfg: ThemeConfiguration = THEME_CONFIG,
): NormalizedPalette {
  const activeRoles = seedRoles(cfg);
  const activeSet = new Set<SeedRole>(activeRoles);

  const pool = new Map<SeedRole, Seed>();
  for (const s of stored.retiredSeeds ?? []) {
    pool.set(s.role, {
      role: s.role,
      hex: normalizeHex(s.hex),
      origin: s.origin,
    });
  }
  for (const s of stored.seeds) {
    pool.set(s.role, {
      role: s.role,
      hex: normalizeHex(s.hex),
      origin: s.origin,
    });
  }

  let derivedCount = 0;
  const seeds: Seed[] = activeRoles.map((role) => {
    const existing = pool.get(role);
    if (existing) {
      return existing;
    }
    derivedCount += 1;
    return {
      role,
      hex: deriveSeedForRole(role, pool),
      origin: 'derived',
    };
  });

  const retiredSeeds: Seed[] = [];
  for (const role of ROLE_PRIORITY) {
    if (!activeSet.has(role)) {
      const existing = pool.get(role);
      if (existing) {
        retiredSeeds.push(existing);
      }
    }
  }
  // Preserve any extra retired roles beyond ROLE_PRIORITY if ever present
  for (const [role, seed] of pool.entries()) {
    if (!activeSet.has(role) && !ROLE_PRIORITY.includes(role)) {
      retiredSeeds.push(seed);
    }
  }

  return {
    id: stored.id,
    name: stored.name,
    seeds,
    retiredSeeds,
    configVersion: cfg.configVersion,
    derivedCount,
  };
}

/**
 * §10.9 Optional "Suggest arrangement" helper: proposes assigning the lightest low-chroma seed
 * to neutral, darkest low-chroma to neutralVariant, and strongest chroma seeds to primary/secondary/tertiary.
 */
export function suggestSeedArrangement(seeds: readonly Seed[]): Seed[] {
  if (seeds.length < 3) return [...seeds];
  const pool = [...seeds].map((s) => ({ ...s, hct: hexToHct(s.hex) }));
  const assigned = new Map<SeedRole, Seed>();

  // Pick neutral = highest tone among low-chroma (or highest tone overall if all vibrant)
  const neutralCandidate = [...pool].sort((a, b) => {
    const aCalm = a.hct.chroma <= 24 ? 1 : 0;
    const bCalm = b.hct.chroma <= 24 ? 1 : 0;
    if (bCalm !== aCalm) return bCalm - aCalm;
    return b.hct.tone - a.hct.tone;
  })[0]!;
  assigned.set('neutral', { role: 'neutral', hex: neutralCandidate.hex, origin: neutralCandidate.origin });

  let remaining = pool.filter((item) => item !== neutralCandidate);
  if (seeds.some((s) => s.role === 'neutralVariant') && remaining.length > 0) {
    const nvCandidate = [...remaining].sort((a, b) => a.hct.chroma - b.hct.chroma || a.hct.tone - b.hct.tone)[0]!;
    assigned.set('neutralVariant', {
      role: 'neutralVariant',
      hex: nvCandidate.hex,
      origin: nvCandidate.origin,
    });
    remaining = remaining.filter((item) => item !== nvCandidate);
  }

  // Assign remaining roles ordered by chroma descending (primary -> secondary -> tertiary -> accents)
  remaining.sort((a, b) => b.hct.chroma - a.hct.chroma);
  const remainingRoles = seeds
    .map((s) => s.role)
    .filter((role) => !assigned.has(role));

  remainingRoles.forEach((role, idx) => {
    const pick = remaining[idx];
    if (pick) {
      assigned.set(role, { role, hex: pick.hex, origin: pick.origin });
    }
  });

  return seeds.map((s) => assigned.get(s.role) ?? s);
}
