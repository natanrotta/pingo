import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { GetEmailConnectionUseCase } from "./get-email-connection.use-case";

describe("GetEmailConnectionUseCase", () => {
  it("is the account's connection, masked, and null for an account without one", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a", apiKey: "ms_secret_9f3a" });
    const sut = new GetEmailConnectionUseCase(connections);

    const mine = await sut.execute("a");
    expect(mine).toMatchObject({ apiKeyLast4: "9f3a", status: "ACTIVE" });
    expect(JSON.stringify(mine)).not.toContain("ms_secret");
    await expect(sut.execute("b")).resolves.toBeNull();
  });
});
