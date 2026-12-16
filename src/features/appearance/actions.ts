'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { z } from 'zod';
import { type ActionResult, fail, ok } from '@/application/errors';
import type { PaletteSeedDto, StoredPaletteRecord } from '@/application/ports/palettes';
import type { ThemeModeValue } from '@/application/ports/preferences';
import { paletteUseCases } from '@/composition/appearance';
import { getServerSession, setUserThemeMode } from '@/composition/auth';

const themeModeSchema = z.enum(['light', 'dark', 'system']);

const TO_DB_MODE: Record<'light' | 'dark' | 'system', ThemeModeValue> = {
  light: 'LIGHT',
  dark: 'DARK',
  system: 'SYSTEM',
};

const seedInputSchema = z.object({
  role: z.string().trim().min(1).max(32),
  hex: z.string().trim().min(4).max(16),
  origin: z.enum(['user', 'derived']).optional(),
});

const selectPaletteSchema = z.object({
  paletteRef: z.string().trim().min(1).max(80),
});

const createPaletteSchema = z.object({
  name: z.string().trim().min(1, 'Palette name is required.').max(40, 'Keep name within 40 characters.'),
  seeds: z.array(seedInputSchema).min(1),
  retiredSeeds: z.array(seedInputSchema).optional(),
  activate: z.boolean().optional(),
});

const updatePaletteSchema = z.object({
  id: z.string().uuid('Invalid palette id.'),
  name: z.string().trim().min(1, 'Palette name is required.').max(40, 'Keep name within 40 characters.'),
  seeds: z.array(seedInputSchema).min(1),
  retiredSeeds: z.array(seedInputSchema).optional(),
  activate: z.boolean().optional(),
});

const deletePaletteSchema = z.object({
  id: z.string().uuid('Invalid palette id.'),
});

function revalidateAppearanceRoutes() {
  revalidatePath('/', 'layout');
  revalidatePath('/profile');
  revalidatePath('/dashboard');
  revalidatePath('/groups');
}

export async function setThemeModeAction(
  rawMode: unknown,
): Promise<ActionResult<{ mode: 'light' | 'dark' | 'system' }>> {
  const parsed = themeModeSchema.safeParse(rawMode);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid theme mode.');
  }

  try {
    const session = await getServerSession(await headers());
    if (session) {
      await setUserThemeMode(session.user.id, TO_DB_MODE[parsed.data]);
    }
    return ok({ mode: parsed.data });
  } catch {
    return fail('INTERNAL', 'Could not save theme preference.');
  }
}

export async function selectPaletteAction(
  rawInput: unknown,
): Promise<ActionResult<{ activePaletteRef: string }>> {
  const parsed = selectPaletteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid palette selection.');
  }
  try {
    const res = await paletteUseCases.selectPalette({
      paletteRef: parsed.data.paletteRef,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateAppearanceRoutes();
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not update your active palette.');
  }
}

export type SerializedCustomPalette = {
  id: string;
  name: string;
  seeds: PaletteSeedDto[];
  retiredSeeds: PaletteSeedDto[];
  configVersion: number;
  updatedAt: string;
};

function serializePalette(p: StoredPaletteRecord): SerializedCustomPalette {
  return {
    id: p.id,
    name: p.name,
    seeds: p.seeds,
    retiredSeeds: p.retiredSeeds,
    configVersion: p.configVersion,
    updatedAt: p.updatedAt.toISOString(),
  };
}

export async function createCustomPaletteAction(
  rawInput: unknown,
): Promise<ActionResult<{ palette: SerializedCustomPalette; activePaletteRef: string }>> {
  const parsed = createPaletteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', parsed.error.issues[0]?.message ?? 'Check the palette fields.');
  }
  try {
    const res = await paletteUseCases.createCustomPalette({
      ...parsed.data,
      headers: await headers(),
    });
    if (!res.ok) return res;
    revalidateAppearanceRoutes();
    return ok({
      palette: serializePalette(res.data.palette),
      activePaletteRef: res.data.activePaletteRef,
    });
  } catch {
    return fail('INTERNAL', 'Could not save your custom palette.');
  }
}

export async function updateCustomPaletteAction(
  rawInput: unknown,
): Promise<ActionResult<{ palette: SerializedCustomPalette; activePaletteRef: string }>> {
  const parsed = updatePaletteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', parsed.error.issues[0]?.message ?? 'Check the palette fields.');
  }
  try {
    const res = await paletteUseCases.updateCustomPalette({
      ...parsed.data,
      headers: await headers(),
    });
    if (!res.ok) return res;
    revalidateAppearanceRoutes();
    return ok({
      palette: serializePalette(res.data.palette),
      activePaletteRef: res.data.activePaletteRef,
    });
  } catch {
    return fail('INTERNAL', 'Could not update your custom palette.');
  }
}

export async function deleteCustomPaletteAction(
  rawInput: unknown,
): Promise<ActionResult<{ deletedId: string; activePaletteRef: string }>> {
  const parsed = deletePaletteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid palette id.');
  }
  try {
    const res = await paletteUseCases.deleteCustomPalette({
      id: parsed.data.id,
      headers: await headers(),
    });
    if (res.ok) {
      revalidateAppearanceRoutes();
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not delete the palette.');
  }
}
