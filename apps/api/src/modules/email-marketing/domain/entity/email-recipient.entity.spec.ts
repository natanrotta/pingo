import { EmailRecipient } from "./email-recipient.entity";

const recipient = new EmailRecipient({
  id: "r-1",
  campaignId: "campaign-1",
  contactId: "contact-1",
  email: "ana@x.com",
  status: "SENT",
  error: null,
  sentAt: new Date("2026-01-02T12:00:00Z"),
  deliveredAt: new Date("2026-01-02T12:00:05Z"),
  openedAt: new Date("2026-01-02T13:00:00Z"),
  clickedAt: null,
});

describe("EmailRecipient", () => {
  it("serializes with the contact's name now, never the campaign", () => {
    expect(recipient.toDTO("Ana")).toEqual({
      id: "r-1",
      contactId: "contact-1",
      name: "Ana",
      email: "ana@x.com",
      status: "SENT",
      error: null,
      sentAt: "2026-01-02T12:00:00.000Z",
      deliveredAt: "2026-01-02T12:00:05.000Z",
      openedAt: "2026-01-02T13:00:00.000Z",
      clickedAt: null,
      event: null,
    });
  });

  it("keeps the e-mail it was sent to when the contact is gone", () => {
    expect(recipient.toDTO(null)).toMatchObject({
      name: null,
      email: "ana@x.com",
    });
  });
});
