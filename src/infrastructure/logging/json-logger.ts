import crypto from 'node:crypto';
import type { ClockPort, IdGeneratorPort, LogEntry, LoggerPort } from '@/application/ports/auth';

export class SystemClock implements ClockPort {
  now(): Date {
    return new Date();
  }
}

export class UuidGenerator implements IdGeneratorPort {
  nextId(): string {
    return crypto.randomUUID();
  }
}

export class StructuredJsonLogger implements LoggerPort {
  info(entry: LogEntry): void {
    console.info(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'info',
        requestId: entry.requestId,
        userId: entry.userId ?? null,
        action: entry.action,
        outcome: entry.outcome,
        ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
      }),
    );
  }

  error(entry: LogEntry): void {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        requestId: entry.requestId,
        userId: entry.userId ?? null,
        action: entry.action,
        outcome: entry.outcome,
        ...(entry.errorCode ? { errorCode: entry.errorCode } : {}),
      }),
    );
  }
}
