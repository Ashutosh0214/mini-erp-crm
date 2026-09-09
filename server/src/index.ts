import { app } from './app';
import { prisma } from './db';
import { z } from 'zod';
const port = z.coerce.number().int().min(1).max(65535).parse(process.env.PORT ?? 5000);
const server = app.listen(port, () => console.log(`API listening on http://localhost:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { server.close(() => { void prisma.$disconnect().then(() => process.exit(0)); }); });
