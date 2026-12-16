import { type ActionResult, fail, ok } from '@/application/errors';
import type { AuthProviderPort, IdGeneratorPort, LoggerPort } from '@/application/ports/auth';
import type {
  PaletteEnginePort,
  PalettePort,
  PaletteSeedDto,
  StoredPaletteRecord,
} from '@/application/ports/palettes';
import type { ThemeModeValue, UserPreferencePort } from '@/application/ports/preferences';

export type PaletteUseCaseDeps = {
  authProvider: AuthProviderPort;
  preferenceRepo: UserPreferencePort;
  paletteRepo: PalettePort;
  paletteEngine: PaletteEnginePort;
  ids: IdGeneratorPort;
  logger: LoggerPort;
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizePaletteName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ');
}

export function createPaletteUseCases(deps: PaletteUseCaseDeps) {
  return {
    async getAppearanceForUser(userId: string): Promise<{
      themeMode: ThemeModeValue;
      activePaletteRef: string;
      customPalettes: StoredPaletteRecord[];
    }> {
      const [pref, customPalettes] = await Promise.all([
        deps.preferenceRepo.getOrDefault(userId),
        deps.paletteRepo.listByOwner(userId),
      ]);
      return {
        themeMode: pref.themeMode,
        activePaletteRef: pref.activePaletteRef,
        customPalettes,
      };
    },

    async selectPalette(input: {
      paletteRef: string;
      headers: Headers;
    }): Promise<ActionResult<{ activePaletteRef: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to change your theme palette.');
      }

      const ref = input.paletteRef.trim();
      if (ref.startsWith('builtin:')) {
        if (!deps.paletteEngine.isBuiltinRef(ref)) {
          return fail('VALIDATION_FAILED', 'Unknown built-in palette selected.');
        }
      } else if (ref.startsWith('custom:')) {
        const customId = ref.slice('custom:'.length);
        if (!UUID_REGEX.test(customId)) {
          return fail('VALIDATION_FAILED', 'Invalid custom palette reference.');
        }
        const owned = await deps.paletteRepo.findById(customId);
        if (!owned || owned.ownerUserId !== session.user.id) {
          return fail('FORBIDDEN', 'You cannot activate a palette you do not own.');
        }
      } else {
        return fail('VALIDATION_FAILED', 'Invalid palette reference.');
      }

      await deps.preferenceRepo.setActivePaletteRef(session.user.id, ref);
      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'appearance.palette.selected',
        outcome: 'ok',
      });

      return ok({ activePaletteRef: ref });
    },

    async createCustomPalette(input: {
      name: string;
      seeds: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
      retiredSeeds?: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
      activate?: boolean;
      headers: Headers;
    }): Promise<ActionResult<{ palette: StoredPaletteRecord; activePaletteRef: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to save a custom palette.');
      }

      const name = normalizePaletteName(input.name);
      if (name.length < 1 || name.length > 40) {
        return fail('VALIDATION_FAILED', 'Palette name must be between 1 and 40 characters.', {
          name: 'Palette name must be between 1 and 40 characters.',
        });
      }

      const normalized = deps.paletteEngine.validateAndNormalize({
        name,
        seeds: input.seeds,
        retiredSeeds: input.retiredSeeds,
      });
      if (!normalized.ok) {
        return fail('VALIDATION_FAILED', normalized.message, normalized.fieldErrors);
      }

      const duplicate = await deps.paletteRepo.findByOwnerAndNameInsensitive(
        session.user.id,
        name,
      );
      if (duplicate) {
        return fail('VALIDATION_FAILED', 'You already have a custom palette with that name.', {
          name: 'You already have a custom palette with that name.',
        });
      }

      const created = await deps.paletteRepo.create({
        ownerUserId: session.user.id,
        name,
        seeds: normalized.seeds,
        retiredSeeds: normalized.retiredSeeds,
        configVersion: normalized.configVersion,
      });

      const shouldActivate = input.activate !== false;
      const pref = await deps.preferenceRepo.getOrDefault(session.user.id);
      const nextRef = shouldActivate ? `custom:${created.id}` : pref.activePaletteRef;
      if (shouldActivate) {
        await deps.preferenceRepo.setActivePaletteRef(session.user.id, nextRef);
      }

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'appearance.palette.created',
        outcome: 'ok',
      });

      return ok({ palette: created, activePaletteRef: nextRef });
    },

    async updateCustomPalette(input: {
      id: string;
      name: string;
      seeds: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
      retiredSeeds?: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
      activate?: boolean;
      headers: Headers;
    }): Promise<ActionResult<{ palette: StoredPaletteRecord; activePaletteRef: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to update a custom palette.');
      }
      if (!UUID_REGEX.test(input.id)) {
        return fail('VALIDATION_FAILED', 'Invalid palette id.');
      }

      const existing = await deps.paletteRepo.findById(input.id);
      if (!existing || existing.ownerUserId !== session.user.id) {
        return fail('FORBIDDEN', 'You cannot modify a palette you do not own.');
      }

      const name = normalizePaletteName(input.name);
      if (name.length < 1 || name.length > 40) {
        return fail('VALIDATION_FAILED', 'Palette name must be between 1 and 40 characters.', {
          name: 'Palette name must be between 1 and 40 characters.',
        });
      }

      const duplicate = await deps.paletteRepo.findByOwnerAndNameInsensitive(
        session.user.id,
        name,
        existing.id,
      );
      if (duplicate) {
        return fail('VALIDATION_FAILED', 'You already have another palette with that name.', {
          name: 'You already have another palette with that name.',
        });
      }

      const normalized = deps.paletteEngine.validateAndNormalize({
        name,
        seeds: input.seeds,
        retiredSeeds:
          input.retiredSeeds && input.retiredSeeds.length > 0
            ? input.retiredSeeds
            : existing.retiredSeeds,
      });
      if (!normalized.ok) {
        return fail('VALIDATION_FAILED', normalized.message, normalized.fieldErrors);
      }

      const updated = await deps.paletteRepo.update({
        id: existing.id,
        ownerUserId: session.user.id,
        name,
        seeds: normalized.seeds,
        retiredSeeds: normalized.retiredSeeds,
        configVersion: normalized.configVersion,
      });

      const pref = await deps.preferenceRepo.getOrDefault(session.user.id);
      const customRef = `custom:${updated.id}`;
      const shouldActivate = Boolean(input.activate);
      const nextRef = shouldActivate ? customRef : pref.activePaletteRef;
      if (shouldActivate && pref.activePaletteRef !== customRef) {
        await deps.preferenceRepo.setActivePaletteRef(session.user.id, customRef);
      }

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'appearance.palette.updated',
        outcome: 'ok',
      });

      return ok({ palette: updated, activePaletteRef: nextRef });
    },

    async deleteCustomPalette(input: {
      id: string;
      headers: Headers;
    }): Promise<ActionResult<{ deletedId: string; activePaletteRef: string }>> {
      const requestId = deps.ids.nextId();
      const session = await deps.authProvider.getSession(input.headers);
      if (!session) {
        return fail('UNAUTHENTICATED', 'Sign in to delete a custom palette.');
      }
      if (!UUID_REGEX.test(input.id)) {
        return fail('VALIDATION_FAILED', 'Invalid palette id.');
      }

      const existing = await deps.paletteRepo.findById(input.id);
      if (!existing || existing.ownerUserId !== session.user.id) {
        return fail('FORBIDDEN', 'You cannot delete a palette you do not own.');
      }

      const pref = await deps.preferenceRepo.getOrDefault(session.user.id);
      await deps.paletteRepo.delete(existing.id);

      let nextRef = pref.activePaletteRef;
      if (pref.activePaletteRef === `custom:${existing.id}`) {
        nextRef = deps.paletteEngine.defaultPaletteRef();
        await deps.preferenceRepo.setActivePaletteRef(session.user.id, nextRef);
      }

      deps.logger.info({
        requestId,
        userId: session.user.id,
        action: 'appearance.palette.deleted',
        outcome: 'ok',
      });

      return ok({ deletedId: existing.id, activePaletteRef: nextRef });
    },
  };
}

export type PaletteUseCases = ReturnType<typeof createPaletteUseCases>;
export type { PaletteSeedDto, StoredPaletteRecord };
