import { resolveIntegrationTestDatabaseUrl } from './test-db-guard';

const validatedUrl = resolveIntegrationTestDatabaseUrl({
  ...process.env,
  RUN_DB_INTEGRATION: '1',
});

if (!validatedUrl) {
  throw new Error('Set TEST_DATABASE_URL. Integration tests never use DATABASE_URL.');
}

process.env.DATABASE_URL = validatedUrl;
process.env.DIRECT_URL = validatedUrl;
