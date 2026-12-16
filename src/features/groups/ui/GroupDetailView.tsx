'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ArchiveRoundedIcon from '@mui/icons-material/ArchiveRounded';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ContentCopyRoundedIcon from '@mui/icons-material/ContentCopyRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import ExitToAppRoundedIcon from '@mui/icons-material/ExitToAppRounded';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import LinkRoundedIcon from '@mui/icons-material/LinkRounded';
import PersonRemoveRoundedIcon from '@mui/icons-material/PersonRemoveRounded';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import SwapHorizRoundedIcon from '@mui/icons-material/SwapHorizRounded';
import UnarchiveRoundedIcon from '@mui/icons-material/UnarchiveRounded';
import type { AnalyticsReport } from '@/application/ports/analytics';
import type { GroupLedgerView } from '@/application/ports/ledger';
import type { InvitationState } from '@/domain/invitations/invitation-state';
import type { GroupRoleValue, MemberStatusValue } from '@/domain/policies/group-policies';
import { AnalyticsView } from '@/features/analytics/ui/AnalyticsView';
import type { SerializedExpenseList } from '@/features/expenses/actions';
import { ExpensesTabPanel } from '@/features/expenses/ui/ExpensesTabPanel';
import { getGroupLatestAuditIdAction } from '@/features/ledger/actions';
import { BalancesTabPanel } from '@/features/ledger/ui/BalancesTabPanel';
import type { SerializedSettlementItem } from '@/features/settlements/actions';
import {
  archiveGroupAction,
  createInvitationAction,
  leaveGroupAction,
  removeMemberAction,
  revokeInvitationAction,
  transferOwnershipAction,
  unarchiveGroupAction,
  updateGroupAction,
} from '@/features/groups/actions';
import { billoGlassCardSx, billoGlassInsetSx, billoVars } from '@/theme/mui/theme';

export type SerializedGroupDetail = {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  archivedAt: string | null;
  myUserId: string;
  myRole: GroupRoleValue;
  myStatus: MemberStatusValue;
  members: Array<{
    userId: string;
    name: string;
    email: string;
    role: GroupRoleValue;
    status: MemberStatusValue;
    joinedAtLabel: string;
    leftAtLabel: string | null;
  }>;
  invitations: Array<{
    id: string;
    createdBy: string;
    creatorName: string;
    createdAtLabel: string;
    expiresAtLabel: string;
    maxUses: number;
    useCount: number;
    state: InvitationState;
  }>;
};

