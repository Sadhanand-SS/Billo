export type AuthUser = {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
};

export type AuthSession = {
  user: AuthUser;
  session: {
    id: string;
    expiresAt: Date;
  };
};

export type SignUpProviderResult =
  | { ok: true; user: AuthUser }
  | {
      ok: false;
      reason: 'EMAIL_EXISTS' | 'INVALID_INPUT' | 'RATE_LIMITED' | 'UNKNOWN';
      message: string;
    };

export type SignInProviderResult =
  | { ok: true; user: AuthUser }
  | { ok: false; reason: 'INVALID_CREDENTIALS' | 'RATE_LIMITED' | 'UNKNOWN'; message: string };

export interface AuthProviderPort {
  signUpWithEmail(input: {
    name: string;
    email: string;
    password: string;
    headers: Headers;
  }): Promise<SignUpProviderResult>;
  signInWithEmail(input: {
    email: string;
    password: string;
    headers: Headers;
  }): Promise<SignInProviderResult>;
  signOutCurrent(headers: Headers): Promise<void>;
  revokeAllSessions(headers: Headers): Promise<void>;
  getSession(headers: Headers): Promise<AuthSession | null>;
}

export interface PasswordResetPort {
  findUserByEmail(email: string): Promise<{ id: string; email: string; name: string } | null>;
  storeResetTokenHash(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<void>;
  consumeResetTokenAndSetPassword(input: {
    tokenHash: string;
    newPasswordHash: string;
    now: Date;
  }): Promise<{ ok: true; userId: string } | { ok: false; reason: 'INVALID_OR_EXPIRED' }>;
}

export interface PasswordHasherPort {
  hash(password: string): Promise<string>;
}

export type RateLimitCheck = {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
};

export interface RateLimitPort {
  check(key: string, max: number, windowMs: number, now: Date): Promise<RateLimitCheck>;
  consume(key: string, max: number, windowMs: number, now: Date): Promise<RateLimitCheck>;
  reset(key: string): Promise<void>;
}

export interface TokenCryptoPort {
  generateOpaqueToken(): string;
  sha256Hex(raw: string): string;
}

export interface ClockPort {
  now(): Date;
}

export interface IdGeneratorPort {
  nextId(): string;
}

export type LogEntry = {
  requestId: string;
  userId?: string | null;
  action: string;
  outcome: 'ok' | 'rejected' | 'error';
  errorCode?: string;
};

export interface LoggerPort {
  info(entry: LogEntry): void;
  error(entry: LogEntry): void;
}

export type InviteReservationResult =
  | { allowed: true; reservationId: string; invitationId: string }
  | { allowed: false };

export interface RegistrationGatePort {
  isValidInviteTokenHash(tokenHash: string, now: Date): Promise<boolean>;
  reserveInviteSlot(
    tokenHash: string,
    reservationId: string,
    now: Date,
  ): Promise<InviteReservationResult>;
  releaseInviteSlot(invitationId: string, reservationId: string): Promise<void>;
  bindInviteSlotToUser(
    invitationId: string,
    reservationId: string,
    userId: string,
  ): Promise<void>;
  hasAnyUser(): Promise<boolean>;
  withBootstrapLock<T>(fn: (isFirstUserLocked: boolean) => Promise<T>): Promise<T>;
}
