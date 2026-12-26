import { test, expect } from "../../fixtures/auth.fixture";

test("keeps the agent tabs, action search and current event group in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 740 });
  await page.goto("/ai-actions?tab=agents");
  await page.getByRole("button", { name: "Novo agente" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Novo agente" });
  const policy = dialog.getByRole("tab", { name: "Aprovação" });
  await policy.click();
  await dialog.getByRole("radiogroup").last().scrollIntoViewIfNeeded();
  await expect(policy).toBeInViewport({ ratio: 1 });
  const search = dialog.getByRole("textbox", { name: "Buscar ação" });
  await expect(search).toBeInViewport({ ratio: 1 });
  await search.fill("Responder no chat");
  await expect(dialog.getByRole("radiogroup").first()).toBeInViewport();

  const hears = dialog.getByRole("tab", { name: "O que ele ouve" });
  await hears.click();
  const deals = dialog.getByRole("group", { name: "Negócios", exact: true });
  await deals
    .getByText("Negócio perdido")
    .evaluate((row) => row.scrollIntoView({ block: "start" }));
  await expect(hears).toBeInViewport({ ratio: 1 });
  const select = deals.getByRole("button", {
    name: "Marcar todos de Negócios",
  });
  await expect(select).toBeInViewport({ ratio: 1 });
  await select.click();
  await expect(
    deals.getByRole("button", { name: "Limpar Negócios" }),
  ).toBeInViewport();
});
