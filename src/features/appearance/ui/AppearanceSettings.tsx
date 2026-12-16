'use client';

import type { StoredPaletteRecord } from '@/application/ports/palettes';
import {
  createCustomPaletteAction,
  deleteCustomPaletteAction,
  selectPaletteAction,
  updateCustomPaletteAction,
} from '@/features/appearance/actions';
import { PaletteEditorPanel } from '@/theme/ui/PaletteEditorPanel';

export function AppearanceSettings({
  activePaletteRef,
  customPalettes,
}: {
  activePaletteRef: string;
  customPalettes: StoredPaletteRecord[];
}) {
  return (
    <PaletteEditorPanel
      initialActivePaletteRef={activePaletteRef}
      initialCustomPalettes={customPalettes.map((p) => ({
        id: p.id,
        name: p.name,
        seeds: p.seeds,
        retiredSeeds: p.retiredSeeds,
        configVersion: p.configVersion,
        updatedAt: p.updatedAt,
      }))}
      onSelectPalette={(paletteRef) => selectPaletteAction({ paletteRef })}
      onCreatePalette={(input) => createCustomPaletteAction(input)}
      onUpdatePalette={(input) => updateCustomPaletteAction(input)}
      onDeletePalette={(id) => deleteCustomPaletteAction({ id })}
    />
  );
}
