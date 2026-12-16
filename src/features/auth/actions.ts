'use server';

import { headers } from 'next/headers';
import type { ZodError } from 'zod';
import { type ActionResult, fail } from '@/application/errors';
import { authUseCases } from '@/composition/auth';
import {
  consumeResetSchema,
  issueResetLinkSchema,
  signInSchema,
  signUpSchema,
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

function extractClientIp(hdrs: Headers): string {
  const forwarded = hdrs.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return hdrs.get('x-real-ip')?.trim() || '127.0.0.1';
}

export async function signUpAction(
  rawInput: unknown,
): Promise<ActionResult<{ userId: string; name: string; email: string }>> {
  const parsed = signUpSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the highlighted fields and try again.', zodFieldErrors(parsed.error));
  }

  try {
    const hdrs = await headers();
    return await authUseCases.registerUser({
      ...parsed.data,
      clientIp: extractClientIp(hdrs),
      headers: hdrs,
    });
  } catch (err) {
    console.error(JSON.stringify({ action: 'signUpAction', outcome: 'error', reason: err instanceof Error ? err.name : 'Unknown' }));
    return fail('INTERNAL', 'Something went wrong creating your account. Try again.');
  }
}

export async function signInAction(
  rawInput: unknown,
): Promise<ActionResult<{ userId: string; name: string; email: string }>> {
  const parsed = signInSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Enter your email and password.', zodFieldErrors(parsed.error));
  }

  try {
    const hdrs = await headers();
    return await authUseCases.signInUser({
      ...parsed.data,
      clientIp: extractClientIp(hdrs),
      headers: hdrs,
    });
  } catch (err) {
    console.error(JSON.stringify({ action: 'signInAction', outcome: 'error', reason: err instanceof Error ? err.name : 'Unknown' }));
    return fail('INTERNAL', 'Something went wrong signing in. Try again.');
  }
}

export async function signOutAction(): Promise<ActionResult<{ signedOut: true }>> {
  try {
    const hdrs = await headers();
    return await authUseCases.signOut.signOutCurrent(hdrs);
  } catch {
    return fail('INTERNAL', 'Could not sign out right now. Try again.');
  }
}

export async function signOutAllSessionsAction(): Promise<ActionResult<{ revokedAll: true }>> {
  try {
    const hdrs = await headers();
    return await authUseCases.signOut.signOutAllSessions(hdrs);
  } catch {
    return fail('INTERNAL', 'Could not revoke all sessions right now. Try again.');
  }
}

export async function issuePasswordResetLinkAction(
  rawInput: unknown,
): Promise<ActionResult<{ resetPath: string; expiresAt: string; targetName: string }>> {
  const parsed = issueResetLinkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Enter a valid email address.', zodFieldErrors(parsed.error));
  }

  try {
    const hdrs = await headers();
    return await authUseCases.issuePasswordResetLink({
      targetEmail: parsed.data.targetEmail,
      clientIp: extractClientIp(hdrs),
      headers: hdrs,
    });
  } catch {
    return fail('INTERNAL', 'Could not generate a reset link right now. Try again.');
  }
}

export async function consumePasswordResetAction(
  rawInput: unknown,
): Promise<ActionResult<{ reset: true }>> {
  const parsed = consumeResetSchema.safeParse(rawInput);
  if (!parsed.success) {
    return fail('VALIDATION_FAILED', 'Check the reset link and password.', zodFieldErrors(parsed.error));
  }

  try {
    const hdrs = await headers();
    return await authUseCases.consumePasswordReset({
      token: parsed.data.token,
      newPassword: parsed.data.newPassword,
      clientIp: extractClientIp(hdrs),
    });
  } catch {
    return fail('INTERNAL', 'Could not reset password right now. Try again.');
  }
}
