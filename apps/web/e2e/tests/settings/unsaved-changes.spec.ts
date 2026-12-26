import { test, expect } from "../../fixtures/auth.fixture";
import { uniqueName } from "../../fixtures/test-data";

test.describe("Unsaved changes in settings", () => {
  test("canceling browser back preserves the incomplete template", async ({
    page,
  }) => {
    // The editor needs an in-app history entry to return to the template list.
    await page.goto("/settings?tab=custom-fields");
    await page.getByRole("link", { name: /novo modelo|new template/i }).click();
    const name = page.getByRole("textbox", {
      name: /nome do modelo|template name/i,
    });
    const draft = uniqueName("E2E Template");
    // Without a field the draft is incomplete, so it cannot autosave.
    await name.fill(draft);
    await expect(page.getByText(/^não salvo$|^unsaved$/i)).toBeVisible();

    await page.goBack();
    const dialog = page.getByRole("alertdialog");
    await dialog
      .getByRole("button", { name: /continuar editando|keep editing/i })
      .click();

    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(/\/settings\/custom-fields\/new$/);
    await expect(name).toHaveValue(draft);
  });
});
