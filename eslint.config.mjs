import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FlatCompat } from '@eslint/eslintrc';
import { billoRulesPlugin } from './eslint-rules/billo-rules.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'out/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },
  ...compat.extends('next/core-web-vitals', 'next/typescript'),
  {
    plugins: {
      billo: billoRulesPlugin,
    },
    rules: {
      'billo/no-color-literals': 'error',
      'billo/no-theme-internals': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['src/domain/**/*.ts', 'src/domain/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*', 'next', 'next/*', '@mui/*', '@prisma/*'], message: 'Domain layer must remain pure (§11.2).' },
            { group: ['@/application/*', '@/infrastructure/*', '@/composition/*', '@/features/*', '@/components/*', '@/app/*'], message: 'Domain layer may only import from domain (§11.2).' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/application/**/*.ts', 'src/application/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['react', 'react-*', 'next', 'next/*', '@mui/*', '@prisma/*'], message: 'Application layer must not depend on framework or Prisma (§11.2).' },
            { group: ['@/infrastructure/*', '@/composition/*', '@/features/*', '@/components/*', '@/app/*'], message: 'Application layer may only import domain and ports (§11.2).' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/infrastructure/**/*.ts', 'src/infrastructure/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@/features/*', '@/components/*', '@/app/*'], message: 'Infrastructure must not import presentation (§11.2).' },
          ],
        },
      ],
    },
  },
  {
    files: ['src/app/**/*.ts', 'src/app/**/*.tsx', 'src/features/**/*.ts', 'src/features/**/*.tsx', 'src/components/**/*.ts', 'src/components/**/*.tsx'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@prisma/*', '@/infrastructure/*'], message: 'Presentation must not import Prisma or infrastructure directly; use composition root or application (§11.2).' },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
