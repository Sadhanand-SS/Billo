'use client';

import * as React from 'react';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ColorLensRoundedIcon from '@mui/icons-material/ColorLensRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import DeleteOutlineRoundedIcon from '@mui/icons-material/DeleteOutlineRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import PaletteRoundedIcon from '@mui/icons-material/PaletteRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import VisibilityRoundedIcon from '@mui/icons-material/VisibilityRounded';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import FormControlLabel from '@mui/material/FormControlLabel';
import Grid from '@mui/material/Grid';
import IconButton from '@mui/material/IconButton';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { useRouter } from 'next/navigation';
import type { ActionResult } from '@/application/errors';
import { useBilloThemeRuntime } from '@/components/BilloThemeProvider';
import { THEME_CONFIG, type SeedRole, seedRoles } from '../config';
import { isValidHex6, normalizeHex } from '../engine/color-math';
import { generateTheme } from '../engine/generate-theme';
import { normalizePalette, suggestSeedArrangement } from '../engine/normalize-palette';
import { billoGlassCardSx, billoGlassInsetSx, billoVars } from '../mui/theme';
import { DEFAULT_PALETTE, type Seed } from '../palettes/builtins';
import {
  type CustomPaletteInputRecord,
  type PaletteDataView,
  type PaletteSeedEntry,
  listBuiltinPaletteViews,
  resolveThemeBundle,
  toCustomPaletteView,
} from '../runtime';
import { tokensToCssText } from '../tokens/css-vars';
import { ThemePreviewFrame } from './ThemePreviewFrame';

const ROLE_META: Record<string, { label: string; drives: string }> = {
  primary: {
    label: 'Primary',
    drives: 'Drives primary buttons, active tabs, and lead chart series.',
  },
  neutral: {
    label: 'Base (neutral)',
    drives: 'Drives app canvas, surface cards, and frosted glass base.',
  },
  secondary: {
    label: 'Secondary',
    drives: 'Drives supporting badges, secondary buttons, and chips.',
  },
  tertiary: {
    label: 'Accent (tertiary)',
    drives: 'Drives accent pills, avatars, and secondary chart series.',
  },
  neutralVariant: {
    label: 'Ink & outlines',
    drives: 'Drives subtle borders, dividers, and muted secondary text.',
  },
};

function getRoleMeta(role: SeedRole) {
  if (ROLE_META[role]) return ROLE_META[role];
  if (role.startsWith('accent')) {
    const idx = role.slice('accent'.length);
    return {
      label: `Extra accent ${idx}`,
      drives: 'Drives extended accent containers and chart series hues.',
    };
  }
  return { label: role, drives: 'Drives semantic theme accents.' };
}

type DraftEditorState = {
  mode: 'create' | 'edit';
  editingId?: string;
  name: string;
  hexByRole: Record<string, string>;
  originByRole: Record<string, 'user' | 'derived'>;
  retiredSeeds: PaletteSeedEntry[];
};

function buildDraftFromSeeds(
  name: string,
  seeds: readonly PaletteSeedEntry[],
  retiredSeeds: readonly PaletteSeedEntry[],
  mode: 'create' | 'edit',
  editingId?: string,
): DraftEditorState {
  const hexByRole: Record<string, string> = {};
  const originByRole: Record<string, 'user' | 'derived'> = {};
  const activeRoles = seedRoles(THEME_CONFIG);

  const normalized = normalizePalette({
    id: editingId ?? 'draft',
    name,
    seeds: seeds
      .filter((s) => isValidHex6(s.hex))
      .map((s) => ({
        role: s.role as SeedRole,
        hex: normalizeHex(s.hex),
        origin: s.origin,
      })),
    retiredSeeds: retiredSeeds
      .filter((s) => isValidHex6(s.hex))
      .map((s) => ({
        role: s.role as SeedRole,
        hex: normalizeHex(s.hex),
        origin: s.origin,
      })),
    configVersion: THEME_CONFIG.configVersion,
  });

  for (const role of activeRoles) {
    const match = normalized.seeds.find((s) => s.role === role);
    hexByRole[role] = match?.hex ?? '#5B4BDB';
    originByRole[role] = match?.origin ?? 'derived';
  }

  return {
    mode,
    editingId,
    name,
    hexByRole,
    originByRole,
    retiredSeeds: normalized.retiredSeeds.map((s) => ({
      role: s.role,
      hex: s.hex,
      origin: s.origin,
    })),
  };
}

