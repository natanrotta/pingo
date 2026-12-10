import {
  NOTICE_CODE_MAX_ATTEMPTS,
  NoticeSettings,
  type NoticeSettingsProps,
} from "./notice-settings.entity";

const NOW = new Date("2026-12-08T12:00:00Z");
const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000);

const make = (changes: Partial<NoticeSettingsProps> = {}) =>
  new NoticeSettings({
    ...(
      NoticeSettings.empty("account-1") as unknown as {
        props: NoticeSettingsProps;
      }
    ).props,
    ...changes,
  });

const waiting = (changes: Partial<NoticeSettingsProps> = {}) =>
  make({
    pendingPhone: "5511999990000",
    verifyCodeHash: "hash",
    verifyExpiresAt: minutes(5),
    verifySentAt: minutes(-5),
    ...changes,
  });

describe("NoticeSettings", () => {
  it("an account that never saved has both notices on and no number", () => {
    const empty = NoticeSettings.empty("account-1");
    expect(empty).toMatchObject({
      accountId: "account-1",
      phone: null,
      approvalsOn: true,
      handoffsOn: true,
      body: null,
      replyCursor: 0,
    });
  });

  it("sends nothing without a verified number", () => {
    const settings = make();
    expect(settings.wants("approval")).toBe(false);
    expect(settings.wants("handoff")).toBe(false);
    expect(settings.wants("failure")).toBe(false);
  });

  it("each switch turns its notice off; a failure follows the approvals", () => {
    const noApprovals = make({ phone: "55", approvalsOn: false });
    expect(noApprovals.wants("approval")).toBe(false);
    expect(noApprovals.wants("failure")).toBe(false);
    expect(noApprovals.wants("handoff")).toBe(true);

    const noHandoffs = make({ phone: "55", handoffsOn: false });
    expect(noHandoffs.wants("handoff")).toBe(false);
    expect(noHandoffs.wants("approval")).toBe(true);
    expect(noHandoffs.wants("failure")).toBe(true);
  });

  it("a code can be right only while it waits, is fresh and was not overtried", () => {
    expect(make().codeState(NOW)).toBe("none");
    expect(waiting().codeState(NOW)).toBe("open");
    expect(waiting({ verifyExpiresAt: NOW }).codeState(NOW)).toBe("expired");
    expect(
      waiting({ verifyAttempts: NOTICE_CODE_MAX_ATTEMPTS }).codeState(NOW),
    ).toBe("locked");
    expect(
      waiting({ verifyAttempts: NOTICE_CODE_MAX_ATTEMPTS - 1 }).codeState(NOW),
    ).toBe("open");
  });

  it("another code waits a minute after the last", () => {
    expect(make().nextCodeAt(NOW)).toBeNull();
    expect(waiting().nextCodeAt(NOW)).toBeNull();
    const sentAt = new Date(NOW.getTime() - 20_000);
    expect(waiting({ verifySentAt: sentAt }).nextCodeAt(NOW)).toEqual(
      new Date(sentAt.getTime() + 60_000),
    );
  });
});
