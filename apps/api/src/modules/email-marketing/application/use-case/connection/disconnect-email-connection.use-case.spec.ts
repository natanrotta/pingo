import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { DisconnectEmailConnectionUseCase } from "./disconnect-email-connection.use-case";

describe("DisconnectEmailConnectionUseCase", () => {
  it("erases only the account's connection, and twice is harmless", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a" });
    connections.seed({ accountId: "b" });
    const sut = new DisconnectEmailConnectionUseCase(connections);

    await sut.execute("a");
    await sut.execute("a");
    expect([...connections.rows.keys()]).toEqual(["b"]);
  });
});