export type PaletteEditorPanelProps = {
  initialActivePaletteRef: string;
  initialCustomPalettes: CustomPaletteInputRecord[];
  onSelectPalette: (paletteRef: string) => Promise<ActionResult<{ activePaletteRef: string }>>;
  onCreatePalette: (input: {
    name: string;
    seeds: PaletteSeedEntry[];
    retiredSeeds: PaletteSeedEntry[];
    activate: boolean;
  }) => Promise<ActionResult<{ palette: CustomPaletteInputRecord; activePaletteRef: string }>>;
  onUpdatePalette: (input: {
    id: string;
    name: string;
    seeds: PaletteSeedEntry[];
    retiredSeeds: PaletteSeedEntry[];
    activate: boolean;
  }) => Promise<ActionResult<{ palette: CustomPaletteInputRecord; activePaletteRef: string }>>;
  onDeletePalette: (id: string) => Promise<ActionResult<{ deletedId: string; activePaletteRef: string }>>;
};

export function PaletteEditorPanel({
  initialActivePaletteRef,
  initialCustomPalettes,
  onSelectPalette,
  onCreatePalette,
  onUpdatePalette,
  onDeletePalette,
}: PaletteEditorPanelProps) {
  const router = useRouter();
  const { applyLiveThemeCss } = useBilloThemeRuntime();

  const [activeRef, setActiveRef] = React.useState(initialActivePaletteRef);
  const [customRecords, setCustomRecords] = React.useState<CustomPaletteInputRecord[]>(
    initialCustomPalettes,
  );
  const [busyRef, setBusyRef] = React.useState<string | null>(null);
  const [savingDraft, setSavingDraft] = React.useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);
  const [banner, setBanner] = React.useState<{ severity: 'success' | 'error'; message: string } | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [draft, setDraft] = React.useState<DraftEditorState | null>(null);
  const [previewOnPage, setPreviewOnPage] = React.useState(false);
  const [mobilePreviewScheme, setMobilePreviewScheme] = React.useState<'light' | 'dark'>('light');
  const [showAudit, setShowAudit] = React.useState(false);

  const activeRoles = React.useMemo(() => seedRoles(THEME_CONFIG), []);
  const builtins = React.useMemo(() => listBuiltinPaletteViews(), []);
  const customViews = React.useMemo(
    () => customRecords.map((rec) => toCustomPaletteView(rec)),
    [customRecords],
  );

  // Sync if server props change after router refresh
  React.useEffect(() => {
    setActiveRef(initialActivePaletteRef);
  }, [initialActivePaletteRef]);

  React.useEffect(() => {
    setCustomRecords(initialCustomPalettes);
  }, [initialCustomPalettes]);

  // Build live generated theme for the currently edited draft (or current active palette)
  const draftSeedList: Seed[] = React.useMemo(() => {
    if (!draft) return [];
    const fallbackSeeds = DEFAULT_PALETTE.seeds;
    return activeRoles.map((role) => {
      const candidate = (draft.hexByRole[role] ?? '').trim();
      const valid = isValidHex6(candidate);
      const fallback = fallbackSeeds.find((s) => s.role === role)?.hex ?? '#5B4BDB';
      return {
        role,
        hex: valid ? normalizeHex(candidate) : fallback,
        origin: draft.originByRole[role] ?? 'user',
      };
    });
  }, [draft, activeRoles]);

  const draftPreview = React.useMemo(() => {
    if (!draft) return null;
    return generateTheme({
      id: draft.editingId ? `custom:${draft.editingId}` : 'draft:preview',
      name: draft.name || 'Custom palette',
      seeds: draftSeedList,
      retiredSeeds: draft.retiredSeeds.map((s) => ({
        role: s.role as SeedRole,
        hex: normalizeHex(s.hex),
        origin: s.origin,
      })),
      configVersion: THEME_CONFIG.configVersion,
    });
  }, [draft, draftSeedList]);

  // Apply temporary live preview on page if toggled on
  React.useEffect(() => {
    if (previewOnPage && draft && draftPreview) {
      applyLiveThemeCss(
        tokensToCssText(draftPreview.light, draftPreview.dark),
        activeRef,
      );
    } else {
      const bundle = resolveThemeBundle(activeRef, customRecords);
      applyLiveThemeCss(bundle.cssText, bundle.activeRef);
    }
  }, [previewOnPage, draft, draftPreview, activeRef, customRecords, applyLiveThemeCss]);

  function openCustomizerFromPalette(palette: PaletteDataView) {
    setBanner(null);
    setFieldErrors({});
    setDraft(
      buildDraftFromSeeds(
        `${palette.name} copy`,
        palette.seeds,
        palette.retiredSeeds,
        'create',
      ),
    );
  }

  function openEditCustom(palette: PaletteDataView) {
    setBanner(null);
    setFieldErrors({});
    setDraft(
      buildDraftFromSeeds(
        palette.name,
        palette.seeds,
        palette.retiredSeeds,
        'edit',
        palette.id,
      ),
    );
  }

  function openBlankCustom() {
    setBanner(null);
    setFieldErrors({});
    const base = DEFAULT_PALETTE;
    openCustomizerFromPalette({
      ref: base.id,
      kind: 'builtin',
      id: base.id,
      name: 'My',
      seeds: base.seeds.map((s) => ({ role: s.role, hex: s.hex, origin: s.origin })),
      retiredSeeds: [],
      configVersion: base.configVersion,
    });
  }

  function closeDraft() {
    setPreviewOnPage(false);
    setDraft(null);
    setFieldErrors({});
    const bundle = resolveThemeBundle(activeRef, customRecords);
    applyLiveThemeCss(bundle.cssText, bundle.activeRef);
  }

  async function handleSelectPalette(ref: string) {
    setBanner(null);
    setBusyRef(ref);
    setPreviewOnPage(false);
    const optimisticBundle = resolveThemeBundle(ref, customRecords);
    applyLiveThemeCss(optimisticBundle.cssText, optimisticBundle.activeRef);

    const res = await onSelectPalette(ref);
    setBusyRef(null);
    if (!res.ok) {
      const revert = resolveThemeBundle(activeRef, customRecords);
      applyLiveThemeCss(revert.cssText, revert.activeRef);
      setBanner({ severity: 'error', message: res.message });
      return;
    }

    setActiveRef(res.data.activePaletteRef);
    const finalBundle = resolveThemeBundle(res.data.activePaletteRef, customRecords);
    applyLiveThemeCss(finalBundle.cssText, finalBundle.activeRef);
    setBanner({ severity: 'success', message: 'Theme palette updated.' });
    router.refresh();
  }

  function handleSeedChange(role: SeedRole, nextRaw: string) {
    if (!draft) return;
    setFieldErrors((prev) => {
      if (!prev[role]) return prev;
      const copy = { ...prev };
      delete copy[role];
      return copy;
    });
    setDraft({
      ...draft,
      hexByRole: {
        ...draft.hexByRole,
        [role]: nextRaw,
      },
      originByRole: {
        ...draft.originByRole,
        [role]: 'user',
      },
    });
  }

  function handleSuggestArrangement() {
    if (!draft) return;
    const arranged = suggestSeedArrangement(draftSeedList);
    const nextHexByRole: Record<string, string> = { ...draft.hexByRole };
    const nextOriginByRole: Record<string, 'user' | 'derived'> = { ...draft.originByRole };
    for (const s of arranged) {
      nextHexByRole[s.role] = s.hex;
      nextOriginByRole[s.role] = 'user';
    }
    setDraft({
      ...draft,
      hexByRole: nextHexByRole,
      originByRole: nextOriginByRole,
    });
  }

  async function handleSaveDraft(activateAfterSave: boolean) {
    if (!draft) return;
    setBanner(null);

    const nextFieldErrors: Record<string, string> = {};
    const trimmedName = draft.name.trim();
    if (trimmedName.length < 1 || trimmedName.length > 40) {
      nextFieldErrors.name = 'Enter a palette name between 1 and 40 characters.';
    }

    const payloadSeeds: PaletteSeedEntry[] = [];
    for (const role of activeRoles) {
      const raw = (draft.hexByRole[role] ?? '').trim();
      const withHash = raw.startsWith('#') ? raw : `#${raw}`;
      if (!isValidHex6(withHash)) {
        nextFieldErrors[role] = 'Use a 6-digit hex colour such as #5B4BDB.';
      } else {
        payloadSeeds.push({
          role,
          hex: normalizeHex(withHash),
          origin: draft.originByRole[role] ?? 'user',
        });
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setBanner({ severity: 'error', message: 'Check the highlighted palette fields.' });
      return;
    }

    setSavingDraft(true);
    setFieldErrors({});

    if (draft.mode === 'create') {
      const res = await onCreatePalette({
        name: trimmedName,
        seeds: payloadSeeds,
        retiredSeeds: draft.retiredSeeds,
        activate: activateAfterSave,
      });
      setSavingDraft(false);
      if (!res.ok) {
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        setBanner({ severity: 'error', message: res.message });
        return;
      }
      const nextCustom = [res.data.palette, ...customRecords];
      setCustomRecords(nextCustom);
      setActiveRef(res.data.activePaletteRef);
      setPreviewOnPage(false);
      setDraft(null);
      const bundle = resolveThemeBundle(res.data.activePaletteRef, nextCustom);
      applyLiveThemeCss(bundle.cssText, bundle.activeRef);
      setBanner({
        severity: 'success',
        message: activateAfterSave
          ? `Saved and applied "${res.data.palette.name}".`
          : `Saved custom palette "${res.data.palette.name}".`,
      });
      router.refresh();
      return;
    }

    if (draft.editingId) {
      const res = await onUpdatePalette({
        id: draft.editingId,
        name: trimmedName,
        seeds: payloadSeeds,
        retiredSeeds: draft.retiredSeeds,
        activate: activateAfterSave,
      });
      setSavingDraft(false);
      if (!res.ok) {
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        setBanner({ severity: 'error', message: res.message });
        return;
      }
      const nextCustom = customRecords.map((item) =>
        item.id === res.data.palette.id ? res.data.palette : item,
      );
      setCustomRecords(nextCustom);
      setActiveRef(res.data.activePaletteRef);
      setPreviewOnPage(false);
      setDraft(null);
      const bundle = resolveThemeBundle(res.data.activePaletteRef, nextCustom);
      applyLiveThemeCss(bundle.cssText, bundle.activeRef);
      setBanner({
        severity: 'success',
        message: `Updated "${res.data.palette.name}".`,
      });
      router.refresh();
    }
  }

  async function handleDeleteCustom(id: string) {
    setBanner(null);
    const ref = `custom:${id}`;
    setBusyRef(ref);
    const res = await onDeletePalette(id);
    setBusyRef(null);
    setConfirmDeleteId(null);

    if (!res.ok) {
      setBanner({ severity: 'error', message: res.message });
      return;
    }

    const nextCustom = customRecords.filter((item) => item.id !== id);
    setCustomRecords(nextCustom);
    setActiveRef(res.data.activePaletteRef);
    if (draft?.editingId === id) {
      setDraft(null);
      setPreviewOnPage(false);
    }
    const bundle = resolveThemeBundle(res.data.activePaletteRef, nextCustom);
    applyLiveThemeCss(bundle.cssText, bundle.activeRef);
    setBanner({
      severity: 'success',
      message:
        activeRef === ref
          ? 'Custom palette deleted. Switched back to Billo default.'
          : 'Custom palette deleted.',
    });
    router.refresh();
  }

  return (
    <Paper
      elevation={0}
      sx={{
        ...billoGlassCardSx,
        p: { xs: 2.25, sm: 3 },
        borderRadius: 3,
      }}
    >
      <Stack spacing={3}>
        {/* Header */}
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center">
              <PaletteRoundedIcon sx={{ color: billoVars.color.primary.main }} />
              <Typography variant="h2" component="h2" sx={{ fontSize: '1.25rem' }}>
                Appearance &amp; Palette Studio
              </Typography>
            </Stack>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
              Pick a built-in theme or craft your own {THEME_CONFIG.seedColorCount}-colour palette.
              Contrast and light/dark harmony are enforced automatically.
            </Typography>
          </Box>
          {!draft && (
            <Button
              variant="contained"
              startIcon={<ColorLensRoundedIcon />}
              onClick={openBlankCustom}
              sx={{ flexShrink: 0 }}
            >
              Create custom palette
            </Button>
          )}
        </Stack>

        {banner && (
          <Alert severity={banner.severity} onClose={() => setBanner(null)}>
            {banner.message}
          </Alert>
        )}

        {/* Palette Editor Drawer/Section when active */}
        {draft && draftPreview && (
          <Box
            sx={{
              ...billoGlassInsetSx,
              p: { xs: 2, sm: 2.5 },
              borderRadius: 3,
            }}
          >
            <Stack spacing={2.5}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', sm: 'center' }}
                spacing={1.5}
              >
                <Box>
                  <Typography variant="h3" sx={{ fontSize: '1.05rem' }}>
                    {draft.mode === 'create' ? 'New custom palette' : `Editing "${draft.name}"`}
                  </Typography>
                  <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                    Changes preview live below before you save.
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={previewOnPage}
                        onChange={(e) => setPreviewOnPage(e.target.checked)}
                      />
                    }
                    label={
                      <Stack direction="row" spacing={0.5} alignItems="center">
                        <VisibilityRoundedIcon sx={{ fontSize: 16 }} />
                        <Typography variant="caption" fontWeight={600}>
                          Preview across app
                        </Typography>
                      </Stack>
                    }
                  />
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<AutoAwesomeRoundedIcon />}
                    onClick={handleSuggestArrangement}
                  >
                    Suggest arrangement
                  </Button>
                </Stack>
              </Stack>

              <TextField
                label="Palette name"
                size="small"
                value={draft.name}
                onChange={(e) => {
                  setFieldErrors((prev) => {
                    const copy = { ...prev };
                    delete copy.name;
                    return copy;
                  });
                  setDraft({ ...draft, name: e.target.value });
                }}
                error={Boolean(fieldErrors.name)}
                helperText={fieldErrors.name ?? '1–40 characters, unique among your palettes'}
                sx={{ maxWidth: 360 }}
              />

              {/* Dynamic N Seed Rows from seedRoles(THEME_CONFIG) */}
              <Grid container spacing={1.5}>
                {activeRoles.map((role) => {
                  const meta = getRoleMeta(role);
                  const rawHex = draft.hexByRole[role] ?? '';
                  const pickerHex = isValidHex6(rawHex) ? normalizeHex(rawHex) : '#5B4BDB';
                  const isDerived = draft.originByRole[role] === 'derived';
                  return (
                    <Grid key={role} size={{ xs: 12, md: 6 }}>
                      <Box
                        sx={{
                          p: 1.5,
                          borderRadius: 2.5,
                          backgroundColor: billoVars.color.surface.raised,
                          border: `1px solid ${billoVars.color.border.subtle}`,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.5,
                        }}
                      >
                        <Box
                          component="label"
                          sx={{
                            position: 'relative',
                            width: 40,
                            height: 40,
                            borderRadius: 2,
                            flexShrink: 0,
                            backgroundColor: pickerHex,
                            border: `1px solid ${billoVars.color.border.strong}`,
                            cursor: 'pointer',
                            overflow: 'hidden',
                          }}
                        >
                          <Box
                            component="input"
                            type="color"
                            aria-label={`${meta.label} color picker`}
                            value={pickerHex}
                            onChange={(e) =>
                              handleSeedChange(role, (e.target as HTMLInputElement).value.toUpperCase())
                            }
                            sx={{
                              opacity: 0,
                              position: 'absolute',
                              inset: 0,
                              width: '100%',
                              height: '100%',
                              cursor: 'pointer',
                              border: 0,
                            }}
                          />
                        </Box>

                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Stack direction="row" spacing={0.75} alignItems="center">
                            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                              {meta.label}
                            </Typography>
                            {isDerived && (
                              <Chip label="Derived" size="small" sx={{ height: 18, fontSize: '0.65rem' }} />
                            )}
                          </Stack>
                          <Typography
                            variant="caption"
                            sx={{ color: billoVars.color.text.secondary, display: 'block', lineHeight: 1.3 }}
                          >
                            {meta.drives}
                          </Typography>
                        </Box>

                        <TextField
                          size="small"
                          label="Hex"
                          value={rawHex}
                          onChange={(e) => handleSeedChange(role, e.target.value.toUpperCase())}
                          error={Boolean(fieldErrors[role])}
                          helperText={fieldErrors[role]}
                          slotProps={{
                            htmlInput: {
                              maxLength: 7,
                              style: {
                                fontFamily: 'monospace',
                                fontSize: '0.825rem',
                                width: '7.5ch',
                              },
                            },
                          }}
                        />
                      </Box>
                    </Grid>
                  );
                })}
              </Grid>

              {/* Warnings */}
              {draftPreview.warnings.length > 0 && (
                <Stack spacing={1}>
                  {draftPreview.warnings.map((w, idx) => (
                    <Alert
                      key={`${w.kind}-${idx}`}
                      severity={w.kind === 'STATUS_CONFLICT' ? 'warning' : 'info'}
                    >
                      {w.message}
                    </Alert>
                  ))}
                </Stack>
              )}

              {/* Live Dual-Scheme Miniature Preview (§10.9) */}
              <Box>
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  sx={{ mb: 1.25 }}
                >
                  <Typography variant="subtitle2" fontWeight={700}>
                    Live light &amp; dark preview
                  </Typography>
                  <ToggleButtonGroup
                    size="small"
                    exclusive
                    value={mobilePreviewScheme}
                    onChange={(_e, val) => {
                      if (val) setMobilePreviewScheme(val);
                    }}
                    sx={{ display: { xs: 'inline-flex', md: 'none' } }}
                  >
                    <ToggleButton value="light">Light</ToggleButton>
                    <ToggleButton value="dark">Dark</ToggleButton>
                  </ToggleButtonGroup>
                </Stack>

                <Grid container spacing={2}>
                  <Grid
                    size={{ xs: 12, md: 6 }}
                    sx={{
                      display: {
                        xs: mobilePreviewScheme === 'light' ? 'block' : 'none',
                        md: 'block',
                      },
                    }}
                  >
                    <ThemePreviewFrame
                      tokens={draftPreview.light}
                      scheme="light"
                      paletteName={draft.name}
                    />
                  </Grid>
                  <Grid
                    size={{ xs: 12, md: 6 }}
                    sx={{
                      display: {
                        xs: mobilePreviewScheme === 'dark' ? 'block' : 'none',
                        md: 'block',
                      },
                    }}
                  >
                    <ThemePreviewFrame
                      tokens={draftPreview.dark}
                      scheme="dark"
                      paletteName={draft.name}
                    />
                  </Grid>
                </Grid>
              </Box>

              {/* Contrast Adjustment Report */}
              <Box
                sx={{
                  borderRadius: 2,
                  border: `1px solid ${billoVars.color.border.subtle}`,
                  backgroundColor: billoVars.color.surface.raised,
                  px: 1.5,
                  py: 1,
                }}
              >
                <Stack
                  direction="row"
                  justifyContent="space-between"
                  alignItems="center"
                  onClick={() => setShowAudit((v) => !v)}
                  sx={{ cursor: 'pointer' }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <ShieldRoundedIcon
                      sx={{
                        fontSize: 18,
                        color: billoVars.color.status.success.main,
                      }}
                    />
                    <Typography variant="body2" fontWeight={600}>
                      Contrast &amp; accessibility report
                    </Typography>
                    <Chip
                      size="small"
                      label={
                        draftPreview.adjustments.length === 0
                          ? 'WCAG AA clean · 0 shifts'
                          : `${draftPreview.adjustments.length} auto-adjusted`
                      }
                    />
                  </Stack>
                  <IconButton size="small" aria-label="Toggle contrast report">
                    <ExpandMoreRoundedIcon
                      sx={{
                        transform: showAudit ? 'rotate(180deg)' : 'rotate(0deg)',
                        transition: 'transform 150ms ease',
                      }}
                    />
                  </IconButton>
                </Stack>

                <Collapse in={showAudit}>
                  {draftPreview.adjustments.length === 0 ? (
                    <Typography
                      variant="caption"
                      sx={{ color: billoVars.color.text.secondary, display: 'block', mt: 1 }}
                    >
                      All text, button, border, chart, and frosted-glass contrast checks passed
                      without tone adjustments.
                    </Typography>
                  ) : (
                    <Stack spacing={0.75} sx={{ mt: 1.25 }}>
                      {draftPreview.adjustments.slice(0, 12).map((adj, idx) => (
                        <Typography
                          key={`${adj.token}-${idx}`}
                          variant="caption"
                          sx={{ color: billoVars.color.text.secondary }}
                        >
                          <strong>{adj.scheme}</strong> · <code>{adj.token}</code>:{' '}
                          {adj.requested} → {adj.used} ({adj.reason})
                        </Typography>
                      ))}
                      {draftPreview.adjustments.length > 12 && (
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          …and {draftPreview.adjustments.length - 12} more fine tone adjustments.
                        </Typography>
                      )}
                    </Stack>
                  )}
                </Collapse>
              </Box>

              {/* Save / Cancel Footer */}
              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                <Button
                  variant="contained"
                  disabled={savingDraft}
                  startIcon={
                    savingDraft ? <CircularProgress size={16} color="inherit" /> : undefined
                  }
                  onClick={() => handleSaveDraft(true)}
                >
                  {savingDraft ? 'Saving…' : 'Save & apply palette'}
                </Button>
                <Button
                  variant="outlined"
                  disabled={savingDraft}
                  onClick={() => handleSaveDraft(false)}
                >
                  Save to library
                </Button>
                <Button variant="text" disabled={savingDraft} onClick={closeDraft}>
                  Cancel
                </Button>
              </Stack>
            </Stack>
          </Box>
        )}

        {/* Built-in Palettes */}
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.25 }}>
            Built-in palettes
          </Typography>
          <Grid container spacing={1.5}>
            {builtins.map((item) => {
              const isActive = activeRef === item.ref;
              const isBusy = busyRef === item.ref;
              return (
                <Grid key={item.ref} size={{ xs: 12, sm: 6, lg: 3 }}>
                  <PaletteTile
                    palette={item}
                    isActive={isActive}
                    isBusy={isBusy}
                    disabled={Boolean(busyRef)}
                    onApply={() => handleSelectPalette(item.ref)}
                    onCustomize={() => openCustomizerFromPalette(item)}
                  />
                </Grid>
              );
            })}
          </Grid>
        </Box>

        {/* Custom Saved Palettes */}
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.25 }}>
            Your custom palettes ({customViews.length})
          </Typography>

          {customViews.length === 0 ? (
            <Box
              sx={{
                ...billoGlassInsetSx,
                p: 2.5,
                borderRadius: 2.5,
                borderStyle: 'dashed',
              }}
            >
              <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                You have not created a custom palette yet. Click{' '}
                <strong>Customise</strong> on any built-in theme or{' '}
                <strong>Create custom palette</strong> above to design one.
              </Typography>
            </Box>
          ) : (
            <Grid container spacing={1.5}>
              {customViews.map((item) => {
                const isActive = activeRef === item.ref;
                const isBusy = busyRef === item.ref;
                const confirmingDelete = confirmDeleteId === item.id;
                return (
                  <Grid key={item.ref} size={{ xs: 12, sm: 6, md: 4 }}>
                    <PaletteTile
                      palette={item}
                      isActive={isActive}
                      isBusy={isBusy}
                      disabled={Boolean(busyRef)}
                      onApply={() => handleSelectPalette(item.ref)}
                      onEdit={() => openEditCustom(item)}
                      onDuplicate={() => openCustomizerFromPalette(item)}
                      confirmingDelete={confirmingDelete}
                      onRequestDelete={() => setConfirmDeleteId(item.id)}
                      onCancelDelete={() => setConfirmDeleteId(null)}
                      onConfirmDelete={() => handleDeleteCustom(item.id)}
                    />
                  </Grid>
                );
              })}
            </Grid>
          )}
        </Box>
      </Stack>
    </Paper>
  );
}

