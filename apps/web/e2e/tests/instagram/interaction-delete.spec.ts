import { test, expect } from "../../fixtures/auth.fixture";
import { CHAT, COMMENT, mockInstagramChat } from "../../fixtures/instagram";
import { InteractionsPage } from "../../pages/instagram/InteractionsPage.page";

// Moderation on Instagram is no longer offered. The inbox can delete the
// local message for the team, leaving the original post alone.
test.describe("Instagram Interaction Delete", () => {
  let inbox: InteractionsPage;

  test.beforeEach(async ({ page }) => {
    await mockInstagramChat(page);
    inbox = new InteractionsPage(page);
    await inbox.goto();
    await inbox.openChat(CHAT.name);
    await inbox.openMenu(COMMENT.text);
    const localDelete = page.getByRole("menuitem", {
      name: /apagar para mim|delete for me/i,
    });
    await expect(localDelete).toBeVisible();
    await expect(
      page.getByRole("menuitem", {
        name: /apagar para todos|delete for everyone/i,
      }),
    ).toHaveCount(0);
    await localDelete.click();
  });

  test("removes only the team's copy after confirmation", async ({ page }) => {
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(apagar|delete)$/i })
      .click();
    await expect(
      inbox.thread.getByText(
        /você apagou esta mensagem|you deleted this message/i,
      ),
    ).toBeVisible();
    await expect(inbox.messageWith(COMMENT.text)).toBeHidden();
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("keeps the comment when cancelled", async ({ page }) => {
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /^(cancelar|cancel)$/i })
      .click();
    await expect(page.getByRole("alertdialog")).toBeHidden();
    await expect(inbox.messageWith(COMMENT.text)).toBeVisible();
  });
});
