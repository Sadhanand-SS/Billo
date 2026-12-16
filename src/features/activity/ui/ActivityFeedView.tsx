'use client';

import * as React from 'react';
import Link from 'next/link';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import type { ActivityAuditAction } from '@/application/ports/activity';
import { formatINR } from '@/domain/money/paise';
import {
  type SerializedActivityFeed,
  type SerializedActivityItem,
  listActivityFeedAction,
} from '@/features/activity/actions';
import { DashboardLiveSync } from '@/features/ledger/ui/DashboardLiveSync';
import { formatNetDeltaSummary } from '@/features/money/format-net-delta';
import { billoVars } from '@/theme/mui/theme';

const ACTION_LABELS: Record<ActivityAuditAction, string> = {
  GROUP_CREATED: 'Group created',
  GROUP_UPDATED: 'Group updated',
  GROUP_ARCHIVED: 'Group archived',
  GROUP_UNARCHIVED: 'Group unarchived',
  INVITATION_CREATED: 'Invite created',
  INVITATION_REVOKED: 'Invite revoked',
  MEMBER_JOINED: 'Member joined',
  INVITATION_DECLINED: 'Invite declined',
  MEMBER_LEFT: 'Member left',
  MEMBER_REMOVED: 'Member removed',
  OWNERSHIP_TRANSFERRED: 'Ownership transferred',
  EXPENSE_CREATED: 'Expense added',
  EXPENSE_UPDATED: 'Expense edited',
  EXPENSE_DELETED: 'Expense deleted',
  EXPENSES_ARCHIVED: 'Expenses archived',
  EXPENSES_RESTORED: 'Expenses restored',
  SETTLEMENT_CREATED: 'Settlement recorded',
  SETTLEMENT_VOIDED: 'Settlement voided',
};

function formatIstTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso));
}

