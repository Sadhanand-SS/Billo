import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

describe('Architecture & theme ESLint rules (§11.2, §10.8)', () => {
  const eslint = new ESLint();

  it('rejects hex color literals inside presentation components (§16.2 Phase 1 AC)', async () => {
    const results = await eslint.lintText(
      `export function BadBadge() { return <div style={{ color: '#FF0000' }}>hi</div>; }\n`,
      { filePath: 'src/components/BadBadge.tsx' },
    );
    const messages = results[0]?.messages ?? [];
    expect(messages.some((m) => m.ruleId === 'billo/no-color-literals')).toBe(true);
  }, 60000);

  it('rejects THEME_CONFIG or SeedRole imports outside src/theme/', async () => {
    const results = await eslint.lintText(
      `import { THEME_CONFIG } from '@/theme/config';\nexport const n = THEME_CONFIG.seedColorCount;\n`,
      { filePath: 'src/components/BadThemeConsumer.tsx' },
    );
    const messages = results[0]?.messages ?? [];
    expect(messages.some((m) => m.ruleId === 'billo/no-theme-internals')).toBe(true);
  });

  it('rejects Prisma or infrastructure imports inside presentation and domain layers', async () => {
    const uiResults = await eslint.lintText(
      `import { prisma } from '@/infrastructure/db/prisma';\nexport const x = prisma;\n`,
      { filePath: 'src/features/auth/ui/BadUi.tsx' },
    );
    expect(uiResults[0]?.messages.some((m) => m.ruleId === 'no-restricted-imports')).toBe(true);

    const domainResults = await eslint.lintText(
      `import React from 'react';\nexport const x = React.version;\n`,
      { filePath: 'src/domain/auth/BadDomain.ts' },
    );
    expect(domainResults[0]?.messages.some((m) => m.ruleId === 'no-restricted-imports')).toBe(true);
  });
});
