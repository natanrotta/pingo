import { HmacUnsubscribeLinks } from "./hmac-unsubscribe-links.provider";

const ID = "6f1c1d2e-8a4b-4c3d-9e2f-0a1b2c3d4e5f";

const tokenOf = (url: string): string => url.split("/").at(-1) as string;

describe("HmacUnsubscribeLinks", () => {
  const links = new HmacUnsubscribeLinks(["server-secret"], "https://api.x/");

  it("gives a versioned public link that names the recipient and verifies back to it", () => {
    const url = links.urlFor(ID);
    expect(url).toMatch(
      new RegExp(
        `^https://api\\.x/api/email/unsubscribe/v1\\.${ID}\\.[A-Za-z0-9_-]{43}$`,
      ),
    );
    expect(links.verify(tokenOf(url))).toBe(ID);
  });

  it("refuses a token of another recipient, a changed signature, another version or another secret", () => {
    const token = tokenOf(links.urlFor(ID));
    const signature = token.split(".")[2] as string;
    expect(
      links.verify(`v1.${ID.replace("6f", "7f")}.${signature}`),
    ).toBeNull();
    expect(links.verify(`v1.${ID}.${signature.slice(0, -2)}AA`)).toBeNull();
    expect(links.verify(`v2.${ID}.${signature}`)).toBeNull();
    expect(links.verify(`${ID}.${signature}`)).toBeNull();
    expect(links.verify(`v1.${ID}.`)).toBeNull();
    expect(links.verify(`${token}.x`)).toBeNull();
    expect(links.verify("v1.../x.y")).toBeNull();
    expect(
      new HmacUnsubscribeLinks(["other-secret"], "https://api.x").verify(token),
    ).toBeNull();
  });

  it("signs with the first secret and still verifies links signed with a previous one", () => {
    const old = tokenOf(links.urlFor(ID));
    const rotated = new HmacUnsubscribeLinks(
      ["new-secret", "server-secret"],
      "https://api.x",
    );
    expect(rotated.verify(old)).toBe(ID);
    const fresh = tokenOf(rotated.urlFor(ID));
    expect(fresh).not.toBe(old);
    expect(
      new HmacUnsubscribeLinks(["new-secret"], "https://api.x").verify(fresh),
    ).toBe(ID);
  });

  it("is usable only with a public https base, unless local bases are allowed", () => {
    expect(links.usable).toBe(true);
    expect(new HmacUnsubscribeLinks(["s"], "http://api.x").usable).toBe(false);
    expect(
      new HmacUnsubscribeLinks(["s"], "http://localhost:4444").usable,
    ).toBe(false);
    expect(new HmacUnsubscribeLinks(["s"], "https://localhost").usable).toBe(
      false,
    );
    expect(
      new HmacUnsubscribeLinks(["s"], "http://localhost:4444", {
        allowLocalBase: true,
      }).usable,
    ).toBe(true);
  });
});
