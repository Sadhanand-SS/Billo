import { createPaletteUseCases } from '@/application/use-cases/appearance/palette-use-cases';
import { requestCachedAuthProvider } from '@/composition/auth-provider';
import { StructuredJsonLogger, UuidGenerator } from '@/infrastructure/logging/json-logger';
import { PrismaPaletteRepository } from '@/infrastructure/preferences/prisma-palette-repo';
import { PrismaUserPreferenceRepository } from '@/infrastructure/preferences/prisma-user-preference-repo';
import {
  defaultPaletteRef,
  isBuiltinPaletteRef,
  validateAndNormalizePaletteInput,
} from '@/theme/runtime';

const preferenceRepo = new PrismaUserPreferenceRepository();
const paletteRepo = new PrismaPaletteRepository();
const ids = new UuidGenerator();
const logger = new StructuredJsonLogger();

export const paletteUseCases = createPaletteUseCases({
  authProvider: requestCachedAuthProvider,
  preferenceRepo,
  paletteRepo,
  paletteEngine: {
    isBuiltinRef: isBuiltinPaletteRef,
    defaultPaletteRef,
    validateAndNormalize: validateAndNormalizePaletteInput,
  },
  ids,
  logger,
});
