/**
 * Ensures database integration tests never fall back to DATABASE_URL or touch a live Neon instance.
 */
export function resolveIntegrationTestDatabaseUrl(env: NodeJS.ProcessEnv): string | null {
  const testUrl = env.TEST_DATABASE_URL?.trim();
  const wantsIntegration = env.RUN_DB_INTEGRATION === '1';

  if (!testUrl) {
    if (wantsIntegration) {
      throw new Error('Set TEST_DATABASE_URL. Integration tests never use DATABASE_URL.');
    }
    return null;
  }

  if (/neon\.tech/i.test(testUrl)) {
    throw new Error(
      'Integration tests run on a local or CI PostgreSQL only (TEST_DATABASE_URL must not point to neon.tech).',
    );
  }

  return testUrl;
}
