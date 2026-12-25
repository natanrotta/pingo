import { prisma } from "./prisma/prisma-client";
import { mapPrismaError } from "./prisma/prisma-error-mapper";

/** The ADMINs of an account who can sign in: whom Pingo writes to when
 *  something of the account stops. */
export async function listAccountAdmins(
  accountId: string,
): Promise<{ name: string; email: string; language: string }[]> {
  try {
    const rows = await prisma.account_membership.findMany({
      where: {
        account_id: accountId,
        role: "ADMIN",
        deleted_at: null,
        user: { status: "ACTIVE", deleted_at: null },
      },
      select: {
        user: { select: { name: true, email: true, language: true } },
      },
      orderBy: { created_at: "asc" },
    });
    return rows.map(({ user }) => user);
  } catch (error) {
    throw mapPrismaError(error);
  }
}
