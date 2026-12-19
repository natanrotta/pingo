import { SignOutUseCase } from "./sign-out.use-case";
describe("SignOutUseCase", () => {
  const revoke = vi.fn();
  const sut = new SignOutUseCase({
    revoke,
    read: vi.fn(),
    select: vi.fn(),
    rotate: vi.fn(),
  });
  it("only revokes the calling session", async () => {
    await sut.execute("u", "s");
    expect(revoke).toHaveBeenCalledWith("s", "u");
  });
  it("reports a failed revocation", async () => {
    revoke.mockRejectedValueOnce(new Error("unavailable"));
    await expect(sut.execute("u", "s")).rejects.toThrow("unavailable");
  });
});
