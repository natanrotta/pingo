import { domainOf, sendingDomainFor } from "./sending-domain";

const own = { id: "d1", name: "Cuidda.Digital", canSendCampaigns: true };
const shared = {
  id: "d2",
  name: "acme.millionsend.email",
  canSendCampaigns: false,
};

describe("sendingDomainFor", () => {
  it("is the domain of the sender, whatever its case", () => {
    expect(domainOf("Ana@CUIDDA.digital")).toBe("cuidda.digital");
    expect(sendingDomainFor("ana@cuidda.digital", [shared, own])).toBe(own);
  });

  it("is null for a domain that only replies, a subdomain, or another one", () => {
    expect(sendingDomainFor("a@acme.millionsend.email", [own, shared])).toBe(
      null,
    );
    expect(sendingDomainFor("a@mail.cuidda.digital", [own])).toBe(null);
    expect(sendingDomainFor("a@other.com", [own])).toBe(null);
  });
});
