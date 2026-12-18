import { PrismaClient } from "@generated/prisma/client";
import { OrderedPg } from "./ordered-pg";
import { env } from "../../config";

const prismaClientSingleton = () => {
  const adapter = new OrderedPg({
    connectionString: env.DATABASE_URL,
    max: env.DATABASE_POOL_MAX,
  });
  return new PrismaClient({
    adapter,
    log: env.NODE_ENV === "local" ? ["error", "warn"] : ["error"],
  });
};

declare global {
  // eslint-disable-next-line no-var
  var prisma: PrismaClient | undefined;
}

export const prisma = globalThis.prisma ?? prismaClientSingleton();

if (env.NODE_ENV !== "production") {
  globalThis.prisma = prisma;
}
