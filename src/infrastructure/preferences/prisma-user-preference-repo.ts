import type {
  ThemeModeValue,
  UserPreferencePort,
  UserPreferenceRecord,
} from '@/application/ports/preferences';
import { prisma } from '@/infrastructure/db/prisma';

export class PrismaUserPreferenceRepository implements UserPreferencePort {
  async getOrDefault(userId: string): Promise<UserPreferenceRecord> {
    const row = await prisma.userPreference.findUnique({
      where: { userId },
    });
    if (!row) {
      return {
        userId,
        themeMode: 'SYSTEM',
        activePaletteRef: 'builtin:billo',
      };
    }
    return {
      userId: row.userId,
      themeMode: row.themeMode,
      activePaletteRef: row.activePaletteRef,
    };
  }

  async setThemeMode(userId: string, themeMode: ThemeModeValue): Promise<void> {
    await prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        themeMode,
        activePaletteRef: 'builtin:billo',
      },
      update: {
        themeMode,
      },
    });
  }

  async setActivePaletteRef(userId: string, activePaletteRef: string): Promise<void> {
    await prisma.userPreference.upsert({
      where: { userId },
      create: {
        userId,
        themeMode: 'SYSTEM',
        activePaletteRef,
      },
      update: {
        activePaletteRef,
      },
    });
  }
}
