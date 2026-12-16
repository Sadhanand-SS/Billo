import type { Prisma } from '@prisma/client';
import type {
  CreatePaletteInput,
  PalettePort,
  PaletteSeedDto,
  StoredPaletteRecord,
  UpdatePaletteInput,
} from '@/application/ports/palettes';
import { prisma } from '@/infrastructure/db/prisma';

function parseSeedArray(value: Prisma.JsonValue): PaletteSeedDto[] {
  if (!Array.isArray(value)) return [];
  const result: PaletteSeedDto[] = [];
  for (const item of value) {
    if (
      item &&
      typeof item === 'object' &&
      !Array.isArray(item) &&
      typeof (item as Record<string, unknown>).role === 'string' &&
      typeof (item as Record<string, unknown>).hex === 'string'
    ) {
      const rec = item as Record<string, unknown>;
      result.push({
        role: rec.role as string,
        hex: rec.hex as string,
        origin: rec.origin === 'derived' ? 'derived' : 'user',
      });
    }
  }
  return result;
}

function toRecord(row: {
  id: string;
  ownerUserId: string;
  name: string;
  seeds: Prisma.JsonValue;
  retiredSeeds: Prisma.JsonValue;
  configVersion: number;
  createdAt: Date;
  updatedAt: Date;
}): StoredPaletteRecord {
  return {
    id: row.id,
    ownerUserId: row.ownerUserId,
    name: row.name,
    seeds: parseSeedArray(row.seeds),
    retiredSeeds: parseSeedArray(row.retiredSeeds),
    configVersion: row.configVersion,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaPaletteRepository implements PalettePort {
  async listByOwner(ownerUserId: string): Promise<StoredPaletteRecord[]> {
    const rows = await prisma.palette.findMany({
      where: { ownerUserId },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
    });
    return rows.map(toRecord);
  }

  async findById(id: string): Promise<StoredPaletteRecord | null> {
    const row = await prisma.palette.findUnique({
      where: { id },
    });
    return row ? toRecord(row) : null;
  }

  async findByOwnerAndNameInsensitive(
    ownerUserId: string,
    name: string,
    excludeId?: string,
  ): Promise<StoredPaletteRecord | null> {
    const row = await prisma.palette.findFirst({
      where: {
        ownerUserId,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    return row ? toRecord(row) : null;
  }

  async create(input: CreatePaletteInput): Promise<StoredPaletteRecord> {
    const row = await prisma.palette.create({
      data: {
        ownerUserId: input.ownerUserId,
        name: input.name,
        seeds: input.seeds as unknown as Prisma.InputJsonValue,
        retiredSeeds: input.retiredSeeds as unknown as Prisma.InputJsonValue,
        configVersion: input.configVersion,
      },
    });
    return toRecord(row);
  }

  async update(input: UpdatePaletteInput): Promise<StoredPaletteRecord> {
    const row = await prisma.palette.update({
      where: { id: input.id },
      data: {
        name: input.name,
        seeds: input.seeds as unknown as Prisma.InputJsonValue,
        retiredSeeds: input.retiredSeeds as unknown as Prisma.InputJsonValue,
        configVersion: input.configVersion,
      },
    });
    return toRecord(row);
  }

  async delete(id: string): Promise<void> {
    await prisma.palette.delete({
      where: { id },
    });
  }
}
