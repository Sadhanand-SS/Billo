'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AccountBalanceWalletRoundedIcon from '@mui/icons-material/AccountBalanceWalletRounded';
import ArrowDownwardRoundedIcon from '@mui/icons-material/ArrowDownwardRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import ArrowUpwardRoundedIcon from '@mui/icons-material/ArrowUpwardRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HistoryRoundedIcon from '@mui/icons-material/HistoryRounded';
import PaymentsRoundedIcon from '@mui/icons-material/PaymentsRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import type { GroupLedgerView } from '@/application/ports/ledger';
import { formatINR } from '@/domain/money/paise';
import type { SerializedSettlementItem } from '@/features/settlements/actions';
import { SettleUpDialog, type SettleUpPreset } from '@/features/settlements/ui/SettleUpDialog';
import { VoidSettlementDialog } from '@/features/settlements/ui/VoidSettlementDialog';
import { billoGlassCardSx, billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';

function formatSettledDateLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map((n) => Number.parseInt(n, 10));
  if (!y || !m || !d) return dateStr;
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(Date.UTC(y, m - 1, d)));
}

function NetStatusBadge({ netPaise }: { netPaise: number }) {
  if (netPaise > 0) {
    return (
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        sx={{ color: billoVars.color.finance.owed }}
      >
        <ArrowDownwardRoundedIcon fontSize="small" aria-hidden />
        <Typography
          variant="body2"
          fontWeight={700}
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          Gets back {formatINR(netPaise)}
        </Typography>
      </Stack>
    );
  }
  if (netPaise < 0) {
    return (
      <Stack
        direction="row"
        spacing={0.5}
        alignItems="center"
        sx={{ color: billoVars.color.finance.owes }}
      >
        <ArrowUpwardRoundedIcon fontSize="small" aria-hidden />
        <Typography
          variant="body2"
          fontWeight={700}
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          Owes {formatINR(-netPaise)}
        </Typography>
      </Stack>
    );
  }
  return (
    <Stack
      direction="row"
      spacing={0.5}
      alignItems="center"
      sx={{ color: billoVars.color.finance.settled }}
    >
      <CheckCircleRoundedIcon fontSize="small" aria-hidden />
      <Typography variant="body2" fontWeight={600} sx={{ fontVariantNumeric: 'tabular-nums' }}>
        All square
      </Typography>
    </Stack>
  );
}