export function GroupDetailView({
  group,
  initialExpenses,
  ledger,
  settlements,
  initialAnalytics,
  todayIst,
}: {
  group: SerializedGroupDetail;
  initialExpenses: SerializedExpenseList;
  ledger: GroupLedgerView | null;
  settlements: SerializedSettlementItem[];
  initialAnalytics: AnalyticsReport;
  todayIst: string;
}) {
  const router = useRouter();
  const [tab, setTab] = React.useState<'expenses' | 'balances' | 'analytics' | 'members'>('expenses');
  const [isRefreshing, startRefresh] = React.useTransition();
  const [feedback, setFeedback] = React.useState<{
    severity: 'success' | 'error';
    message: string;
  } | null>(null);

  const latestAuditIdRef = React.useRef<string>(ledger?.latestAuditEventId ?? '0');
  const pollingRef = React.useRef(false);

  React.useEffect(() => {
    latestAuditIdRef.current = ledger?.latestAuditEventId ?? '0';
  }, [ledger?.latestAuditEventId]);

  React.useEffect(() => {
    let active = true;

    async function checkForUpdates() {
      if (!active || pollingRef.current || isRefreshing) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      pollingRef.current = true;
      try {
        const res = await getGroupLatestAuditIdAction(group.id);
        if (!active || !res.ok) return;
        if (res.data.latestAuditId !== latestAuditIdRef.current) {
          latestAuditIdRef.current = res.data.latestAuditId;
          startRefresh(() => {
            router.refresh();
          });
        }
      } catch {
        // Ignore transient fetch aborts during navigation or dev reloads.
      } finally {
        pollingRef.current = false;
      }
    }

    const intervalId = window.setInterval(() => {
      void checkForUpdates();
    }, 4000);

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        void checkForUpdates();
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [group.id, isRefreshing, router]);

  // Invite form state
  const [maxUses, setMaxUses] = React.useState('1');
  const [expiryDays, setExpiryDays] = React.useState('7');
  const [creatingInvite, setCreatingInvite] = React.useState(false);
  const [generatedLink, setGeneratedLink] = React.useState<{
    url: string;
    expiresLabel: string;
    maxUses: number;
  } | null>(null);
  const [copiedInvite, setCopiedInvite] = React.useState(false);

  // Group edit state (Owner)
  const [editName, setEditName] = React.useState(group.name);
  const [editDescription, setEditDescription] = React.useState(group.description ?? '');
  const [savingEdit, setSavingEdit] = React.useState(false);

  // Ownership transfer state
  const [newOwnerId, setNewOwnerId] = React.useState('');
  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const busyAction = busyKey !== null;

  const isActive = group.myStatus === 'ACTIVE';
  const isOwner = isActive && group.myRole === 'OWNER';
  const isArchived = group.archivedAt !== null;
  const activeMembers = group.members.filter((m) => m.status === 'ACTIVE');
  const formerMembers = group.members.filter((m) => m.status !== 'ACTIVE');
  const transferableMembers = activeMembers.filter((m) => m.userId !== group.myUserId);

  async function handleCreateInvite(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setGeneratedLink(null);
    setCopiedInvite(false);
    setCreatingInvite(true);

    try {
      const res = await createInvitationAction({
        groupId: group.id,
        maxUses: Number(maxUses),
        expiryDays: Number(expiryDays),
      });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      const expiresLabel = new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(res.data.expiresAt));
      setGeneratedLink({
        url: `${origin}${res.data.invitePath}`,
        expiresLabel,
        maxUses: res.data.maxUses,
      });
      router.refresh();
    } finally {
      setCreatingInvite(false);
    }
  }

  async function handleCopyInvite() {
    if (!generatedLink) return;
    await navigator.clipboard.writeText(generatedLink.url);
    setCopiedInvite(true);
  }

  async function handleRevokeInvite(invitationId: string) {
    setFeedback(null);
    setBusyKey(`revoke:${invitationId}`);
    try {
      const res = await revokeInvitationAction({ groupId: group.id, invitationId });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setFeedback({ severity: 'success', message: 'Invitation revoked.' });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleUpdateGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedback(null);
    setSavingEdit(true);
    try {
      const res = await updateGroupAction({
        groupId: group.id,
        name: editName,
        description: editDescription,
      });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setFeedback({ severity: 'success', message: 'Group details updated.' });
      router.refresh();
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleArchiveToggle() {
    setFeedback(null);
    setBusyKey('archive');
    try {
      const res = isArchived
        ? await unarchiveGroupAction({ groupId: group.id })
        : await archiveGroupAction({ groupId: group.id });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setFeedback({
        severity: 'success',
        message: isArchived ? 'Group unarchived.' : 'Group archived. It is now read-only.',
      });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleTransferOwnership() {
    if (!newOwnerId) return;
    setFeedback(null);
    setBusyKey('transfer');
    try {
      const res = await transferOwnershipAction({ groupId: group.id, targetUserId: newOwnerId });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setNewOwnerId('');
      setFeedback({ severity: 'success', message: 'Ownership transferred.' });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveMember(targetUserId: string) {
    setFeedback(null);
    setBusyKey(`remove:${targetUserId}`);
    try {
      const res = await removeMemberAction({ groupId: group.id, targetUserId });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setFeedback({ severity: 'success', message: 'Member removed from the group.' });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleLeaveGroup() {
    setFeedback(null);
    setBusyKey('leave');
    try {
      const res = await leaveGroupAction({ groupId: group.id });
      if (!res.ok) {
        setFeedback({ severity: 'error', message: res.message });
        return;
      }
      setFeedback({ severity: 'success', message: 'You left the group.' });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Button
          component={Link}
          href="/groups"
          startIcon={<ArrowBackRoundedIcon />}
          sx={{ mb: 1, ml: -1, minHeight: 44, color: billoVars.color.text.secondary }}
        >
          All groups
        </Button>

        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          justifyContent="space-between"
          alignItems={{ xs: 'flex-start', sm: 'center' }}
          spacing={1.5}
        >
          <Box>
            <Typography variant="h1" component="h1">
              {group.name}
            </Typography>
            {group.description ? (
              <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
                {group.description}
              </Typography>
            ) : null}
          </Box>

          <Stack direction="row" spacing={1}>
            {isArchived ? <Chip label="Archived (read-only)" /> : null}
            {!isActive ? <Chip label="Former member (read-only)" /> : null}
          </Stack>
        </Stack>
      </Box>

      {isArchived ? (
        <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />}>
          This group is archived and read-only. {isOwner ? 'You can unarchive it below.' : ''}
        </Alert>
      ) : null}

      {!isActive ? (
        <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />}>
          You are a former member of this group. You can view history read-only; ask an active member for a new invitation to rejoin.
        </Alert>
      ) : null}

      {feedback ? (
        <Alert
          severity={feedback.severity}
          icon={
            feedback.severity === 'error' ? (
              <ErrorOutlineRoundedIcon fontSize="inherit" />
            ) : (
              <CheckCircleRoundedIcon fontSize="inherit" />
            )
          }
          role={feedback.severity === 'error' ? 'alert' : 'status'}
        >
          {feedback.message}
        </Alert>
      ) : null}

      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        sx={{ borderBottom: `1px solid ${billoVars.color.border.subtle}` }}
      >
        <Tabs
          value={tab}
          onChange={(_, val: 'expenses' | 'balances' | 'analytics' | 'members') => {
            setTab(val);
            if (val === 'members') {
              startRefresh(() => {
                router.refresh();
              });
            }
          }}
          variant="scrollable"
          scrollButtons="auto"
        >
          <Tab value="expenses" label="Expenses" sx={{ minHeight: 48 }} />
          <Tab value="balances" label="Balances" sx={{ minHeight: 48 }} />
          <Tab value="analytics" label="Analytics" sx={{ minHeight: 48 }} />
          <Tab value="members" label={`Members & Invites (${activeMembers.length})`} sx={{ minHeight: 48 }} />
        </Tabs>
        {isRefreshing ? (
          <Box sx={{ pr: 1, display: 'flex', alignItems: 'center' }}>
            <CircularProgress size={16} aria-label="Syncing group data" />
          </Box>
        ) : null}
      </Stack>

      {tab === 'expenses' ? (
        <ExpensesTabPanel
          groupId={group.id}
          groupName={group.name}
          currentUserId={group.myUserId}
          activeMembers={activeMembers.map((m) => ({ userId: m.userId, name: m.name }))}
          allMembers={group.members.map((m) => ({ userId: m.userId, name: m.name }))}
          canMutate={isActive && !isArchived}
          isOwner={isOwner}
          todayIst={todayIst}
          initialData={initialExpenses}
          refreshSignal={ledger?.latestAuditEventId}
          liveSettlementCount={
            settlements.filter((s) => s.voidedAt === null && s.archivedAt === null).length
          }
          archivedSettlementCount={
            settlements.filter((s) => s.voidedAt === null && s.archivedAt !== null).length
          }
          openBalancePaise={
            ledger?.members.reduce((sum, m) => (m.netPaise > 0 ? sum + m.netPaise : sum), 0) ?? 0
          }
          hasUnsettledBalances={Boolean(ledger?.members.some((m) => m.netPaise !== 0))}
          onFeedback={(severity, message) => setFeedback({ severity, message })}
          onGoToMembers={() => {
            setTab('members');
            startRefresh(() => {
              router.refresh();
            });
          }}
        />
      ) : null}

      {tab === 'balances' ? (
        <BalancesTabPanel
          groupId={group.id}
          ledger={ledger}
          settlements={settlements}
          currentUserId={group.myUserId}
          canMutate={isActive && !isArchived}
          todayIst={todayIst}
          onGoToExpenses={() => setTab('expenses')}
          onSettlementMutated={(message) => setFeedback({ severity: 'success', message })}
        />
      ) : null}

      {tab === 'analytics' ? (
        <AnalyticsView
          initialReport={initialAnalytics}
          currentUserId={group.myUserId}
          todayIst={todayIst}
          lockedGroupId={group.id}
          refreshSignal={ledger?.latestAuditEventId}
        />
      ) : null}

      {tab === 'members' ? (
        <Stack spacing={3}>
          {isActive && !isArchived ? (
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2.5, sm: 3 },
                borderRadius: 3,
              }}
            >
              <Box component="form" onSubmit={handleCreateInvite}>
                <Stack spacing={2}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <LinkRoundedIcon sx={{ color: billoVars.color.primary.main }} />
                    <Typography variant="h2" component="h2">
                      Invite friends
                    </Typography>
                  </Stack>
                  <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                    Create a private, expiring invitation link. The raw token is shown once so you can share it in chat.
                  </Typography>

                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                    <TextField
                      select
                      id="invite-max-uses"
                      label="Uses allowed"
                      value={maxUses}
                      onChange={(e) => setMaxUses(e.target.value)}
                      sx={{ minWidth: { sm: 180 } }}
                      slotProps={{ input: { sx: { fontSize: '1rem' } } }}
                    >
                      {[1, 2, 3, 5, 10].map((n) => (
                        <MenuItem key={n} value={String(n)}>
                          {n === 1 ? '1 use (single-use)' : `${n} uses`}
                        </MenuItem>
                      ))}
                    </TextField>

                    <TextField
                      select
                      id="invite-expiry-days"
                      label="Expires after"
                      value={expiryDays}
                      onChange={(e) => setExpiryDays(e.target.value)}
                      sx={{ minWidth: { sm: 180 } }}
                      slotProps={{ input: { sx: { fontSize: '1rem' } } }}
                    >
                      <MenuItem value="1">1 day</MenuItem>
                      <MenuItem value="3">3 days</MenuItem>
                      <MenuItem value="7">7 days (default)</MenuItem>
                      <MenuItem value="14">14 days</MenuItem>
                      <MenuItem value="30">30 days</MenuItem>
                    </TextField>

                    <Button
                      type="submit"
                      variant="contained"
                      disabled={creatingInvite}
                      startIcon={creatingInvite ? <CircularProgress size={16} color="inherit" /> : undefined}
                      sx={{
                        minHeight: 56,
                        px: 3,
                        bgcolor: billoVars.color.primary.main,
                        color: billoVars.color.primary.on,
                      }}
                    >
                      {creatingInvite ? 'Creating link…' : 'Create invite link'}
                    </Button>
                  </Stack>

                  {generatedLink ? (
                    <Alert
                      severity="success"
                      icon={<CheckCircleRoundedIcon fontSize="inherit" />}
                    >
                      <Stack spacing={1}>
                        <Typography variant="body2" fontWeight={600}>
                          Share this link to join &ldquo;{group.name}&rdquo; ({generatedLink.maxUses === 1 ? '1 use' : `${generatedLink.maxUses} uses`}, expires {generatedLink.expiresLabel} IST)
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ wordBreak: 'break-all', fontFamily: 'monospace', display: 'block' }}
                        >
                          {generatedLink.url}
                        </Typography>
                        <Box>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ContentCopyRoundedIcon />}
                            onClick={handleCopyInvite}
                            sx={{ minHeight: 40 }}
                          >
                            {copiedInvite ? 'Copied link' : 'Copy link'}
                          </Button>
                        </Box>
                      </Stack>
                    </Alert>
                  ) : null}
                </Stack>
              </Box>
            </Paper>
          ) : null}

          <Paper
            elevation={0}
            sx={{
              ...billoGlassCardSx,
              p: { xs: 2.5, sm: 3 },
              borderRadius: 3,
            }}
          >
            <Stack spacing={2}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="h2" component="h2">
                  Members ({activeMembers.length})
                </Typography>
                <Button
                  size="small"
                  variant="outlined"
                  startIcon={
                    isRefreshing ? <CircularProgress size={14} color="inherit" /> : <RefreshRoundedIcon />
                  }
                  onClick={() =>
                    startRefresh(() => {
                      router.refresh();
                    })
                  }
                  disabled={isRefreshing}
                  sx={{ minHeight: 36 }}
                >
                  {isRefreshing ? 'Refreshing…' : 'Refresh'}
                </Button>
              </Stack>

              <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1.5}>
                {activeMembers.map((member) => {
                  const isSelf = member.userId === group.myUserId;
                  return (
                    <Stack
                      key={member.userId}
                      direction={{ xs: 'column', sm: 'row' }}
                      justifyContent="space-between"
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      spacing={1}
                      sx={{ py: 0.5 }}
                    >
                      <Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Typography variant="body1" fontWeight={600}>
                            {member.name}
                            {isSelf ? ' (you)' : ''}
                          </Typography>
                          <Chip
                            size="small"
                            label={member.role === 'OWNER' ? 'Owner' : 'Member'}
                            sx={{
                              bgcolor:
                                member.role === 'OWNER'
                                  ? billoVars.color.primary.container
                                  : billoVars.color.secondary.container,
                              color:
                                member.role === 'OWNER'
                                  ? billoVars.color.primary.onContainer
                                  : billoVars.color.secondary.onContainer,
                            }}
                          />
                        </Stack>
                        <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                          {member.email} · Joined {member.joinedAtLabel}
                        </Typography>
                      </Box>

                      {isOwner && !isSelf && !isArchived ? (
                        <Button
                          size="small"
                          color="error"
                          variant="outlined"
                          startIcon={
                            busyKey === `remove:${member.userId}` ? (
                              <CircularProgress size={14} color="inherit" />
                            ) : (
                              <PersonRemoveRoundedIcon />
                            )
                          }
                          onClick={() => handleRemoveMember(member.userId)}
                          disabled={busyAction}
                          sx={{ minHeight: 40 }}
                        >
                          {busyKey === `remove:${member.userId}` ? 'Removing…' : 'Remove'}
                        </Button>
                      ) : null}
                    </Stack>
                  );
                })}
              </Stack>

              {formerMembers.length > 0 ? (
                <Box sx={{ pt: 1 }}>
                  <Typography variant="subtitle2" sx={{ color: billoVars.color.text.secondary, mb: 1 }}>
                    Former members ({formerMembers.length})
                  </Typography>
                  <Stack spacing={1}>
                    {formerMembers.map((member) => (
                      <Box
                        key={member.userId}
                        sx={{
                          ...billoGlassInsetSx,
                          p: 1.5,
                          borderRadius: 2,
                        }}
                      >
                        <Typography variant="body2" fontWeight={600}>
                          {member.name} · {member.status === 'LEFT' ? 'Left' : 'Removed'}
                        </Typography>
                        {member.leftAtLabel ? (
                          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                            {member.leftAtLabel}
                          </Typography>
                        ) : null}
                      </Box>
                    ))}
                  </Stack>
                </Box>
              ) : null}

              {isActive && !isOwner && !isArchived ? (
                <Box sx={{ pt: 1 }}>
                  <Button
                    color="error"
                    variant="outlined"
                    startIcon={
                      busyKey === 'leave' ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : (
                        <ExitToAppRoundedIcon />
                      )
                    }
                    onClick={handleLeaveGroup}
                    disabled={busyAction}
                    sx={{ minHeight: 44 }}
                  >
                    {busyKey === 'leave' ? 'Leaving…' : 'Leave group'}
                  </Button>
                </Box>
              ) : null}
            </Stack>
          </Paper>

          {isActive && group.invitations.length > 0 ? (
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2.5, sm: 3 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={2}>
                <Typography variant="h2" component="h2">
                  Invitation links
                </Typography>
                <Stack divider={<Divider sx={{ borderColor: billoVars.color.border.subtle }} />} spacing={1.5}>
                  {group.invitations.map((inv) => {
                    const canRevoke =
                      !isArchived &&
                      inv.state === 'OPEN' &&
                      (isOwner || inv.createdBy === group.myUserId);
                    return (
                      <Stack
                        key={inv.id}
                        direction={{ xs: 'column', sm: 'row' }}
                        justifyContent="space-between"
                        alignItems={{ xs: 'flex-start', sm: 'center' }}
                        spacing={1}
                      >
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography variant="body2" fontWeight={600}>
                              Created by {inv.creatorName}
                            </Typography>
                            <Chip size="small" label={inv.state} />
                          </Stack>
                          <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                            Uses: {inv.useCount}/{inv.maxUses} · Expires {inv.expiresAtLabel} IST
                          </Typography>
                        </Box>

                        {canRevoke ? (
                          <Button
                            size="small"
                            color="error"
                            variant="outlined"
                            startIcon={
                              busyKey === `revoke:${inv.id}` ? (
                                <CircularProgress size={14} color="inherit" />
                              ) : undefined
                            }
                            onClick={() => handleRevokeInvite(inv.id)}
                            disabled={busyAction}
                            sx={{ minHeight: 40 }}
                          >
                            {busyKey === `revoke:${inv.id}` ? 'Revoking…' : 'Revoke'}
                          </Button>
                        ) : null}
                      </Stack>
                    );
                  })}
                </Stack>
              </Stack>
            </Paper>
          ) : null}

          {isOwner ? (
            <Paper
              elevation={0}
              sx={{
                ...billoGlassCardSx,
                p: { xs: 2.5, sm: 3 },
                borderRadius: 3,
              }}
            >
              <Stack spacing={3}>
                <Typography variant="h2" component="h2">
                  Owner settings
                </Typography>

                {!isArchived ? (
                  <Box component="form" onSubmit={handleUpdateGroup}>
                    <Stack spacing={2}>
                      <TextField
                        id="edit-group-name"
                        label="Group name"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        required
                        fullWidth
                        slotProps={{ input: { sx: { fontSize: '1rem' } } }}
                      />
                      <TextField
                        id="edit-group-description"
                        label="Description"
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        multiline
                        minRows={2}
                        fullWidth
                        slotProps={{ input: { sx: { fontSize: '1rem' } } }}
                      />
                      <Box>
                        <Button
                          type="submit"
                          variant="outlined"
                          disabled={savingEdit}
                          startIcon={savingEdit ? <CircularProgress size={16} color="inherit" /> : undefined}
                          sx={{ minHeight: 44 }}
                        >
                          {savingEdit ? 'Saving…' : 'Save details'}
                        </Button>
                      </Box>
                    </Stack>
                  </Box>
                ) : null}

                {!isArchived && transferableMembers.length > 0 ? (
                  <>
                    <Divider sx={{ borderColor: billoVars.color.border.subtle }} />
                    <Stack spacing={1.5}>
                      <Typography variant="subtitle1" fontWeight={600}>
                        Transfer ownership
                      </Typography>
                      <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                        Required before you can leave this group.
                      </Typography>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                        <TextField
                          select
                          id="transfer-owner-select"
                          label="New owner"
                          value={newOwnerId}
                          onChange={(e) => setNewOwnerId(e.target.value)}
                          fullWidth
                          slotProps={{ input: { sx: { fontSize: '1rem' } } }}
                        >
                          {transferableMembers.map((m) => (
                            <MenuItem key={m.userId} value={m.userId}>
                              {m.name} ({m.email})
                            </MenuItem>
                          ))}
                        </TextField>
                        <Button
                          variant="outlined"
                          startIcon={
                            busyKey === 'transfer' ? (
                              <CircularProgress size={16} color="inherit" />
                            ) : (
                              <SwapHorizRoundedIcon />
                            )
                          }
                          onClick={handleTransferOwnership}
                          disabled={!newOwnerId || busyAction}
                          sx={{ minHeight: 56, flexShrink: 0 }}
                        >
                          {busyKey === 'transfer' ? 'Transferring…' : 'Transfer ownership'}
                        </Button>
                      </Stack>
                    </Stack>
                  </>
                ) : null}

                <Divider sx={{ borderColor: billoVars.color.border.subtle }} />

                <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ sm: 'center' }} spacing={1.5}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={600}>
                      {isArchived ? 'Unarchive group' : 'Archive group'}
                    </Typography>
                    <Typography variant="body2" sx={{ color: billoVars.color.text.secondary }}>
                      {isArchived
                        ? 'Restore this group to active status so members can collaborate again.'
                        : 'Archiving makes the group read-only once all balances are ₹0.00.'}
                    </Typography>
                  </Box>
                  <Button
                    variant="outlined"
                    color={isArchived ? 'primary' : 'warning'}
                    startIcon={
                      busyKey === 'archive' ? (
                        <CircularProgress size={16} color="inherit" />
                      ) : isArchived ? (
                        <UnarchiveRoundedIcon />
                      ) : (
                        <ArchiveRoundedIcon />
                      )
                    }
                    onClick={handleArchiveToggle}
                    disabled={busyAction}
                    sx={{ minHeight: 44, flexShrink: 0 }}
                  >
                    {busyKey === 'archive'
                      ? isArchived
                        ? 'Unarchiving…'
                        : 'Archiving…'
                      : isArchived
                        ? 'Unarchive'
                        : 'Archive group'}
                  </Button>
                </Stack>
              </Stack>
            </Paper>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
