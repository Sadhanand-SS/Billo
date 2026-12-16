import { resolveIntegrationTestDatabaseUrl } from './test-db-guard';

export const testDatabaseUrl = resolveIntegrationTestDatabaseUrl(process.env);
if (testDatabaseUrl) {
  process.env.DATABASE_URL = testDatabaseUrl;
  process.env.DIRECT_URL = testDatabaseUrl;
}