export function BalancesTabPanel({
  groupId,
  ledger,
  settlements,
  currentUserId,
  canMutate,
  todayIst,
  onGoToExpenses,
  onSettlementMutated,
}: {
  groupId: string;
  ledger: GroupLedgerView | null;
  settlements: SerializedSettlementItem[];
  currentUserId: string;
  canMutate: boolean;
  todayIst: string;
  onGoToExpenses: () => void;
  onSettlementMutated: (message: string) => void;
}) {
  const router = useRouter();
  const [isRefreshing, startRefreshing] = React.useTransition();
  const [settleDialogOpen, setSettleDialogOpen] = React.useState(false);
  const [settlePreset, setSettlePreset] = React.useState<SettleUpPreset | null>(null);
  const [voidTarget, setVoidTarget] = React.useState<SerializedSettlementItem | null>(null);

  function triggerRefresh() {
    startRefreshing(() => {
      router.refresh();
    });
  }

  const hasActiveSettlements = settlements.some(
    (s) => s.voidedAt === null && s.archivedAt === null,
  );
  const hasAnyNonZeroNet = Boolean(ledger?.members.some((m) => m.netPaise !== 0));

  if (!ledger || (ledger.totalSpendingPaise === 0 && settlements.length === 0 && !hasAnyNonZeroNet)) {
    return (
      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 3, sm: 4 },
          borderRadius: 3,
          textAlign: 'center',
        }}
      >
        <Stack spacing={1.5} alignItems="center">
          <AccountBalanceWalletRoundedIcon
            sx={{ fontSize: 36, color: billoVars.color.primary.main }}
          />
          <Typography variant="h2" component="h2">
            No balances yet
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, maxWidth: '42ch' }}>
            Once expenses are added to this group, Billo will show each member&apos;s paid total,
            assigned share, pairwise history, and suggested settlements.
          </Typography>
          {canMutate ? (
            <Button variant="outlined" onClick={onGoToExpenses} sx={{ minHeight: 44, mt: 1 }}>
              Go to Expenses
            </Button>
          ) : null}
        </Stack>
      </Paper>
    );
  }

  const me = ledger.members.find((m) => m.userId === currentUserId);
  const myPaidPaise = me?.paidPaise ?? 0;
  const mySharePaise = me?.sharePaise ?? 0;
  const myNetPaise = me?.netPaise ?? 0;
  const activeMemberIds = new Set(
    ledger.members.filter((m) => m.status === 'ACTIVE').map((m) => m.userId),
  );

  return (
    <Stack spacing={2.5}>
      {ledger.totalSpendingPaise === 0 && hasActiveSettlements ? (
        <Alert
          severity="info"
          action={
            <Button size="small" color="inherit" onClick={onGoToExpenses}>
              Open Expenses
            </Button>
          }
        >
          No active expenses remain, so the active settlements listed below are causing the remaining
          group balances. Void them below or click Reset settlements in Expenses.
        </Alert>
      ) : null}
      <Paper
        elevation={0}
        sx={{
          ...billoGlassSurfaceSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Stack
          direction={{ xs: 'column', md: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'stretch', md: 'center' }}
          spacing={2.5}
        >
          <Box
            sx={{
              display: 'grid',
              gridTemplateColumns: {
                xs: 'repeat(3, minmax(0, 1fr))',
                sm: 'repeat(3, minmax(120px, auto))',
              },
              gap: { xs: 1.5, sm: 3 },
              alignItems: 'end',
            }}
          >
            <Box>
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                Group total
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(ledger.totalSpendingPaise)}
              </Typography>
            </Box>

            <Box
              sx={{
                pl: { xs: 1.5, sm: 3 },
                borderLeft: `1px solid ${billoVars.color.border.subtle}`,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                Paid
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(myPaidPaise)}
              </Typography>
            </Box>

            <Box
              sx={{
                pl: { xs: 1.5, sm: 3 },
                borderLeft: `1px solid ${billoVars.color.border.subtle}`,
              }}
            >
              <Typography
                variant="caption"
                sx={{ color: billoVars.color.text.secondary, display: 'block', mb: 0.25 }}
              >
                Your share
              </Typography>
              <Typography
                sx={{
                  fontSize: { xs: '1.125rem', sm: '1.375rem' },
                  lineHeight: 1.25,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatINR(mySharePaise)}
              </Typography>
            </Box>
          </Box>

          <Box
            sx={{
              px: 2,
              py: 1.25,
              borderRadius: 2.5,
              bgcolor:
                myNetPaise > 0
                  ? billoVars.color.status.success.container
                  : myNetPaise < 0
                    ? billoVars.color.status.error.container
                    : `color-mix(in srgb, ${billoVars.color.surface.raised} 36%, transparent)`,
            }}
          >
            <Typography variant="caption" sx={{ color: billoVars.color.text.secondary, display: 'block' }}>
              Your net balance
            </Typography>
            {myNetPaise > 0 ? (
              <Stack
                direction="row"
                spacing={0.5}
                alignItems="center"
                sx={{ color: billoVars.color.finance.owed }}
              >
                <ArrowDownwardRoundedIcon fontSize="small" aria-hidden />
                <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  You are owed {formatINR(myNetPaise)}
                </Typography>
              </Stack>
            ) : myNetPaise < 0 ? (
              <Stack
                direction="row"
                spacing={0.5}
                alignItems="center"
                sx={{ color: billoVars.color.finance.owes }}
              >
                <ArrowUpwardRoundedIcon fontSize="small" aria-hidden />
                <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  You owe {formatINR(-myNetPaise)}
                </Typography>
              </Stack>
            ) : (
              <Stack
                direction="row"
                spacing={0.5}
                alignItems="center"
                sx={{ color: billoVars.color.finance.settled }}
              >
                <CheckCircleRoundedIcon fontSize="small" aria-hidden />
                <Typography fontWeight={700} sx={{ fontVariantNumeric: 'tabular-nums' }}>
                  All square ({formatINR(0)})
                </Typography>
              </Stack>
            )}
          </Box>
        </Stack>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          flexWrap="wrap"
          gap={1.5}
          sx={{ mb: 2 }}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <SwapHorizRoundedIcon sx={{ color: billoVars.color.primary.main }} fontSize="small" />
              <Typography variant="h2" component="h2">
                Suggested settlements
              </Typography>
              <Chip
                size="small"
                label="Suggested"
                sx={{
                  bgcolor: billoVars.color.secondary.container,
                  color: billoVars.color.secondary.onContainer,
                  fontWeight: 600,
                }}
              />
            </Stack>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
              Simplified transfers to square up the group. Record full or partial repayments anytime.
            </Typography>
          </Box>

          {canMutate && ledger.suggestions.length > 0 ? (
            <Stack direction="row" spacing={1.25} alignItems="center">
              {isRefreshing ? <CircularProgress size={18} aria-label="Updating balances" /> : null}
              <Button
                variant="contained"
                startIcon={<PaymentsRoundedIcon />}
                onClick={() => {
                  setSettlePreset(null);
                  setSettleDialogOpen(true);
                }}
                sx={{
                  minHeight: 44,
                  bgcolor: billoVars.color.primary.main,
                  color: billoVars.color.primary.on,
                }}
              >
                Record settlement
              </Button>
            </Stack>
          ) : isRefreshing ? (
            <CircularProgress size={18} aria-label="Updating balances" />
          ) : null}
        </Stack>

        {ledger.suggestions.length === 0 ? (
          <Stack
            direction="row"
            spacing={0.75}
            alignItems="center"
            sx={{ color: billoVars.color.finance.settled }}
          >
            <CheckCircleRoundedIcon fontSize="small" aria-hidden />
            <Typography variant="body2" fontWeight={600}>
              All square — no transfers needed.
            </Typography>
          </Stack>
        ) : (
          <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1.25}>
            {ledger.suggestions.map((s) => {
              const fromLabel = s.fromUserId === currentUserId ? `${s.fromName} (you)` : s.fromName;
              const toLabel = s.toUserId === currentUserId ? `${s.toName} (you)` : s.toName;
              const involvesMe = s.fromUserId === currentUserId || s.toUserId === currentUserId;
              return (
                <Stack
                  key={`${s.fromUserId}-${s.toUserId}`}
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1.25}
                  sx={{ pt: 1.25, '&:first-of-type': { pt: 0 } }}
                >
                  <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                    <Typography variant="body1" fontWeight={involvesMe ? 700 : 600}>
                      {fromLabel}
                    </Typography>
                    <ArrowForwardRoundedIcon
                      fontSize="small"
                      sx={{ color: billoVars.color.text.secondary }}
                      aria-hidden
                    />
                    <Typography variant="body1" fontWeight={involvesMe ? 700 : 600}>
                      {toLabel}
                    </Typography>
                  </Stack>

                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Typography
                      variant="body1"
                      fontWeight={700}
                      sx={{
                        fontVariantNumeric: 'tabular-nums',
                        color:
                          s.fromUserId === currentUserId
                            ? billoVars.color.finance.owes
                            : s.toUserId === currentUserId
                              ? billoVars.color.finance.owed
                              : billoVars.color.text.primary,
                      }}
                    >
                      {formatINR(s.amountPaise)}
                    </Typography>

                    {canMutate && involvesMe ? (
                      <Button
                        size="small"
                        variant="outlined"
                        onClick={() => {
                          setSettlePreset({
                            fromUserId: s.fromUserId,
                            toUserId: s.toUserId,
                            amountPaise: s.amountPaise,
                          });
                          setSettleDialogOpen(true);
                        }}
                        sx={{ minHeight: 36 }}
                      >
                        Settle up
                      </Button>
                    ) : null}
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        )}
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Typography variant="h2" component="h2" sx={{ mb: 1.5 }}>
          Member totals
        </Typography>
        <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1.25}>
          {ledger.members.map((m) => (
            <Stack
              key={m.userId}
              direction={{ xs: 'column', sm: 'row' }}
              justifyContent="space-between"
              alignItems={{ xs: 'flex-start', sm: 'center' }}
              spacing={1}
              sx={{ pt: 1.25, '&:first-of-type': { pt: 0 } }}
            >
              <Box>
                <Typography variant="body1" fontWeight={600}>
                  {m.name}
                  {m.userId === currentUserId ? ' (you)' : ''}
                  {m.status === 'LEFT' ? ' (left)' : ''}
                </Typography>
                <Typography
                  variant="caption"
                  sx={{ color: billoVars.color.text.secondary, fontVariantNumeric: 'tabular-nums' }}
                >
                  Paid {formatINR(m.paidPaise)} · Share {formatINR(m.sharePaise)}
                </Typography>
              </Box>

              <NetStatusBadge netPaise={m.netPaise} />
            </Stack>
          ))}
        </Stack>
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Typography variant="h2" component="h2">
          Direct history between members
        </Typography>
        <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.25, mb: 1.5 }}>
          Pairwise net amounts from shared expenses before transfer simplification.
        </Typography>

        {ledger.pairs.length === 0 ? (
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
            No pairwise balances recorded yet.
          </Typography>
        ) : (
          <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1}>
            {ledger.pairs.map((p) => (
              <Stack
                key={`${p.debtorUserId}-${p.creditorUserId}`}
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                spacing={2}
                sx={{ pt: 1, '&:first-of-type': { pt: 0 } }}
              >
                <Typography variant="body2">
                  <strong>
                    {p.debtorName}
                    {p.debtorUserId === currentUserId ? ' (you)' : ''}
                  </strong>{' '}
                  owes{' '}
                  <strong>
                    {p.creditorName}
                    {p.creditorUserId === currentUserId ? ' (you)' : ''}
                  </strong>
                </Typography>
                <Typography
                  variant="body2"
                  fontWeight={700}
                  sx={{ fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatINR(p.amountPaise)}
                </Typography>
              </Stack>
            ))}
          </Stack>
        )}
      </Paper>

      <Paper
        elevation={0}
        sx={{
          ...billoGlassCardSx,
          p: { xs: 2, sm: 2.5 },
          borderRadius: 3,
        }}
      >
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <HistoryRoundedIcon sx={{ color: billoVars.color.primary.main }} fontSize="small" />
          <Typography variant="h2" component="h2">
            Settlement history
          </Typography>
        </Stack>

        {settlements.length === 0 ? (
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
            No repayments recorded yet.
          </Typography>
        ) : (
          <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1.25}>
            {settlements.map((item) => {
              const isVoided = item.voidedAt !== null;
              const isArchivedSettlement = item.archivedAt !== null;
              const isInactive = isVoided || isArchivedSettlement;
              const isParty =
                item.fromUserId === currentUserId || item.toUserId === currentUserId;
              const bothPartiesActive =
                activeMemberIds.has(item.fromUserId) && activeMemberIds.has(item.toUserId);
              return (
                <Stack
                  key={item.id}
                  direction={{ xs: 'column', sm: 'row' }}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  spacing={1.25}
                  sx={{ pt: 1.25, '&:first-of-type': { pt: 0 } }}
                >
                  <Box sx={{ minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                      <Typography
                        variant="body1"
                        fontWeight={600}
                        sx={{
                          textDecoration: isVoided ? 'line-through' : 'none',
                          color: isInactive
                            ? billoVars.color.text.secondary
                            : billoVars.color.text.primary,
                        }}
                      >
                        {item.fromName}
                        {item.fromUserId === currentUserId ? ' (you)' : ''} paid {item.toName}
                        {item.toUserId === currentUserId ? ' (you)' : ''}
                      </Typography>
                      {isVoided ? (
                        <Chip
                          size="small"
                          label="Voided"
                          sx={{
                            bgcolor: `color-mix(in srgb, ${billoVars.color.surface.raised} 42%, transparent)`,
                            border: `1px solid ${billoVars.color.glass.border}`,
                            color: billoVars.color.text.secondary,
                          }}
                        />
                      ) : isArchivedSettlement ? (
                        <Chip
                          size="small"
                          label="Archived"
                          sx={{
                            bgcolor: `color-mix(in srgb, ${billoVars.color.surface.raised} 42%, transparent)`,
                            border: `1px solid ${billoVars.color.glass.border}`,
                            color: billoVars.color.text.secondary,
                          }}
                        />
                      ) : null}
                    </Stack>
                    <Typography
                      variant="caption"
                      sx={{ color: billoVars.color.text.secondary, display: 'block', mt: 0.25 }}
                    >
                      {formatSettledDateLabel(item.settledOn)}
                      {item.note ? ` · ${item.note}` : ''}
                    </Typography>
                    {isVoided && item.voidReason ? (
                      <Typography
                        variant="caption"
                        sx={{ color: billoVars.color.text.secondary, display: 'block' }}
                      >
                        Voided{item.voidedByName ? ` by ${item.voidedByName}` : ''}: {item.voidReason}
                      </Typography>
                    ) : null}
                  </Box>

                  <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flexShrink: 0 }}>
                    <Typography
                      variant="body1"
                      fontWeight={700}
                      sx={{
                        fontVariantNumeric: 'tabular-nums',
                        textDecoration: isVoided ? 'line-through' : 'none',
                        color: isInactive
                          ? billoVars.color.text.secondary
                          : billoVars.color.text.primary,
                      }}
                    >
                      {formatINR(item.amountPaise)}
                    </Typography>
                    {!isInactive && canMutate && isParty && bothPartiesActive ? (
                      <Button
                        size="small"
                        color="error"
                        variant="text"
                        startIcon={<UndoRoundedIcon fontSize="small" />}
                        onClick={() => setVoidTarget(item)}
                      >
                        Void
                      </Button>
                    ) : null}
                  </Stack>
                </Stack>
              );
            })}
          </Stack>
        )}
      </Paper>

      <SettleUpDialog
        open={settleDialogOpen}
        onClose={() => setSettleDialogOpen(false)}
        onSaved={(message) => {
          onSettlementMutated(message);
          triggerRefresh();
        }}
        groupId={groupId}
        currentUserId={currentUserId}
        members={ledger.members}
        todayIst={todayIst}
        preset={settlePreset}
      />

      <VoidSettlementDialog
        settlement={voidTarget}
        onClose={() => setVoidTarget(null)}
        onVoided={(message) => {
          onSettlementMutated(message);
          triggerRefresh();
        }}
      />
    </Stack>
  );
}