function describeActivity(item: SerializedActivityItem, currentUserId: string): string {
  const actor = item.actorUserId === currentUserId ? 'You' : item.actorName;
  const after = item.after ?? {};
  const before = item.before ?? {};

  switch (item.action) {
    case 'EXPENSE_CREATED': {
      const desc = typeof after.description === 'string' ? after.description : 'an expense';
      const amt = typeof after.amountPaise === 'number' ? formatINR(after.amountPaise) : '';
      return `${actor} added "${desc}"${amt ? ` (${amt})` : ''}`;
    }
    case 'EXPENSE_UPDATED': {
      const desc = typeof after.description === 'string' ? after.description : 'an expense';
      const oldAmt = typeof before.amountPaise === 'number' ? formatINR(before.amountPaise) : null;
      const newAmt = typeof after.amountPaise === 'number' ? formatINR(after.amountPaise) : null;
      if (oldAmt && newAmt && oldAmt !== newAmt) {
        return `${actor} edited "${desc}" (${oldAmt} → ${newAmt})`;
      }
      return `${actor} edited "${desc}"`;
    }
    case 'EXPENSE_DELETED': {
      const desc = typeof before.description === 'string' ? before.description : 'an expense';
      const amt = typeof before.amountPaise === 'number' ? formatINR(before.amountPaise) : '';
      return `${actor} deleted "${desc}"${amt ? ` (${amt})` : ''}`;
    }
    case 'EXPENSES_ARCHIVED': {
      const expCount = typeof after.archivedCount === 'number' ? after.archivedCount : 0;
      const setCount =
        typeof after.archivedSettlementCount === 'number' ? after.archivedSettlementCount : 0;
      const parts = [`${expCount} ${expCount === 1 ? 'expense' : 'expenses'}`];
      if (setCount > 0) {
        parts.push(`${setCount} ${setCount === 1 ? 'settlement' : 'settlements'}`);
      }
      return `${actor} archived ${parts.join(' and ')}`;
    }
    case 'EXPENSES_RESTORED': {
      if (after.singleRestore === true && typeof after.description === 'string') {
        return `${actor} restored "${after.description}" from archive`;
      }
      const expCount = typeof after.restoredCount === 'number' ? after.restoredCount : 0;
      const setCount =
        typeof after.restoredSettlementCount === 'number' ? after.restoredSettlementCount : 0;
      const voidedCount =
        typeof after.voidedOrphanedSettlementCount === 'number'
          ? after.voidedOrphanedSettlementCount
          : 0;
      const parts: string[] = [];
      if (expCount > 0) parts.push(`${expCount} ${expCount === 1 ? 'expense' : 'expenses'}`);
      if (setCount > 0) parts.push(`${setCount} ${setCount === 1 ? 'settlement' : 'settlements'}`);
      const restoredPhrase =
        parts.length > 0 ? `${actor} restored ${parts.join(' and ')}` : `${actor} reviewed archived records`;
      return voidedCount > 0
        ? `${restoredPhrase} and voided ${voidedCount} orphaned ${
            voidedCount === 1 ? 'settlement' : 'settlements'
          }`
        : restoredPhrase;
    }
    case 'SETTLEMENT_CREATED': {
      const fromId = typeof after.fromUserId === 'string' ? after.fromUserId : '';
      const toId = typeof after.toUserId === 'string' ? after.toUserId : '';
      const fromName = fromId === currentUserId ? 'You' : (item.memberNames[fromId] ?? 'Member');
      const toName = toId === currentUserId ? 'you' : (item.memberNames[toId] ?? 'Member');
      const amt = typeof after.amountPaise === 'number' ? formatINR(after.amountPaise) : '';
      return `${actor} recorded settlement: ${fromName} → ${toName}${amt ? ` (${amt})` : ''}`;
    }
    case 'SETTLEMENT_VOIDED': {
      const amt = typeof before.amountPaise === 'number' ? formatINR(before.amountPaise) : '';
      const reason = typeof after.voidReason === 'string' ? after.voidReason : '';
      return `${actor} voided a settlement${amt ? ` (${amt})` : ''}${reason ? ` — "${reason}"` : ''}`;
    }
    case 'GROUP_CREATED':
      return `${actor} created the group`;
    case 'GROUP_UPDATED':
      return `${actor} updated group details`;
    case 'GROUP_ARCHIVED':
      return `${actor} archived the group`;
    case 'GROUP_UNARCHIVED':
      return `${actor} unarchived the group`;
    case 'MEMBER_JOINED':
      return `${actor} joined the group`;
    case 'MEMBER_LEFT':
      return `${actor} left the group`;
    case 'MEMBER_REMOVED': {
      const targetName = item.memberNames[item.entityId] ?? 'a member';
      return `${actor} removed ${targetName}`;
    }
    case 'OWNERSHIP_TRANSFERRED':
      return `${actor} transferred group ownership`;
    case 'INVITATION_CREATED':
      return `${actor} created an invitation link`;
    case 'INVITATION_REVOKED':
      return `${actor} revoked an invitation link`;
    case 'INVITATION_DECLINED':
      return `${actor} declined an invitation`;
  }
}

function actionChipColors(action: ActivityAuditAction) {
  if (action === 'EXPENSE_DELETED' || action === 'SETTLEMENT_VOIDED' || action === 'MEMBER_REMOVED') {
    return {
      bg: billoVars.color.status.error.container,
      fg: billoVars.color.status.error.onContainer,
    };
  }
  if (action === 'SETTLEMENT_CREATED' || action === 'MEMBER_JOINED') {
    return {
      bg: billoVars.color.status.success.container,
      fg: billoVars.color.status.success.onContainer,
    };
  }
  if (action === 'EXPENSE_UPDATED') {
    return {
      bg: billoVars.color.secondary.container,
      fg: billoVars.color.secondary.onContainer,
    };
  }
  return {
    bg: billoVars.color.primary.container,
    fg: billoVars.color.primary.onContainer,
  };
}

