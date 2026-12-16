export type SeedRole =
  | 'primary'
  | 'neutral'
  | 'secondary'
  | 'tertiary'
  | 'neutralVariant'
  | `accent${number}`;

/** Stable, ordered role list. The first N entries are the seed roles for a count of N. */
export const ROLE_PRIORITY: readonly SeedRole[] = [
  'primary',
  'neutral',
  'secondary',
  'tertiary',
  'neutralVariant',
  'accent1',
  'accent2',
  'accent3',
  'accent4',
  'accent5',
  'accent6',
  'accent7',
] as const;

export type ThemeConfiguration = {
  seedColorCount: number;
  configVersion: number;
  chartSeriesCount: number;
};

/** Single source of truth for the configured seed count (N = 5 in v1). */
export const THEME_CONFIG: ThemeConfiguration = {
  seedColorCount: 5,
  configVersion: 1,
  chartSeriesCount: 8,
} as const;

export function seedRoles(cfg: ThemeConfiguration = THEME_CONFIG): readonly SeedRole[] {
  return ROLE_PRIORITY.slice(0, cfg.seedColorCount);
}
