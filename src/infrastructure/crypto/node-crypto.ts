import crypto from 'node:crypto';
import type { TokenCryptoPort } from '@/application/ports/auth';

export class NodeTokenCrypto implements TokenCryptoPort {
  generateOpaqueToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  sha256Hex(raw: string): string {
    return crypto.createHash('sha256').update(raw, 'utf8').digest('hex');
  }
}
