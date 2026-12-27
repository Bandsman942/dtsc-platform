import { PrismaClient } from "@prisma/client";
import {
  buildPrismaRuntimeDatabaseUrl,
  getDatabaseConnectionPolicy,
} from "@/lib/database-connection-policy";
import { healthFieldEncryption } from "@/lib/health-field-encryption";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

const runtimeDatabaseUrl = buildPrismaRuntimeDatabaseUrl();
const databaseConnectionPolicy = getDatabaseConnectionPolicy();

if (
  process.env.NODE_ENV === "production" &&
  databaseConnectionPolicy.status === "ACTION_REQUIRED"
) {
  console.warn(
    "[database] Production Neon runtime is using a direct endpoint. Configure DATABASE_URL with the Neon pooled (-pooler) endpoint before capacity certification.",
  );
}

function createPrismaClient() {
  const client = new PrismaClient({
    ...(runtimeDatabaseUrl ? { datasourceUrl: runtimeDatabaseUrl } : {}),
    // Authentication is the only reader of this column and asks for it by name,
    // with `select: { passwordHash: true }` or `omit: { passwordHash: false }`.
    // Every other read, relations included, comes back without it.
    omit: { user: { passwordHash: true } },
    // Keep Prisma's v6 transaction defaults explicit as a capacity contract.
    // Domain-specific transactions may override these values only when justified.
    transactionOptions: {
      maxWait: 2_000,
      timeout: 5_000,
    },
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });
  // Clinical fields are sealed on write and opened on read (#1455). Shared
  // services take the stock client and transaction types.
  return client.$extends(healthFieldEncryption) as unknown as PrismaClient;
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
