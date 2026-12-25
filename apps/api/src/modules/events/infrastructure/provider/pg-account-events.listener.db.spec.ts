import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import { mockLoggerProvider } from "@test/mocks";
import { PgAccountEventsListener } from "./pg-account-events.listener";

describe.skipIf(noTestDatabase)("PgAccountEventsListener (Postgres)", () => {
  it("hears a line written in the log of an account, whoever writes it", async () => {
    const sut = new PgAccountEventsListener(mockLoggerProvider());
    const { id: account_id } = await prisma.account.create({
      data: { name: "db spec" },
    });
    try {
      const heard = vi.fn();
      await new Promise<void>((listening) => {
        sut.subscribe((id) => id === account_id && heard(), listening);
      });
      const line = () => ({
        id: randomUUID(),
        account_id,
        type: "deal.won",
        source: "system",
        occurred_at: new Date(),
      });
      // One notification for the statement, whatever its lines.
      await prisma.account_event.createMany({ data: [line(), line()] });
      await vi.waitFor(() => expect(heard).toHaveBeenCalledOnce());
      await prisma.account_event.create({ data: line() });
      await vi.waitFor(() => expect(heard).toHaveBeenCalledTimes(2));
    } finally {
      await sut.shutdown();
      await prisma.account.delete({ where: { id: account_id } });
    }
  });
});
