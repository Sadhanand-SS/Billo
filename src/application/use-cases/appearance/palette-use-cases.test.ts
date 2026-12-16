import { describe, expect, it } from 'vitest';
import type { AuthProviderPort, AuthSession, ClockPort, IdGeneratorPort, LoggerPort } from '@/application/ports/auth';
import type {
  CreatePaletteInput,
  PaletteEnginePort,
  PalettePort,
  StoredPaletteRecord,
  UpdatePaletteInput,
} from '@/application/ports/palettes';
import type { ThemeModeValue, UserPreferencePort, UserPreferenceRecord } from '@/application/ports/preferences';
import {
  defaultPaletteRef,
  isBuiltinPaletteRef,
  validateAndNormalizePaletteInput,
} from '@/theme/runtime';
import { createPaletteUseCases } from './palette-use-cases';

function createMemoryFixture(userId: string | null = 'user-1') {
  const preferences = new Map<string, UserPreferenceRecord>();
  const palettes = new Map<string, StoredPaletteRecord>();
  let seq = 0;

  const authProvider: AuthProviderPort = {
    async signUpWithEmail() {
      throw new Error('not used in test');
    },
    async signInWithEmail() {
      throw new Error('not used in test');
    },
    async signOutCurrent() {},
    async revokeAllSessions() {},
    async getSession(): Promise<AuthSession | null> {
      if (!userId) return null;
      return {
        user: {
          id: userId,
          email: 'user@example.com',
          name: 'User',
          createdAt: new Date(),
        },
        session: {
          id: 'session-1',
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      };
    },
  };

  const preferenceRepo: UserPreferencePort = {
    async getOrDefault(uid: string): Promise<UserPreferenceRecord> {
      return (
        preferences.get(uid) ?? {
          userId: uid,
          themeMode: 'SYSTEM',
          activePaletteRef: 'builtin:billo',
        }
      );
    },
    async setThemeMode(uid: string, themeMode: ThemeModeValue): Promise<void> {
      const cur = await this.getOrDefault(uid);
      preferences.set(uid, { ...cur, themeMode });
    },
    async setActivePaletteRef(uid: string, activePaletteRef: string): Promise<void> {
      const cur = await this.getOrDefault(uid);
      preferences.set(uid, { ...cur, activePaletteRef });
    },
  };

  const paletteRepo: PalettePort = {
    async listByOwner(ownerUserId: string) {
      return Array.from(palettes.values()).filter((p) => p.ownerUserId === ownerUserId);
    },
    async findById(id: string) {
      return palettes.get(id) ?? null;
    },
    async findByOwnerAndNameInsensitive(ownerUserId: string, name: string, excludeId?: string) {
      const target = name.toLowerCase();
      return (
        Array.from(palettes.values()).find(
          (p) =>
            p.ownerUserId === ownerUserId &&
            p.name.toLowerCase() === target &&
            p.id !== excludeId,
        ) ?? null
      );
    },
    async create(input: CreatePaletteInput) {
      seq += 1;
      const id = `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`;
      const record: StoredPaletteRecord = {
        id,
        ownerUserId: input.ownerUserId,
        name: input.name,
        seeds: input.seeds,
        retiredSeeds: input.retiredSeeds,
        configVersion: input.configVersion,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      palettes.set(id, record);
      return record;
    },
    async update(input: UpdatePaletteInput) {
      const existing = palettes.get(input.id);
      if (!existing) throw new Error('missing');
      const next: StoredPaletteRecord = {
        ...existing,
        name: input.name,
        seeds: input.seeds,
        retiredSeeds: input.retiredSeeds,
        configVersion: input.configVersion,
        updatedAt: new Date(),
      };
      palettes.set(input.id, next);
      return next;
    },
    async delete(id: string) {
      palettes.delete(id);
    },
  };

  const paletteEngine: PaletteEnginePort = {
    isBuiltinRef: isBuiltinPaletteRef,
    defaultPaletteRef,
    validateAndNormalize: validateAndNormalizePaletteInput,
  };

  const _clock: ClockPort = { now: () => new Date() };
  const ids: IdGeneratorPort = { nextId: () => `req-${++seq}` };
  const logger: LoggerPort = {
    info: () => {},
    error: () => {},
  };

  const useCases = createPaletteUseCases({
    authProvider,
    preferenceRepo,
    paletteRepo,
    paletteEngine,
    ids,
    logger,
  });

  return { useCases, preferences, palettes, _clock };
}

const SAMPLE_SEEDS = [
  { role: 'primary', hex: '#3E54AC' },
  { role: 'neutral', hex: '#F3EFEA' },
  { role: 'secondary', hex: '#655DBB' },
  { role: 'tertiary', hex: '#BFACE2' },
  { role: 'neutralVariant', hex: '#52526B' },
];

describe('palette use-cases', () => {
  it('creates, enforces case-insensitive uniqueness, selects, updates, and falls back to builtin:billo on delete', async () => {
    const { useCases } = createMemoryFixture('user-1');
    const headers = new Headers();

    const created = await useCases.createCustomPalette({
      name: 'Sunset Studio',
      seeds: SAMPLE_SEEDS,
      headers,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.data.activePaletteRef).toBe(`custom:${created.data.palette.id}`);

    const duplicate = await useCases.createCustomPalette({
      name: 'sunset studio',
      seeds: SAMPLE_SEEDS,
      headers,
    });
    expect(duplicate.ok).toBe(false);
    if (!duplicate.ok) {
      expect(duplicate.code).toBe('VALIDATION_FAILED');
    }

    const switchBuiltin = await useCases.selectPalette({
      paletteRef: 'builtin:masala',
      headers,
    });
    expect(switchBuiltin.ok).toBe(true);
    if (switchBuiltin.ok) {
      expect(switchBuiltin.data.activePaletteRef).toBe('builtin:masala');
    }

    const updated = await useCases.updateCustomPalette({
      id: created.data.palette.id,
      name: 'Sunset Indigo',
      seeds: SAMPLE_SEEDS.map((s) =>
        s.role === 'primary' ? { ...s, hex: '#2B3A67' } : s,
      ),
      activate: true,
      headers,
    });
    expect(updated.ok).toBe(true);
    if (updated.ok) {
      expect(updated.data.palette.name).toBe('Sunset Indigo');
      expect(updated.data.activePaletteRef).toBe(`custom:${created.data.palette.id}`);
    }

    const deleted = await useCases.deleteCustomPalette({
      id: created.data.palette.id,
      headers,
    });
    expect(deleted.ok).toBe(true);
    if (deleted.ok) {
      expect(deleted.data.activePaletteRef).toBe('builtin:billo');
    }
  });

  it('rejects invalid hex seeds and unowned custom palettes', async () => {
    const { useCases, palettes } = createMemoryFixture('user-1');
    const headers = new Headers();

    const badHex = await useCases.createCustomPalette({
      name: 'Broken',
      seeds: [{ role: 'primary', hex: '#12345G' }],
      headers,
    });
    expect(badHex.ok).toBe(false);

    const otherId = '11111111-1111-4111-8111-111111111111';
    palettes.set(otherId, {
      id: otherId,
      ownerUserId: 'user-2',
      name: 'Someone Else',
      seeds: SAMPLE_SEEDS.map((s) => ({ ...s, origin: 'user' as const })),
      retiredSeeds: [],
      configVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const stolen = await useCases.selectPalette({
      paletteRef: `custom:${otherId}`,
      headers,
    });
    expect(stolen.ok).toBe(false);
    if (!stolen.ok) {
      expect(stolen.code).toBe('FORBIDDEN');
    }
  });
});
