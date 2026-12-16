'use client';

import * as React from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import InputAdornment from '@mui/material/InputAdornment';
import ListItemText from '@mui/material/ListItemText';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import FilterListRoundedIcon from '@mui/icons-material/FilterListRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import {
  ANALYTICS_PRESET_LABELS,
  type AnalyticsDatePreset,
  type AnalyticsFilterCriteria,
  type AnalyticsMemberOption,
  resolveAnalyticsDateRange,
} from '@/domain/analytics/analytics';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategoryValue,
} from '@/domain/expenses/categories';
import { parseRupeeInput } from '@/domain/money/paise';
import { sanitizeDecimalInput } from '@/features/money/sanitize-decimal-input';
import { billoVars } from '@/theme/mui/theme';

export type ChartFilterDraft = {
  preset: AnalyticsDatePreset | 'INHERIT';
  fromDate: string;
  toDate: string;
  memberUserIds: string[];
  categories: ExpenseCategoryValue[];
  minAmountText: string;
  maxAmountText: string;
};

export const EMPTY_CHART_FILTER_DRAFT: ChartFilterDraft = {
  preset: 'INHERIT',
  fromDate: '',
  toDate: '',
  memberUserIds: [],
  categories: [],
  minAmountText: '',
  maxAmountText: '',
};

export function countActiveOverrides(draft: ChartFilterDraft): number {
  let count = 0;
  if (draft.preset !== 'INHERIT') count += 1;
  if (draft.memberUserIds.length > 0) count += 1;
  if (draft.categories.length > 0) count += 1;
  if (draft.minAmountText.trim() || draft.maxAmountText.trim()) count += 1;
  return count;
}

export function resolveDraftToCriteria(
  draft: ChartFilterDraft,
  todayIst: string,
  base?: AnalyticsFilterCriteria,
): AnalyticsFilterCriteria {
  let fromDate = base?.fromDate;
  let toDate = base?.toDate;
  if (draft.preset !== 'INHERIT') {
    const resolved = resolveAnalyticsDateRange(
      draft.preset,
      todayIst,
      draft.fromDate || undefined,
      draft.toDate || undefined,
    );
    fromDate = resolved.fromDate;
    toDate = resolved.toDate;
  }

  const parsedMin = draft.minAmountText.trim()
    ? parseRupeeInput(draft.minAmountText)
    : null;
  const parsedMax = draft.maxAmountText.trim()
    ? parseRupeeInput(draft.maxAmountText)
    : null;

  const minAmountPaise =
    parsedMin && parsedMin.ok ? parsedMin.value : base?.minAmountPaise;
  const maxAmountPaise =
    parsedMax && parsedMax.ok ? parsedMax.value : base?.maxAmountPaise;

  return {
    groupId: base?.groupId,
    fromDate,
    toDate,
    memberUserIds:
      draft.memberUserIds.length > 0 ? draft.memberUserIds : base?.memberUserIds,
    categories:
      draft.categories.length > 0 ? draft.categories : base?.categories,
    minAmountPaise,
    maxAmountPaise,
  };
}