export function ActivityFeedView({
  initialFeed,
  currentUserId,
}: {
  initialFeed: SerializedActivityFeed;
  currentUserId: string;
}) {
  const [feed, setFeed] = React.useState<SerializedActivityFeed>(initialFeed);
  const [selectedGroupId, setSelectedGroupId] = React.useState<string>('');
  const [loading, setLoading] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!selectedGroupId) {
      setFeed(initialFeed);
      return;
    }
    let active = true;
    void listActivityFeedAction(selectedGroupId).then((res) => {
      if (active && res.ok) {
        setFeed(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [initialFeed, selectedGroupId]);

  async function handleGroupChange(nextGroupId: string) {
    setSelectedGroupId(nextGroupId);
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await listActivityFeedAction(nextGroupId || undefined);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      setFeed(res.data);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Stack spacing={3}>
      <DashboardLiveSync latestAuditEventId={initialFeed.latestAuditId} />

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h1" component="h1">
            Activity
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
            Chronological audit feed of every expense, edit, settlement, and membership change.
          </Typography>
        </Box>

        {feed.groups.length > 0 ? (
          <TextField
            select
            size="small"
            label="Filter by group"
            value={selectedGroupId}
            onChange={(e) => void handleGroupChange(e.target.value)}
            sx={{ minWidth: 220 }}
            slotProps={{
              input: {
                endAdornment: loading ? <CircularProgress size={16} sx={{ mr: 2 }} /> : undefined,
              },
            }}
          >
            <MenuItem value="">All groups</MenuItem>
            {feed.groups.map((g) => (
              <MenuItem key={g.id} value={g.id}>
                {g.name}
              </MenuItem>
            ))}
          </TextField>
        ) : null}
      </Stack>

      {errorMsg ? (
        <Alert severity="error" icon={<ErrorOutlineRoundedIcon fontSize="inherit" />} role="alert">
          {errorMsg}
        </Alert>
      ) : null}

      {feed.items.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            p: { xs: 3, sm: 4 },
            borderRadius: 3,
            bgcolor: billoVars.color.surface.raised,
            border: `1px solid ${billoVars.color.border.subtle}`,
            textAlign: 'center',
          }}
        >
          <Stack spacing={1.25} alignItems="center">
            <HistoryRoundedIcon sx={{ fontSize: 36, color: billoVars.color.primary.main }} />
            <Typography variant="h2" component="h2">
              No activity yet
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Actions across your groups will appear here automatically.
            </Typography>
          </Stack>
        </Paper>
      ) : (
        <Paper
          elevation={0}
          sx={{
            borderRadius: 3,
            bgcolor: billoVars.color.surface.raised,
            border: `1px solid ${billoVars.color.border.subtle}`,
            overflow: 'hidden',
          }}
        >
          <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />}>
            {feed.items.map((item) => {
              const chipStyle = actionChipColors(item.action);
              const hasFinancialEffect = Object.values(item.netDelta).some((v) => v !== 0);
              return (
                <Box key={item.id} sx={{ p: { xs: 2, sm: 2.5 } }}>
                  <Stack
                    direction={{ xs: 'column', sm: 'row' }}
                    justifyContent="space-between"
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    spacing={1}
                  >
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <Chip
                        size="small"
                        label={ACTION_LABELS[item.action]}
                        sx={{
                          bgcolor: chipStyle.bg,
                          color: chipStyle.fg,
                          fontWeight: 600,
                        }}
                      />
                      {item.groupId && item.groupName ? (
                        <Chip
                          component={Link}
                          href={`/groups/${item.groupId}`}
                          clickable
                          size="small"
                          label={item.groupName}
                          sx={{
                            bgcolor: billoVars.color.surface.sunken,
                            color: billoVars.color.text.primary,
                            fontWeight: 600,
                          }}
                        />
                      ) : null}
                    </Stack>

                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      {formatIstTimestamp(item.occurredAt)}
                    </Typography>
                  </Stack>

                  <Typography variant="body1" fontWeight={600} sx={{ mt: 1 }}>
                    {describeActivity(item, currentUserId)}
                  </Typography>

                  {hasFinancialEffect ? (
                    <Typography
                      variant="caption"
                      sx={{
                        display: 'block',
                        mt: 0.5,
                        color: billoVars.color.text.secondary,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      Balance effect: {formatNetDeltaSummary(item.netDelta, item.memberNames, currentUserId)}
                    </Typography>
                  ) : null}
                </Box>
              );
            })}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
