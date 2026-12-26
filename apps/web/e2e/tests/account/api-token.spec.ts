import { test, expect } from "../../fixtures/auth.fixture";
import { agentApi, apiTokenApi } from "../../fixtures/api-client";
import { uniqueName } from "../../fixtures/test-data";
import { ApiTokenPage } from "../../pages/account/ApiTokenPage.page";

/** One screen for token access, one-time disclosure, downloads and revocation. */
test.describe("API Token", () => {
  let apiTokenPage: ApiTokenPage;
  let name: string;
  let agent: { id: string; name: string };

  test.beforeAll(async () => {
    ({ agent } = await agentApi.create(uniqueName("E2E Agent")));
  });

  test.afterAll(async () => {
    try {
      await agentApi.delete(agent.id);
    } catch {
      // Best-effort cleanup for the agent used in the access picker.
    }
  });

  test.beforeEach(async ({ page }) => {
    name = uniqueName("E2E Token");
    apiTokenPage = new ApiTokenPage(page);
    await apiTokenPage.goto();
  });

  test.afterEach(async () => {
    try {
      const tokens = await apiTokenApi.list();
      for (const token of tokens.filter((item) => item.name === name)) {
        await apiTokenApi.revoke(token.id);
      }
    } catch {
      // Best-effort cleanup — never fail the test on cleanup.
    }
  });

  test("reveals a token once and lists its prefix and default access", async ({
    page,
  }) => {
    await apiTokenPage.openCreate();
    await expect(apiTokenPage.allAgents).toBeChecked();
    await expect(apiTokenPage.selectedAgents).not.toBeChecked();
    await expect(apiTokenPage.agentChoices).not.toBeVisible();

    await apiTokenPage.nameInput.fill(name);
    await apiTokenPage.submitCreate();
    await expect(apiTokenPage.revealCopyButton).toBeVisible();
    const token = await apiTokenPage.revealToken.innerText();
    await apiTokenPage.closeReveal();

    const row = apiTokenPage.rowByName(name);
    await expect(row.getByText(/^pgo_/)).toBeVisible();
    await expect(row).toContainText(/todos os agentes|all agents/i);

    await page.reload();
    await expect(row).toBeVisible();
    await expect(page.getByText(token)).not.toBeVisible();
  });

  test("restricts a token to the chosen agent", async () => {
    await apiTokenPage.openCreate();
    await apiTokenPage.nameInput.fill(name);
    await apiTokenPage.selectedAgents.click();
    await apiTokenPage.chooseAgent(agent.name);
    await apiTokenPage.submitCreate();
    await apiTokenPage.closeReveal();
    await expect(apiTokenPage.rowByName(name)).toContainText(agent.name);
  });

  test("revokes a token through the confirm dialog", async ({ page }) => {
    await apiTokenPage.openCreate();
    await apiTokenPage.nameInput.fill(name);
    await apiTokenPage.submitCreate();
    await apiTokenPage.closeReveal();

    await apiTokenPage.clickRevoke(name);
    await expect(apiTokenPage.confirmDialog).toContainText(name);
    await expect(apiTokenPage.confirmDialog).toContainText(
      /para de funcionar na hora|stops working right away/i,
    );
    await apiTokenPage.confirmConfirmButton.click();

    await expect(
      page
        .getByTestId("toast")
        .filter({ hasText: /token revogado|token revoked/i }),
    ).toBeVisible();
    await expect(apiTokenPage.rowByName(name)).not.toBeVisible();
  });

  test("downloads the Postman collection as a JSON file", async ({ page }) => {
    const download = await apiTokenPage.downloadCollection();

    expect(download.suggestedFilename()).toBe(
      "pingo-api.postman_collection.json",
    );
    await expect(
      page
        .getByTestId("toast")
        .filter({ hasText: /collection baixada|collection downloaded/i }),
    ).toBeVisible();
  });

  // ── Negative path ──────────────────────────────────────────────────────
  test("blocks creation without a name or a required agent", async () => {
    await apiTokenPage.openCreate();
    await expect(apiTokenPage.submitButton).toBeDisabled();
    await apiTokenPage.nameInput.fill("  ");
    await expect(apiTokenPage.submitButton).toBeDisabled();
    await apiTokenPage.nameInput.fill(name);
    await expect(apiTokenPage.submitButton).toBeEnabled();
    await apiTokenPage.selectedAgents.click();
    await expect(apiTokenPage.submitButton).toBeDisabled();
    await apiTokenPage.chooseAgent(agent.name);
    await expect(apiTokenPage.submitButton).toBeEnabled();
    await apiTokenPage.chooseAgent(agent.name);
    await expect(apiTokenPage.submitButton).toBeDisabled();

    expect((await apiTokenApi.list()).map((token) => token.name)).not.toContain(
      name,
    );
  });

  test("canceling the revoke keeps the token", async () => {
    await apiTokenPage.openCreate();
    await apiTokenPage.nameInput.fill(name);
    await apiTokenPage.submitCreate();
    await apiTokenPage.closeReveal();

    await apiTokenPage.clickRevoke(name);
    await apiTokenPage.confirmCancelButton.click();

    await expect(apiTokenPage.confirmDialog).not.toBeVisible();
    await expect(apiTokenPage.rowByName(name)).toBeVisible();
    expect((await apiTokenApi.list()).map((token) => token.name)).toContain(
      name,
    );
  });
});