export function ChartFilterControls({
  title,
  draft,
  onChange,
  members,
  todayIst,
  hideCategories = false,
  compactToggle = true,
  showDateSelect = true,
}: {
  title?: string;
  draft: ChartFilterDraft;
  onChange: (next: ChartFilterDraft) => void;
  members: readonly AnalyticsMemberOption[];
  todayIst: string;
  hideCategories?: boolean;
  compactToggle?: boolean;
  showDateSelect?: boolean;
}) {
  const [open, setOpen] = React.useState(!compactToggle);
  const activeCount = countActiveOverrides(draft);

  const memberNameMap = React.useMemo(
    () => new Map(members.map((m) => [m.userId, m.name])),
    [members],
  );

  const colCount =
    (showDateSelect ? 1 : 0) + (hideCategories ? 0 : 1) + 3; // whom + min + max

  const fieldSurfaceSx = {
    '& .MuiOutlinedInput-root': {
      bgcolor: `color-mix(in srgb, ${billoVars.color.surface.raised} 44%, transparent)`,
      borderRadius: 2.5,
      '& fieldset': {
        borderColor: billoVars.color.glass.border,
      },
      '&:hover fieldset': {
        borderColor: billoVars.color.border.default,
      },
    },
  };

  const controls = (
    <Box
      sx={{
        mt: compactToggle ? 1.5 : 0,
        pt: compactToggle ? 1.5 : 1.75,
        borderTop: `1px solid ${billoVars.color.border.subtle}`,
      }}
    >
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: {
            xs: '1fr',
            sm: 'repeat(2, minmax(0, 1fr))',
            lg: `repeat(${colCount}, minmax(0, 1fr))`,
          },
          gap: 1.5,
          alignItems: 'center',
        }}
      >
        {showDateSelect ? (
          <TextField
            select
            size="small"
            label="Dates"
            value={draft.preset}
            onChange={(e) =>
              onChange({
                ...draft,
                preset: e.target.value as ChartFilterDraft['preset'],
              })
            }
            fullWidth
            sx={fieldSurfaceSx}
            slotProps={{
              inputLabel: { shrink: true },
            }}
          >
            {compactToggle ? (
              <MenuItem value="INHERIT">Match global range</MenuItem>
            ) : null}
            {(['THIS_MONTH', 'LAST_MONTH', 'LAST_3_MONTHS', 'THIS_YEAR', 'ALL_TIME', 'CUSTOM'] as const).map(
              (key) => (
                <MenuItem key={key} value={key}>
                  {ANALYTICS_PRESET_LABELS[key]}
                </MenuItem>
              ),
            )}
          </TextField>
        ) : null}

        <TextField
          select
          size="small"
          label="Include whom"
          value={draft.memberUserIds}
          onChange={(e) => {
            const val = e.target.value;
            onChange({
              ...draft,
              memberUserIds: typeof val === 'string' ? val.split(',') : val,
            });
          }}
          fullWidth
          sx={fieldSurfaceSx}
          slotProps={{
            inputLabel: { shrink: true },
            select: {
              multiple: true,
              displayEmpty: true,
              renderValue: (selected) => {
                const list = selected as string[];
                if (list.length === 0) return 'All members';
                return list.map((id) => memberNameMap.get(id) ?? 'Member').join(', ');
              },
            },
          }}
        >
          {members.map((m) => (
            <MenuItem key={m.userId} value={m.userId}>
              <Checkbox checked={draft.memberUserIds.includes(m.userId)} size="small" />
              <ListItemText primary={m.name} />
            </MenuItem>
          ))}
        </TextField>

        {!hideCategories ? (
          <TextField
            select
            size="small"
            label="What (categories)"
            value={draft.categories}
            onChange={(e) => {
              const val = e.target.value;
              onChange({
                ...draft,
                categories: (typeof val === 'string' ? val.split(',') : val) as ExpenseCategoryValue[],
              });
            }}
            fullWidth
            sx={fieldSurfaceSx}
            slotProps={{
              inputLabel: { shrink: true },
              select: {
                multiple: true,
                displayEmpty: true,
                renderValue: (selected) => {
                  const list = selected as ExpenseCategoryValue[];
                  if (list.length === 0) return 'All categories';
                  if (list.length <= 2) {
                    return list.map((c) => EXPENSE_CATEGORY_LABELS[c]).join(', ');
                  }
                  return `${list.length} categories`;
                },
              },
            }}
          >
            {EXPENSE_CATEGORIES.map((c) => (
              <MenuItem key={c} value={c}>
                <Checkbox checked={draft.categories.includes(c)} size="small" />
                <ListItemText primary={EXPENSE_CATEGORY_LABELS[c]} />
              </MenuItem>
            ))}
          </TextField>
        ) : null}

        <TextField
          size="small"
          label="Min amount"
          placeholder="0"
          value={draft.minAmountText}
          onChange={(e) =>
            onChange({
              ...draft,
              minAmountText: sanitizeDecimalInput(e.target.value, 7),
            })
          }
          fullWidth
          sx={fieldSurfaceSx}
          slotProps={{
            htmlInput: { inputMode: 'decimal' },
            inputLabel: { shrink: true },
            input: {
              startAdornment: <InputAdornment position="start">₹</InputAdornment>,
            },
          }}
        />

        <TextField
          size="small"
          label="Max amount"
          placeholder="Any"
          value={draft.maxAmountText}
          onChange={(e) =>
            onChange({
              ...draft,
              maxAmountText: sanitizeDecimalInput(e.target.value, 7),
            })
          }
          fullWidth
          sx={fieldSurfaceSx}
          slotProps={{
            htmlInput: { inputMode: 'decimal' },
            inputLabel: { shrink: true },
            input: {
              startAdornment: <InputAdornment position="start">₹</InputAdornment>,
            },
          }}
        />
      </Box>

      {draft.preset === 'CUSTOM' ? (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ mt: 1.5 }}>
          <TextField
            type="date"
            size="small"
            label="From (IST)"
            value={draft.fromDate}
            onChange={(e) => onChange({ ...draft, fromDate: e.target.value })}
            sx={fieldSurfaceSx}
            slotProps={{ htmlInput: { max: todayIst }, inputLabel: { shrink: true } }}
          />
          <TextField
            type="date"
            size="small"
            label="To (IST)"
            value={draft.toDate}
            onChange={(e) => onChange({ ...draft, toDate: e.target.value })}
            sx={fieldSurfaceSx}
            slotProps={{ htmlInput: { max: todayIst }, inputLabel: { shrink: true } }}
          />
        </Stack>
      ) : null}

      {compactToggle && activeCount > 0 ? (
        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 1 }}>
          <Button
            size="small"
            startIcon={<RestartAltRoundedIcon fontSize="small" />}
            onClick={() => onChange(EMPTY_CHART_FILTER_DRAFT)}
          >
            Clear {title ? `${title} ` : ''}filters
          </Button>
        </Stack>
      ) : null}
    </Box>
  );

  if (!compactToggle) {
    return controls;
  }

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center">
        <Chip
          clickable
          size="small"
          icon={<FilterListRoundedIcon fontSize="small" />}
          label={activeCount > 0 ? `Filters (${activeCount})` : 'Filter chart'}
          onClick={() => setOpen((v) => !v)}
          sx={{
            fontWeight: 600,
            border: `1px solid ${billoVars.color.glass.border}`,
            bgcolor:
              activeCount > 0
                ? billoVars.color.primary.container
                : `color-mix(in srgb, ${billoVars.color.surface.raised} 42%, transparent)`,
            color:
              activeCount > 0
                ? billoVars.color.primary.onContainer
                : billoVars.color.text.secondary,
          }}
        />
        {activeCount > 0 ? (
          <Typography variant="caption" sx={{ color: billoVars.color.primary.main, fontWeight: 600 }}>
            Custom slice active
          </Typography>
        ) : null}
      </Stack>
      <Collapse in={open}>{controls}</Collapse>
    </Box>
  );
}
