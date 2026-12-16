'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import Collapse from '@mui/material/Collapse';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import ArchiveRoundedIcon from '@mui/icons-material/ArchiveRounded';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import ErrorOutlineRoundedIcon from '@mui/icons-material/ErrorOutlineRounded';
import ExpandLessRoundedIcon from '@mui/icons-material/ExpandLessRounded';
import ExpandMoreRoundedIcon from '@mui/icons-material/ExpandMoreRounded';
import GroupRoundedIcon from '@mui/icons-material/GroupRounded';
import type { GroupRoleValue, MemberStatusValue } from '@/domain/policies/group-policies';
import { createGroupAction } from '@/features/groups/actions';
import { createGroupSchema } from '@/features/groups/schemas';
import { billoGlassInsetSx, billoGlassSurfaceSx, billoVars } from '@/theme/mui/theme';

export type GroupListItem = {
  id: string;
  name: string;
  description: string | null;
  archivedAt: string | null;
  myRole: GroupRoleValue;
  myStatus: MemberStatusValue;
  activeMemberCount: number;
};

export function GroupsListView({ groups }: { groups: GroupListItem[] }) {
  const router = useRouter();
  const theme = useTheme();
  const fullScreenDialog = useMediaQuery(theme.breakpoints.down('sm'));

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [createdBanner, setCreatedBanner] = React.useState<{ id: string; name: string } | null>(null);
  const [openingGroupId, setOpeningGroupId] = React.useState<string | null>(null);
  const [showArchived, setShowArchived] = React.useState(false);

  const activeGroups = groups.filter((g) => g.archivedAt === null);
  const archivedGroups = groups.filter((g) => g.archivedAt !== null);

  function openCreateDialog() {
    setFormError(null);
    setFieldErrors({});
    setName('');
    setDescription('');
    setDialogOpen(true);
  }

  async function handleCreateSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = createGroupSchema.safeParse({ name, description });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (typeof key === 'string' && !errs[key]) {
          errs[key] = issue.message;
        }
      }
      setFieldErrors(errs);
      return;
    }

    setSubmitting(true);
    try {
      const res = await createGroupAction(parsed.data);
      if (!res.ok) {
        setFormError(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }
      setDialogOpen(false);
      setCreatedBanner({ id: res.data.id, name: res.data.name });
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'stretch', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h1" component="h1">
            Groups
          </Typography>
          <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, mt: 0.5 }}>
            Create a group and share an invitation link to bring friends in.
          </Typography>
        </Box>

        <Button
          variant="contained"
          startIcon={<AddRoundedIcon />}
          onClick={openCreateDialog}
          sx={{
            minHeight: 44,
            bgcolor: billoVars.color.primary.main,
            color: billoVars.color.primary.on,
          }}
        >
          Create group
        </Button>
      </Stack>

      {createdBanner ? (
        <Alert
          severity="success"
          icon={<CheckCircleRoundedIcon fontSize="inherit" />}
          onClose={() => setCreatedBanner(null)}
          action={
            <Button
              component={Link}
              href={`/groups/${createdBanner.id}`}
              size="small"
              color="inherit"
              onClick={() => setOpeningGroupId(createdBanner.id)}
              sx={{ minHeight: 36, fontWeight: 600 }}
            >
              Open group
            </Button>
          }
        >
          Created group &ldquo;{createdBanner.name}&rdquo;. Click it whenever you&apos;re ready to open it.
        </Alert>
      ) : null}

      {activeGroups.length === 0 ? (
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
          <Stack spacing={1.5} alignItems="center">
            <GroupRoundedIcon sx={{ fontSize: 36, color: billoVars.color.primary.main }} />
            <Typography variant="h2" component="h2">
              No active groups yet
            </Typography>
            <Typography variant="body2" sx={{ color: billoVars.color.text.secondary, maxWidth: '42ch' }}>
              Create your first group—like &ldquo;Goa Trip&rdquo; or &ldquo;Flat 402&rdquo;—and invite friends with a private link.
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddRoundedIcon />}
              onClick={openCreateDialog}
              sx={{
                mt: 1,
                minHeight: 44,
                bgcolor: billoVars.color.primary.main,
                color: billoVars.color.primary.on,
              }}
            >
              Create your first group
            </Button>
          </Stack>
        </Paper>
      ) : (
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: {
              xs: '1fr',
              sm: 'repeat(2, minmax(0, 1fr))',
              lg: 'repeat(3, minmax(0, 1fr))',
            },
            gap: 2,
          }}
        >
          {activeGroups.map((group) => (
            <Paper
              key={group.id}
              component={Link}
              href={`/groups/${group.id}`}
              onClick={() => setOpeningGroupId(group.id)}
              elevation={0}
              sx={{
                ...billoGlassSurfaceSx,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                p: 2.5,
                borderRadius: 3,
                textDecoration: 'none',
                color: billoVars.color.text.primary,
                transition: 'transform 140ms ease, border-color 140ms ease',
                '&:hover': {
                  borderColor: billoVars.color.primary.main,
                  transform: 'translateY(-1px)',
                },
              }}
            >
              <Box>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                  <Typography variant="h2" component="h2" sx={{ wordBreak: 'break-word' }}>
                    {group.name}
                  </Typography>
                  <Chip
                    size="small"
                    label={group.myStatus !== 'ACTIVE' ? 'Former' : group.myRole === 'OWNER' ? 'Owner' : 'Member'}
                    sx={{
                      bgcolor:
                        group.myRole === 'OWNER'
                          ? billoVars.color.primary.container
                          : billoVars.color.secondary.container,
                      color:
                        group.myRole === 'OWNER'
                          ? billoVars.color.primary.onContainer
                          : billoVars.color.secondary.onContainer,
                      fontWeight: 600,
                    }}
                  />
                </Stack>
                {group.description ? (
                  <Typography
                    variant="body2"
                    sx={{ color: billoVars.color.text.secondary, mt: 1 }}
                  >
                    {group.description}
                  </Typography>
                ) : null}
              </Box>

              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 2 }}>
                <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                  {group.activeMemberCount}{' '}
                  {group.activeMemberCount === 1 ? 'active member' : 'active members'}
                </Typography>
                {openingGroupId === group.id ? <CircularProgress size={16} /> : null}
              </Stack>
            </Paper>
          ))}
        </Box>
      )}

      {archivedGroups.length > 0 ? (
        <Box>
          <Button
            onClick={() => setShowArchived((v) => !v)}
            startIcon={<ArchiveRoundedIcon />}
            endIcon={showArchived ? <ExpandLessRoundedIcon /> : <ExpandMoreRoundedIcon />}
            sx={{ color: billoVars.color.text.secondary, minHeight: 44 }}
          >
            Archived groups ({archivedGroups.length})
          </Button>
          <Collapse in={showArchived}>
            <Stack spacing={1.5} sx={{ mt: 1.5 }}>
              {archivedGroups.map((group) => (
                <Paper
                  key={group.id}
                  component={Link}
                  href={`/groups/${group.id}`}
                  elevation={0}
                  sx={{
                    ...billoGlassInsetSx,
                    p: 2,
                    borderRadius: 3,
                    textDecoration: 'none',
                    color: billoVars.color.text.primary,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Box>
                    <Typography variant="body1" fontWeight={600}>
                      {group.name}
                    </Typography>
                    <Typography variant="caption" sx={{ color: billoVars.color.text.secondary }}>
                      Archived · read-only
                    </Typography>
                  </Box>
                  <Chip size="small" label="Archived" />
                </Paper>
              ))}
            </Stack>
          </Collapse>
        </Box>
      ) : null}

      <Dialog
        open={dialogOpen}
        onClose={() => !submitting && setDialogOpen(false)}
        fullScreen={fullScreenDialog}
        fullWidth
        maxWidth="sm"
      >
        <Box
          component="form"
          onSubmit={handleCreateSubmit}
          noValidate
          sx={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          <DialogTitle>Create a group</DialogTitle>
          <DialogContent dividers>
            <Stack spacing={2.5} sx={{ pt: 0.5 }}>
              {formError ? (
                <Alert
                  severity="error"
                  icon={<ErrorOutlineRoundedIcon fontSize="inherit" />}
                  role="alert"
                >
                  {formError}
                </Alert>
              ) : null}

              <TextField
                id="create-group-name"
                name="name"
                label="Group name"
                required
                fullWidth
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                error={Boolean(fieldErrors.name)}
                helperText={fieldErrors.name || '1–60 characters, e.g. Goa Trip or Flat 402.'}
                slotProps={{ input: { sx: { fontSize: '1rem' } } }}
              />

              <TextField
                id="create-group-description"
                name="description"
                label="Description (optional)"
                multiline
                minRows={2}
                fullWidth
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                error={Boolean(fieldErrors.description)}
                helperText={fieldErrors.description || 'Up to 280 characters.'}
                slotProps={{ input: { sx: { fontSize: '1rem' } } }}
              />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}>
            <Button
              onClick={() => setDialogOpen(false)}
              disabled={submitting}
              sx={{ minHeight: 44 }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={submitting}
              startIcon={submitting ? <CircularProgress size={16} color="inherit" /> : undefined}
              sx={{
                minHeight: 44,
                bgcolor: billoVars.color.primary.main,
                color: billoVars.color.primary.on,
              }}
            >
              {submitting ? 'Creating…' : 'Create group'}
            </Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Stack>
  );
}
