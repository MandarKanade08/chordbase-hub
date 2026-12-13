import { defineConfig } from 'drizzle-kit';

// Schema lives in features (ADR-0007) and is re-exported from src/db/schema.
// Relative imports only inside the schema chain: drizzle-kit does not resolve tsconfig paths.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
});
