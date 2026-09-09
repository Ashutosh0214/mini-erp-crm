import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
// One reusable pg pool per process. DATABASE_URL may be Neon's pooled runtime URL;
// CLI migrations use DIRECT_URL in prisma.config.ts. Preserve Neon's TLS options.
export const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });
