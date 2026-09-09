import 'dotenv/config';
import { defineConfig } from 'prisma/config';
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // Prefer a direct connection for CLI migrations; retain existing single-URL setups.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL },
});
