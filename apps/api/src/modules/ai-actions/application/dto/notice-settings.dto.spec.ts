import {
  ConfirmNoticeCodeDTOSchema,
  PreviewNoticeDTOSchema,
  SendNoticeCodeDTOSchema,
  UpdateNoticeSettingsDTOSchema,
} from "./notice-settings.dto";

describe("UpdateNoticeSettingsDTOSchema", () => {
  it("takes any part of the settings, and null to go back to the default", () => {
    expect(
      UpdateNoticeSettingsDTOSchema.parse({
        approvalsOn: false,
        body: null,
        yesWord: " aprovo ",
      }),
    ).toEqual({ approvalsOn: false, body: null, yesWord: "APROVO" });
    expect(UpdateNoticeSettingsDTOSchema.parse({})).toEqual({});
  });

  it("refuses an empty or too long message, a long word and other fields", () => {
    const bad = [
      { body: "   " },
      { body: "a".repeat(1501) },
      { yesWord: "a".repeat(13) },
      { noWord: "" },
      { phone: "5511999990000" },
      { accountId: "other" },
    ];
    for (const body of bad) {
      expect(UpdateNoticeSettingsDTOSchema.safeParse(body).success).toBe(false);
    }
  });
});

describe("SendNoticeCodeDTOSchema", () => {
  it("keeps the digits, and adds 55 to a number typed without the country", () => {
    expect(
      SendNoticeCodeDTOSchema.parse({ phone: "+55 (11) 99999-0000" }),
    ).toEqual({ phone: "5511999990000" });
    expect(SendNoticeCodeDTOSchema.parse({ phone: "(11) 99999-0000" })).toEqual(
      { phone: "5511999990000" },
    );
    expect(
      SendNoticeCodeDTOSchema.parse({ phone: "+351 912 345 678" }),
    ).toEqual({ phone: "351912345678" });
  });

  it("refuses what is no phone", () => {
    for (const phone of ["", "12345", "1".repeat(16), "abc"]) {
      expect(SendNoticeCodeDTOSchema.safeParse({ phone }).success).toBe(false);
    }
  });
});

describe("ConfirmNoticeCodeDTOSchema", () => {
  it("takes six digits and nothing else", () => {
    expect(ConfirmNoticeCodeDTOSchema.parse({ code: " 012345 " })).toEqual({
      code: "012345",
    });
    for (const code of ["12345", "1234567", "12a456", ""]) {
      expect(ConfirmNoticeCodeDTOSchema.safeParse({ code }).success).toBe(
        false,
      );
    }
  });
});

describe("PreviewNoticeDTOSchema", () => {
  it("takes the kind of notice and what is on the form", () => {
    expect(
      PreviewNoticeDTOSchema.parse({ type: "approval", yesWord: "ok" }),
    ).toEqual({ type: "approval", yesWord: "OK" });
    expect(PreviewNoticeDTOSchema.safeParse({ type: "other" }).success).toBe(
      false,
    );
    expect(PreviewNoticeDTOSchema.safeParse({}).success).toBe(false);
  });
});