function PaletteTile({
  palette,
  isActive,
  isBusy,
  disabled,
  onApply,
  onCustomize,
  onEdit,
  onDuplicate,
  confirmingDelete,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: {
  palette: PaletteDataView;
  isActive: boolean;
  isBusy: boolean;
  disabled: boolean;
  onApply: () => void;
  onCustomize?: () => void;
  onEdit?: () => void;
  onDuplicate?: () => void;
  confirmingDelete?: boolean;
  onRequestDelete?: () => void;
  onCancelDelete?: () => void;
  onConfirmDelete?: () => void;
}) {
  return (
    <Box
      sx={{
        p: 1.75,
        borderRadius: 2.5,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        gap: 1.5,
        backgroundColor: isActive
          ? billoVars.color.primary.container
          : `color-mix(in srgb, ${billoVars.color.surface.raised} 36%, transparent)`,
        border: `1.5px solid ${
          isActive ? billoVars.color.primary.main : billoVars.color.glass.border
        }`,
        transition: 'border-color 150ms ease, background-color 150ms ease',
      }}
    >
      <Box>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 700,
              color: isActive
                ? billoVars.color.primary.onContainer
                : billoVars.color.text.primary,
            }}
          >
            {palette.name}
          </Typography>
          {isActive && (
            <Chip
              size="small"
              icon={<CheckCircleRoundedIcon sx={{ fontSize: 14 }} />}
              label="Active"
              sx={{
                height: 22,
                fontSize: '0.7rem',
                fontWeight: 600,
                backgroundColor: billoVars.color.primary.main,
                color: billoVars.color.primary.on,
                '& .MuiChip-icon': { color: 'inherit' },
              }}
            />
          )}
        </Stack>

        {/* Swatch Bar */}
        <Stack direction="row" spacing={0.5} sx={{ mt: 1.25 }}>
          {palette.seeds.map((seed) => (
            <Tooltip key={seed.role} title={`${seed.role}: ${seed.hex}`}>
              <Box
                sx={{
                  flex: 1,
                  height: 22,
                  borderRadius: 1,
                  backgroundColor: seed.hex,
                  border: `1px solid ${billoVars.color.border.subtle}`,
                }}
              />
            </Tooltip>
          ))}
        </Stack>
      </Box>

      {confirmingDelete ? (
        <Stack direction="row" spacing={1} alignItems="center">
          <Button
            size="small"
            color="error"
            variant="contained"
            disabled={disabled}
            startIcon={isBusy ? <CircularProgress size={14} color="inherit" /> : undefined}
            onClick={onConfirmDelete}
          >
            Delete
          </Button>
          <Button size="small" variant="text" disabled={disabled} onClick={onCancelDelete}>
            Cancel
          </Button>
        </Stack>
      ) : (
        <Stack direction="row" spacing={0.75} alignItems="center" flexWrap="wrap" useFlexGap>
          <Button
            size="small"
            variant={isActive ? 'outlined' : 'contained'}
            disabled={isActive || disabled}
            startIcon={isBusy ? <CircularProgress size={14} color="inherit" /> : undefined}
            onClick={onApply}
          >
            {isActive ? 'Applied' : isBusy ? 'Applying…' : 'Apply'}
          </Button>
          {onCustomize && (
            <Button size="small" variant="text" onClick={onCustomize}>
              Customise
            </Button>
          )}
          {onEdit && (
            <Tooltip title="Edit palette">
              <IconButton size="small" aria-label={`Edit ${palette.name}`} onClick={onEdit}>
                <EditRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {onDuplicate && (
            <Tooltip title="Duplicate palette">
              <IconButton
                size="small"
                aria-label={`Duplicate ${palette.name}`}
                onClick={onDuplicate}
              >
                <ContentCopyRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {onRequestDelete && (
            <Tooltip title="Delete palette">
              <IconButton
                size="small"
                color="error"
                aria-label={`Delete ${palette.name}`}
                onClick={onRequestDelete}
              >
                <DeleteOutlineRoundedIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
        </Stack>
      )}
    </Box>
  );
}
