'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import type { ZodError } from 'zod';
import { type ActionResult, fail } from '@/application/errors';
import { groupUseCases, invitationUseCases } from '@/composition/groups';
import {
  createGroupSchema,
  createInvitationSchema,
  groupIdSchema,
  revokeInvitationSchema,
  targetMemberSchema,
  tokenActionSchema,
  updateGroupSchema,
} from './schemas';

function zodFieldErrors(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export async function createGroupAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string; name: string }>> {
  const parsed = createGroupSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the highlighted fields.', zodFieldErrors(parsed.error));
  }
  try {
    const res = await groupUseCases.createGroup({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath('/groups');
      revalidatePath('/dashboard');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not create the group right now. Try again.');
  }
}

export async function updateGroupAction(
  rawInput: unknown,
): Promise<ActionResult<{ id: string; name: string; description: string | null }>> {
  const parsed = updateGroupSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the highlighted fields.', zodFieldErrors(parsed.error));
  }
  try {
    const res = await groupUseCases.updateGroup({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
      revalidatePath('/dashboard');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not update the group right now. Try again.');
  }
}

export async function archiveGroupAction(
  rawInput: unknown,
): Promise<ActionResult<{ archivedAt: Date }>> {
  const parsed = groupIdSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid group.');
  }
  try {
    const res = await groupUseCases.archiveGroup({
      groupId: parsed.data.groupId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
      revalidatePath('/dashboard');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not archive this group right now.');
  }
}

export async function unarchiveGroupAction(
  rawInput: unknown,
): Promise<ActionResult<{ unarchived: true }>> {
  const parsed = groupIdSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid group.');
  }
  try {
    const res = await groupUseCases.unarchiveGroup({
      groupId: parsed.data.groupId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
      revalidatePath('/dashboard');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not unarchive this group right now.');
  }
}

export async function transferOwnershipAction(
  rawInput: unknown,
): Promise<ActionResult<{ newOwnerUserId: string }>> {
  const parsed = targetMemberSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Select an active member to transfer ownership.');
  }
  try {
    const res = await groupUseCases.transferOwnership({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not transfer ownership right now.');
  }
}

export async function leaveGroupAction(
  rawInput: unknown,
): Promise<ActionResult<{ left: true }>> {
  const parsed = groupIdSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid group.');
  }
  try {
    const res = await groupUseCases.leaveGroup({
      groupId: parsed.data.groupId,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
      revalidatePath('/dashboard');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not leave this group right now.');
  }
}

export async function removeMemberAction(
  rawInput: unknown,
): Promise<ActionResult<{ removedUserId: string }>> {
  const parsed = targetMemberSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid member selection.');
  }
  try {
    const res = await groupUseCases.removeMember({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
      revalidatePath('/groups');
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not remove member right now.');
  }
}

export async function createInvitationAction(rawInput: unknown): Promise<
  ActionResult<{
    id: string;
    invitePath: string;
    expiresAt: string;
    maxUses: number;
  }>
> {
  const parsed = createInvitationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the invitation options.', zodFieldErrors(parsed.error));
  }
  try {
    const res = await invitationUseCases.createInvitation({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not create the invitation link right now.');
  }
}

export async function revokeInvitationAction(
  rawInput: unknown,
): Promise<ActionResult<{ revoked: true }>> {
  const parsed = revokeInvitationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Invalid invitation.');
  }
  try {
    const res = await invitationUseCases.revokeInvitation({
      ...parsed.data,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath(`/groups/${parsed.data.groupId}`);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not revoke this invitation right now.');
  }
}

export async function acceptInvitationAction(
  rawInput: unknown,
): Promise<ActionResult<{ groupId: string; groupName: string }>> {
  const parsed = tokenActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('INVITATION_INVALID', 'This invitation link is invalid.');
  }
  try {
    const res = await invitationUseCases.acceptInvitation({
      rawToken: parsed.data.token,
      headers: await headers(),
    });
    if (res.ok) {
      revalidatePath('/groups');
      revalidatePath('/dashboard');
      revalidatePath(`/groups/${res.data.groupId}`);
    }
    return res;
  } catch {
    return fail('INTERNAL', 'Could not accept this invitation right now.');
  }
}

export async function declineInvitationAction(
  rawInput: unknown,
): Promise<ActionResult<{ declined: true }>> {
  const parsed = tokenActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('INVITATION_INVALID', 'This invitation link is invalid.');
  }
  try {
    return await invitationUseCases.declineInvitation({
      rawToken: parsed.data.token,
      headers: await headers(),
    });
  } catch {
    return fail('INTERNAL', 'Could not decline this invitation right now.');
  }
}
