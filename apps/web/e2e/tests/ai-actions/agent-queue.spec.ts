import { test, expect } from "../../fixtures/auth.fixture";
import { apiClient } from "../../fixtures/api-client";
import { uniqueName } from "../../fixtures/test-data";

test("a contact wakes the configured agent and the queue identifies the work", async ({
  page,
  context,
}) => {
  const name = uniqueName("E2E Agent");
  const { agent } = await apiClient.post<{ agent: { id: string } }>(
    "/ai/agents",
    { name, color: 1 },
  );
  const path = `/ai/agents/${agent.id}`;
  let contactId: string | undefined;
  try {
    await page.goto("/ai-actions?tab=agents");
    const row = page.getByTestId("agents-tab").getByText(name, { exact: true });
    await row.click();
    const dialog = page.getByRole("dialog", { name: "Editar agente" });
    const url = dialog.getByLabel("Webhook do agente");
    await url.fill("https://example.com:80/hook");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(dialog.getByText(/Use HTTPS com a porta 443/)).toBeVisible();
    await url.clear();
    await dialog.getByRole("tab", { name: "O que ele ouve" }).click();
    await expect(dialog.getByText(/work_next/)).toContainText("10 minutos");
    await dialog.getByText("Contato criado", { exact: true }).click();
    const unassigned = dialog.getByRole("checkbox", { name: /Ouvir também/ });
    await unassigned.press("Space");
    await expect(unassigned).toBeChecked();
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await expect(dialog).toBeHidden();

    const contact = await apiClient.post<{ id: string }>("/contacts", {
      name: uniqueName("E2E Contact"),
      email: `${agent.id}@example.com`,
    });
    contactId = contact.id;
    const findWork = async () => {
      const { items } = await apiClient.get<{
        items: { id: string; subject: { id: string } }[];
      }>(`${path}/works`);
      return items.find((item) => item.subject.id === contact.id);
    };
    await expect.poll(findWork, { timeout: 15000 }).toBeTruthy();
    await row.click();
    await dialog.getByRole("tab", { name: "Fila" }).click();
    const work = dialog
      .getByTestId("agent-work")
      .filter({ hasText: "E2E Contact" });
    await expect(work).toContainText("Contato criado");
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(work).toBeVisible();
    expect(
      await work.evaluate((row) => row.scrollWidth <= row.clientWidth),
    ).toBe(true);
    await work.getByRole("button", { name: "Ver detalhes" }).click();
    await expect(
      work.getByRole("button", { name: "Copiar ID do evento" }),
    ).toBeVisible();
    await work.getByRole("tab", { name: "Execuções" }).click();
    await expect(work.getByText(/Nenhuma ação vinculada/)).toBeVisible();
    await work.getByRole("tab", { name: "Tentativas" }).click();
    await expect(work.getByText(/Nenhuma tentativa registrada/)).toBeVisible();
    expect(
      await work.evaluate((row) => row.scrollWidth <= row.clientWidth),
    ).toBe(true);
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await work.getByRole("button", { name: "Copiar ID do trabalho" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toEqual(
      (await findWork())?.id,
    );
  } finally {
    await apiClient.delete(path);
    if (contactId) await apiClient.delete(`/contacts/${contactId}`);
  }
});
