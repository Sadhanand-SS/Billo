export type PaletteSeedDto = {
  role: string;
  hex: string;
  origin: 'user' | 'derived';
};

export type StoredPaletteRecord = {
  id: string;
  ownerUserId: string;
  name: string;
  seeds: PaletteSeedDto[];
  retiredSeeds: PaletteSeedDto[];
  configVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

export type CreatePaletteInput = {
  ownerUserId: string;
  name: string;
  seeds: PaletteSeedDto[];
  retiredSeeds: PaletteSeedDto[];
  configVersion: number;
};

export type UpdatePaletteInput = {
  id: string;
  ownerUserId: string;
  name: string;
  seeds: PaletteSeedDto[];
  retiredSeeds: PaletteSeedDto[];
  configVersion: number;
};

export interface PalettePort {
  listByOwner(ownerUserId: string): Promise<StoredPaletteRecord[]>;
  findById(id: string): Promise<StoredPaletteRecord | null>;
  findByOwnerAndNameInsensitive(
    ownerUserId: string,
    name: string,
    excludeId?: string,
  ): Promise<StoredPaletteRecord | null>;
  create(input: CreatePaletteInput): Promise<StoredPaletteRecord>;
  update(input: UpdatePaletteInput): Promise<StoredPaletteRecord>;
  delete(id: string): Promise<void>;
}

export interface PaletteEnginePort {
  isBuiltinRef(ref: string): boolean;
  defaultPaletteRef(): string;
  validateAndNormalize(input: {
    name: string;
    seeds: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
    retiredSeeds?: Array<{ role: string; hex: string; origin?: 'user' | 'derived' }>;
  }):
    | {
        ok: true;
        seeds: PaletteSeedDto[];
        retiredSeeds: PaletteSeedDto[];
        configVersion: number;
      }
    | { ok: false; message: string; fieldErrors?: Record<string, string> };
}
