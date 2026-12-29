import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

// Every framework-free module of a feature (ADR-0007): the service and the files it is split into.
const SERVICE_FILES = [
  'src/features/**/service.ts',
  'src/features/**/validation.ts',
  'src/features/**/queries.ts',
  'src/features/**/setlist.ts',
  'src/features/**/performance.ts',
  'src/features/**/plays.ts',
  'src/features/**/stats.ts',
  'src/features/**/sheet.ts',
  'src/features/**/online-search.ts',
  'src/features/**/import*.ts',
  'src/features/**/ops.ts',
  'src/features/**/schema.ts',
];

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores(['.next/**', 'coverage/**', 'drizzle/**', 'next-env.d.ts', 'node_modules/**']),
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  // ADR-0007: services are framework-free.
  {
    files: SERVICE_FILES,
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['next', 'next/*', 'react', 'react-dom'],
              message: 'Services/queries are framework-free (ADR-0007).',
            },
            {
              group: ['**/actions', '**/components/*'],
              message: 'Services must not depend on actions or UI (ADR-0007).',
            },
            {
              group: ['@/features/*/*'],
              message: 'Import another feature only via its index.ts (ADR-0007).',
            },
          ],
        },
      ],
    },
  },
  // ADR-0007: lib never imports features.
  {
    files: ['src/lib/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*', '**/features/*'],
              message: 'lib must not import features (ADR-0007).',
            },
          ],
        },
      ],
    },
  },
  // ADR-0015: Server Actions only parse, authenticate and delegate. They reach the database
  // through services, never directly, and do not depend on UI components.
  {
    files: ['src/features/**/actions.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['drizzle-orm', 'drizzle-orm/*', '**/schema', '@/db/*'],
              message: 'Actions delegate to services; they do not query the database (ADR-0015).',
            },
            {
              group: ['**/components/*'],
              message: 'Actions must not depend on UI components (ADR-0015).',
            },
            {
              group: ['@/features/*/*'],
              message: 'Import another feature only via its index.ts (ADR-0007).',
            },
          ],
        },
      ],
    },
  },
  // ADR-0007: features use other features only through their public index.
  {
    files: ['src/features/**/*.{ts,tsx}'],
    ignores: [...SERVICE_FILES, 'src/features/**/actions.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/features/*/*'],
              message: 'Import another feature only via its index.ts (ADR-0007).',
            },
          ],
        },
      ],
    },
  },
]);
