import { THEME_CONFIG, type SeedRole, seedRoles } from '../config';

export type Seed = {
  role: SeedRole;
  hex: `#${string}`;
  origin: 'user' | 'derived';
};

export type BuiltinPalette = {
  id: `builtin:${string}`;
  slug: string;
  name: string;
  seeds: readonly Seed[];
  configVersion: number;
};

function makeSeeds(entries: Record<'primary' | 'neutral' | 'secondary' | 'tertiary' | 'neutralVariant', `#${string}`>): readonly Seed[] {
  const roles = seedRoles(THEME_CONFIG);
  return roles.map((role) => {
    const hex = entries[role as keyof typeof entries];
    return {
      role,
      hex,
      origin: 'user',
    };
  });
}

export const BUILTIN_PALETTES: readonly BuiltinPalette[] = [
  {
    id: 'builtin:billo',
    slug: 'billo',
    name: 'Billo',
    configVersion: THEME_CONFIG.configVersion,
    seeds: makeSeeds({
      primary: '#5B4BDB',
      neutral: '#F4F1EA',
      secondary: '#1FA97A',
      tertiary: '#F2A541',
      neutralVariant: '#4A4458',
    }),
  },
  {
    id: 'builtin:masala',
    slug: 'masala',
    name: 'Masala',
    configVersion: THEME_CONFIG.configVersion,
    seeds: makeSeeds({
      primary: '#C0392B',
      neutral: '#F5EBDD',
      secondary: '#2E7D4F',
      tertiary: '#C9A24B',
      neutralVariant: '#4E342E',
    }),
  },
  {
    id: 'builtin:monsoon',
    slug: 'monsoon',
    name: 'Monsoon',
    configVersion: THEME_CONFIG.configVersion,
    seeds: makeSeeds({
      primary: '#1E6FA8',
      neutral: '#E9EEF2',
      secondary: '#2A9D8F',
      tertiary: '#E9C46A',
      neutralVariant: '#3D4A57',
    }),
  },
  {
    id: 'builtin:lotus',
    slug: 'lotus',
    name: 'Lotus',
    configVersion: THEME_CONFIG.configVersion,
    seeds: makeSeeds({
      primary: '#D04F8A',
      neutral: '#FBF0F4',
      secondary: '#7A5BC7',
      tertiary: '#F29E6D',
      neutralVariant: '#5A4450',
    }),
  },
] as const;

export const DEFAULT_PALETTE = BUILTIN_PALETTES[0]!;
