import { test, expect } from "../../fixtures/auth.fixture";
import {
  CHAT,
  COMMENT,
  REPLY_URL,
  mockInstagramChat,
} from "../../fixtures/instagram";
import { InteractionsPage } from "../../pages/instagram/InteractionsPage.page";

const reply = (kind: "PUBLIC" | "PRIVATE", text: string) => ({
  id: "0e2e0000-0000-4000-8000-00000000e011",
  kind,
  text,
  source: "dashboard",
  status: "SERVER_ACK",
  errorReason: null,
  createdAt: "2026-03-10T13:05:00.000Z",
});

test.describe("Instagram Interaction Reply", () => {
  let inbox: InteractionsPage;

  test.beforeEach(async ({ page }) => {
    inbox = new InteractionsPage(page);
    await mockInstagramChat(page);
    await inbox.goto();
    await inbox.openChat(CHAT.name);
    await inbox.openMenu(COMMENT.text);
  });

  test("answers in public with an idempotency key", async ({ page }) => {
    let body: unknown;
    let key: string | undefined;
    await page.route(REPLY_URL, (route) => {
      body = route.request().postDataJSON();
      key = route.request().headers()["idempotency-key"];
      return route.fulfill({
        json: {
          ok: true,
          data: { ...COMMENT, replies: [reply("PUBLIC", "Tem sim!")] },
        },
      });
    });
    await inbox.publicReply.click();
    await inbox.sendReply("Tem sim!");

    await expect(inbox.replyModal).toBeHidden();
    const comment = inbox.messageWith(COMMENT.text);
    await comment.getByRole("button", { name: /1 resposta|1 reply/i }).click();
    await expect(comment.getByRole("listitem")).toContainText("Tem sim!");
    expect(body).toEqual({ kind: "PUBLIC", text: "Tem sim!" });
    expect(key).toBeTruthy();
  });

  test("answers in private, and it cannot be done twice", async ({ page }) => {
    await page.route(REPLY_URL, (route) =>
      route.fulfill({
        json: {
          ok: true,
          data: {
            ...COMMENT,
            canReplyInPrivate: false,
            replies: [reply("PRIVATE", "Te chamei no direct")],
          },
        },
      }),
    );
    await inbox.privateReply.click();
    await inbox.answer.fill("Te chamei no direct");
    await expect(inbox.counter).toHaveText("19/1000 bytes");
    await inbox.submit.click();

    await expect(inbox.replyModal).toBeHidden();
    await inbox.openMenu(COMMENT.text);
    await expect(inbox.privateReply).toBeDisabled();
    await expect(inbox.publicReply).toBeEnabled();
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("a private answer over 1000 bytes is refused before it is sent", async ({
    page,
  }) => {
    let requests = 0;
    await page.route(REPLY_URL, (route) => {
      requests++;
      return route.abort();
    });
    await inbox.privateReply.click();
    // 251 emojis: 251 characters, 1004 bytes.
    await inbox.answer.fill("👍".repeat(251));

    await expect(inbox.tooLong).toBeVisible();
    await expect(inbox.submit).toBeDisabled();
    expect(requests).toBe(0);
  });

  test("a refusal of Meta keeps the answer to try again", async ({ page }) => {
    const message = "Este comentário já tem uma resposta privada.";
    await page.route(REPLY_URL, (route) =>
      route.fulfill({
        status: 409,
        json: {
          ok: false,
          error: { message, code: "INSTAGRAM_REPLY_UNAVAILABLE" },
        },
      }),
    );
    await inbox.privateReply.click();
    await inbox.sendReply("Oi!");

    await expect(
      page.getByTestId("toast").filter({ hasText: message }),
    ).toBeVisible();
    await expect(inbox.answer).toHaveValue("Oi!");
  });
});
