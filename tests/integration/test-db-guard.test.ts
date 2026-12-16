import { describe, expect, it } from 'vitest';
import { resolveIntegrationTestDatabaseUrl } from './test-db-guard';

describe('resolveIntegrationTestDatabaseUrl (RC-08)', () => {
  it('returns null when TEST_DATABASE_URL and RUN_DB_INTEGRATION are unset even if DATABASE_URL exists', () => {
    const result = resolveIntegrationTestDatabaseUrl({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://owner:pw@ep-prod.neon.tech/neondb',
    });
    expect(result).toBeNull();
  });

  it('refuses when RUN_DB_INTEGRATION=1 and only DATABASE_URL is set', () => {
    expect(() =>
      resolveIntegrationTestDatabaseUrl({
        NODE_ENV: 'test',
        RUN_DB_INTEGRATION: '1',
        DATABASE_URL: 'postgresql://owner:pw@ep-prod.neon.tech/neondb',
      }),
    ).toThrow(/TEST_DATABASE_URL/);
  });

  it('refuses any neon.tech TEST_DATABASE_URL', () => {
    expect(() =>
      resolveIntegrationTestDatabaseUrl({
        NODE_ENV: 'test',
        TEST_DATABASE_URL: 'postgresql://user:pw@ep-cool-pooler.ap-southeast-1.aws.neon.tech/neondb',
      }),
    ).toThrow(/neon\.tech/i);
  });

  it('accepts a local or CI PostgreSQL TEST_DATABASE_URL', () => {
    const localUrl = 'postgresql://postgres:postgres@127.0.0.1:5432/billo_test';
    const result = resolveIntegrationTestDatabaseUrl({
      NODE_ENV: 'test',
      TEST_DATABASE_URL: localUrl,
    });
    expect(result).toBe(localUrl);
  });
});
