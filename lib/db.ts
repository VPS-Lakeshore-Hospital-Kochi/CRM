import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/lib/generated/prisma/client";

/**
 * One Prisma client per server process. Prisma 7 connects through a driver adapter, so the pool
 * size here is the number of PostgreSQL connections this process may open. In development the
 * client is kept on `globalThis` so hot reloads do not leak pools.
 */
function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env and configure PostgreSQL.");
  }
  const adapter = new PrismaPg({
    connectionString,
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idleTimeoutMillis: 30_000,
  });
  return new PrismaClient({ adapter });
}

const globalForPrisma = globalThis as unknown as { __lakeshoreCrmPrisma?: PrismaClient };

/** Created on first use, so `next build` does not need a database. */
export function db(): PrismaClient {
  if (!globalForPrisma.__lakeshoreCrmPrisma) globalForPrisma.__lakeshoreCrmPrisma = createClient();
  return globalForPrisma.__lakeshoreCrmPrisma;
}
