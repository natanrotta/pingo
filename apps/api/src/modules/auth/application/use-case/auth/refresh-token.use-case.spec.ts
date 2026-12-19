import { RefreshTokenUseCase } from "./refresh-token.use-case";
import { mockJwtProvider } from "@test/mocks";
import { UnauthorizedError } from "@shared/error";
describe("RefreshTokenUseCase", () => {
  const rotate = vi.fn();
  const jwt = mockJwtProvider();
  const sut = new RefreshTokenUseCase(
    { revoke: vi.fn(), rotate, select: vi.fn(), read: vi.fn() },
    jwt,
  );
  beforeEach(() => {
    vi.clearAllMocks();
    jwt.issueRefreshCredential.mockReturnValue({
      refreshToken: "new",
      refreshTokenExpiresAt: new Date(),
      tokenExpiresAt: new Date(),
    });
  });
  it("binds the new access token to the same session", async () => {
    const claims = { sessionId: "s", userId: "u", tokenVersion: 3 };
    rotate.mockResolvedValue(claims);
    jwt.sign.mockReturnValue("access");
    expect(await sut.execute("old")).toEqual({
      token: "access",
      refreshToken: "new",
    });
    expect(rotate).toHaveBeenCalledWith(
      "hashed-old",
      "hashed-new",
      expect.any(Date),
    );
    expect(jwt.sign).toHaveBeenCalledWith(claims);
  });
  it("rejects a failed rotation without signing", async () => {
    rotate.mockResolvedValue(null);
    await expect(sut.execute("old")).rejects.toThrow(UnauthorizedError);
    expect(jwt.sign).not.toHaveBeenCalled();
  });
});
