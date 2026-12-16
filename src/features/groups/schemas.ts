import { z } from 'zod';
import {
  INVITATION_MAX_EXPIRY_DAYS,
  INVITATION_MAX_MAX_USES,
  INVITATION_MIN_EXPIRY_DAYS,
  INVITATION_MIN_MAX_USES,
} from '@/domain/invitations/invitation-state';

export const createGroupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter a group name.')
    .max(60, 'Group name must be 60 characters or fewer.'),
  description: z
    .string()
    .trim()
    .max(280, 'Description must be 280 characters or fewer.')
    .optional(),
});

export const updateGroupSchema = createGroupSchema.extend({
  groupId: z.string().uuid('Invalid group.'),
});

export const groupIdSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
});

export const targetMemberSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  targetUserId: z.string().min(1, 'Select a member.'),
});

export const createInvitationSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  maxUses: z.coerce
    .number()
    .int()
    .min(INVITATION_MIN_MAX_USES, `At least ${INVITATION_MIN_MAX_USES} use.`)
    .max(INVITATION_MAX_MAX_USES, `At most ${INVITATION_MAX_MAX_USES} uses.`),
  expiryDays: z.coerce
    .number()
    .int()
    .min(INVITATION_MIN_EXPIRY_DAYS, `At least ${INVITATION_MIN_EXPIRY_DAYS} day.`)
    .max(INVITATION_MAX_EXPIRY_DAYS, `At most ${INVITATION_MAX_EXPIRY_DAYS} days.`),
});

export const revokeInvitationSchema = z.object({
  groupId: z.string().uuid('Invalid group.'),
  invitationId: z.string().uuid('Invalid invitation.'),
});

export const tokenActionSchema = z.object({
  token: z.string().trim().min(16, 'Invalid invitation link.'),
});
